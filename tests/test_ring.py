"""The ring buffer: a capture that holds the last minutes, saved on demand or by a trigger."""

from datetime import timedelta
import json
import struct
import threading
import time

from homeassistant.exceptions import HomeAssistantError
from homeassistant.util import dt as dt_util
import pytest
from pytest_homeassistant_custom_component.common import async_fire_time_changed

from custom_components.fritz_box_settings import pcap
from custom_components.fritz_box_settings.api import FilterRejected
from custom_components.fritz_box_settings.capture import (
    KEY_CAPTURES,
    CaptureManager,
    InvalidFilter,
    Job,
    SegmentWriter,
    clean_bpf,
    meta_path,
)
from custom_components.fritz_box_settings.const import DOMAIN

STATUS = f"{DOMAIN}/capture/status"
START = f"{DOMAIN}/capture/start"
RING_START = f"{DOMAIN}/capture/ring_start"
RING_STOP = f"{DOMAIN}/capture/ring_stop"
RING_SAVE = f"{DOMAIN}/capture/ring_save"

HEADER = b"\xd4\xc3\xb2\xa1\x02\x00\x04\x00" + b"\0" * 8 + b"\xff\xff\0\0\x01\0\0\0"


def _packet(n: int, size: int = 60) -> bytes:
    return struct.pack("<IIII", 100 + n, 0, size, size) + bytes([n % 256]) * size


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


def _count(path) -> int:
    return sum(1 for _ in pcap.Reader(path).packets())


def test_the_stream_is_cut_into_segments_and_old_ones_go(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=clock)
    stream = HEADER + b"".join(_packet(n) for n in range(10))
    # odd pieces: a packet is never cut where it is written
    for start in range(0, len(stream), 37):
        writer.feed(stream[start : start + 37])
    assert len(writer._segments) == 1
    for n in range(10, 40):
        clock.now += 10  # a segment of 30 s holds three packets
        writer.feed(_packet(n))
    files = writer._segments
    # what is older than the window (60 s) is gone, the newest stays
    assert 2 <= len(files) <= 4
    saved = tmp_path / "saved.pcap"
    writer.save(saved)
    count = _count(saved)
    assert 6 <= count <= 12
    assert writer.status()["bytes"] > 0
    writer.close()
    assert not writer._segments
    assert [p.name for p in tmp_path.iterdir()] == ["saved.pcap"]  # nothing else on the disk


def test_the_size_limit_drops_segments_too(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=10**6, max_bytes=2 * 1024 * 1024)
    writer._clock = clock
    writer.new_stream()
    writer.feed(HEADER)
    for n in range(60):
        clock.now += 1
        writer.feed(_packet(n, 60000))
    held = sum(seg["bytes"] for seg in writer._segments)
    assert held <= 2 * 1024 * 1024 + 60016 * 2
    writer.close()


def test_a_ring_that_holds_nothing_cannot_be_saved(tmp_path):
    writer = SegmentWriter(60, 10**6)
    try:
        writer.save(tmp_path / "x.pcap")
    except ValueError:
        return
    raise AssertionError("expected ValueError")


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()


async def _call(client, command, **data):
    await client.send_json_auto_id({"type": command, **data})
    return await client.receive_json()


async def test_the_ring_buffer_runs_is_saved_and_stopped(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    eid = entry.entry_id

    status = (await _call(client, STATUS, entry_id=eid))["result"]
    assert status["ring"] == {"active": False}

    started = await _call(client, RING_START, entry_id=eid, interface="1-lan", minutes=5, mb=50)
    assert started["success"]
    assert started["result"]["ring"]["active"]
    await hass.async_block_till_done(wait_background_tasks=False)

    # the box records one thing at a time
    busy = await _call(client, START, entry_id=eid, interface="1-lan", seconds=30, mb=10)
    assert not busy["success"]
    assert busy["error"]["code"] == "busy"
    again = await _call(client, RING_START, entry_id=eid, interface="1-lan", minutes=5, mb=50)
    assert again["error"]["code"] == "busy"

    # wait until the fake box has delivered its packets
    for _ in range(50):
        manager = hass.data[KEY_CAPTURES][eid]
        if manager.ring and manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))
    saved = await _call(client, RING_SAVE, entry_id=eid)
    assert saved["success"]
    files = saved["result"]["files"]
    assert len(files) == 1
    assert files[0]["ring"] is True
    assert files[0]["name"].endswith("-ring.pcap")
    assert _count(manager.directory / files[0]["name"]) == 3
    assert saved["result"]["ring"]["active"]  # it goes on recording

    stopped = await _call(client, RING_STOP, entry_id=eid)
    assert stopped["success"]
    await hass.async_block_till_done()
    status = (await _call(client, STATUS, entry_id=eid))["result"]
    assert status["ring"] == {"active": False}
    assert not (manager.directory / "ring").exists() or not list(
        (manager.directory / "ring").iterdir()
    )
    # the saved file stays, and a capture can be started again
    assert len(status["files"]) == 1
    again = await _call(client, START, entry_id=eid, interface="1-lan", seconds=30, mb=10)
    assert again["success"]


async def test_saving_an_idle_ring_buffer_is_refused(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    result = await _call(client, RING_SAVE, entry_id=entry.entry_id)
    assert not result["success"]


async def test_the_trigger_entity_saves_the_ring_buffer_after_the_wait(hass, fake_client, entry):
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry,
        options={
            **entry.options,
            "ring_autostart": True,
            "ring_trigger": "binary_sensor.nas",
            "ring_trigger_state": "off",
            "ring_after": 5,
        },
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    assert manager.ring_active
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    # a change to another state does nothing
    hass.states.async_set("binary_sensor.nas", "unavailable")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done()
    assert manager.files() == []

    hass.states.async_set("binary_sensor.nas", "off")
    await hass.async_block_till_done()
    assert manager.files() == []  # not yet: it waits
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done(wait_background_tasks=False)
    assert len(manager.files()) == 1
    assert manager.files()[0]["ring"] is True

    await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
    assert not (manager.directory / "ring").exists() or not list(
        (manager.directory / "ring").iterdir()
    )


async def test_a_trigger_save_that_fails_is_listed_and_warned(hass, fake_client, entry, caplog):
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry,
        options={**entry.options, "ring_trigger": "binary_sensor.nas", "ring_after": 5},
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    # a ring buffer narrowed to a device that sends nothing: the save keeps nothing
    manager.ring_start("1-lan", 5, 50 * 1048576, "aa:bb:cc:dd:ee:99", (), "Drucker")
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    hass.states.async_set("binary_sensor.nas", "off")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done(wait_background_tasks=False)

    assert manager.files() == []
    [failure] = manager.failures
    assert failure["ring"] is True
    assert failure["trigger"] == "binary_sensor.nas"
    assert failure["device_name"] == "Drucker"
    assert "ring buffer was not saved after binary_sensor.nas" in caplog.text
    manager.ring_stop()
    await hass.async_block_till_done()


async def test_a_saved_ring_buffer_names_its_trigger_and_packets(hass, fake_client, entry):
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 50 * 1048576)
    for _ in range(50):
        if manager.ring.writer.status()["bytes"] > 24:
            break
        await hass.async_add_executor_job(lambda: __import__("time").sleep(0.05))

    await manager.async_ring_save(trigger="binary_sensor.nas")
    [item] = await hass.async_add_executor_job(manager.files)
    assert (item["ring"], item["trigger"], item["packets"]) == (True, "binary_sensor.nas", 3)
    assert item["cause"] == "trigger"
    assert item["seconds"] == 2.0
    manager.ring_stop()
    await hass.async_block_till_done()


async def test_ending_the_ring_buffer_saves_what_it_holds() -> None:
    """The ring buffer never drops what it holds: ending it keeps it as a capture first."""
    from custom_components.fritz_box_settings.capture import CaptureManager

    class Writer:
        def status(self):
            return {"bytes": 10}

    class Stop:
        def __init__(self):
            self.is_set_ = False

        def set(self):
            self.is_set_ = True

    manager = CaptureManager.__new__(CaptureManager)
    ring = type("R", (), {"writer": Writer(), "stop": Stop()})()
    manager.ring = ring
    manager.main = manager.source = manager._ring_task = None
    manager.rings = {"on": []}
    manager._store = None
    saved = []

    async def save(trigger=None, cause="button"):
        saved.append((trigger, cause))
        return "x-ring.pcap"

    manager.async_ring_save = save
    assert await manager.async_ring_stop() == "x-ring.pcap"
    assert saved == [(None, "stop")]
    assert ring.stop.is_set_


async def test_the_ring_buffer_is_saved_and_ended_when_home_assistant_stops(
    hass, fake_client, entry
):
    ended = threading.Event()

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        if stop.wait(5):
            ended.set()
        return "stopped"

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)
    directory = manager.directory

    await hass.async_stop(force=True)

    assert ring.stop.is_set()
    assert ended.wait(1)
    [saved] = directory.glob("*-ring.pcap")
    assert json.loads(meta_path(saved).read_text())["cause"] == "shutdown"
    assert entry.entry_id not in hass.data[KEY_CAPTURES]


@pytest.mark.parametrize(
    ("end", "cause"), [("save", "button"), ("stop", "stop"), ("unload", "unload")]
)
async def test_a_saved_ring_buffer_says_what_saved_it(hass, fake_client, entry, end, cause):
    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)

    if end == "save":
        await manager.async_ring_save()
    elif end == "stop":
        await manager.async_ring_stop()
    else:
        await hass.config_entries.async_unload(entry.entry_id)

    [item] = await hass.async_add_executor_job(manager.files)
    assert (item["ring"], item["trigger"], item["cause"]) == (True, None, cause)
    manager.ring_stop()
    await hass.async_block_till_done()


def test_a_record_that_claims_too_much_is_not_a_stream(tmp_path):
    import pytest

    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=Clock())
    bad = struct.pack("<IIII", 100, 0, 10**9, 10**9)
    with pytest.raises(ValueError):
        writer.feed(HEADER + bad + b"x" * 100)


@pytest.mark.parametrize("end", ["unload", "shutdown"])
async def test_nothing_is_saved_on_reload_or_stop_when_switched_off(hass, fake_client, entry, end):
    ended = threading.Event()

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        sink(HEADER + _packet(1))
        if stop.wait(5):
            ended.set()
        return "stopped"

    fake_client.capture = capture
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_save_on_end": False}
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    ring = manager.ring_start("1-lan", 5, 10 * 1048576)
    for _ in range(100):
        if ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)
    directory = manager.directory

    if end == "shutdown":
        await hass.async_stop(force=True)
    else:
        await hass.config_entries.async_unload(entry.entry_id)
        await hass.async_block_till_done()

    assert ring.stop.is_set()
    assert ended.wait(1)
    assert list(directory.glob("*.pcap")) == []


def test_a_packet_filter_is_cleaned_and_checked():
    assert clean_bpf("  host 192.168.178.21\n  or (udp port 53) ") == (
        "host 192.168.178.21 or (udp port 53)"
    )
    assert clean_bpf(None) == ""
    for bad in ("host a; reboot", "host $(x)", 'host "a"', "(arp", "arp)", "arp or", "a" * 513):
        with pytest.raises(InvalidFilter):
            clean_bpf(bad)


def test_a_filtered_ring_forgets_old_packets_while_nothing_arrives(tmp_path):
    clock = Clock()
    writer = SegmentWriter(window_seconds=60, max_bytes=10**9, clock=clock, expire=True)
    writer.feed(HEADER + _packet(1))
    clock.now = 59
    assert writer.status()["bytes"] > 0
    clock.now = 61
    assert writer.status()["bytes"] == 0
    with pytest.raises(ValueError):
        writer.save(tmp_path / "x.pcap")
    writer.feed(_packet(2))
    writer.save(tmp_path / "y.pcap")
    assert _count(tmp_path / "y.pcap") == 1


async def test_a_ring_buffer_ends_when_the_box_refuses_its_filter(
    hass, hass_ws_client, fake_client, entry
):
    asked = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        asked.append(bpf)
        raise FilterRejected("the box refused the packet filter")

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576, bpf="hostt  a")
    await hass.async_block_till_done(wait_background_tasks=True)

    assert asked == ["hostt a"]  # asked once, and never without the filter
    assert not manager.ring_active
    [failure] = manager.failure_list()
    assert (failure["cause"], failure["bpf"]) == ("filter", "hostt a")
    client = await hass_ws_client(hass)
    status = (await _call(client, STATUS, entry_id=entry.entry_id))["result"]
    assert status["ring_problem"] == {
        "state": "filter_refused",
        "error": "the box refused the packet filter",
    }


async def test_the_ring_buffer_of_the_options_starts_with_its_filter(hass, fake_client, entry):
    asked = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        asked.append((interface, bpf))
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_autostart": True, "ring_filter": "udp port 53"}
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    for _ in range(100):
        if manager.ring and manager.ring.writer.status()["bytes"]:
            break
        await hass.async_add_executor_job(time.sleep, 0.02)

    assert asked == [("1-lan", "udp port 53")]
    assert manager.ring_state()["bpf"] == "udp port 53"
    await manager.async_ring_save()
    [item] = await hass.async_add_executor_job(manager.files)
    assert item["bpf"] == "udp port 53"
    manager.ring_stop()
    await hass.async_block_till_done()


def _holding(fake_client) -> list:
    """A box that streams a packet and waits; remembers what each capture was asked for."""
    asked = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None, bpf=""):
        asked.append((interface, bpf))
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    return asked


async def _until(hass, condition):
    for _ in range(150):
        if condition():
            return
        await hass.async_add_executor_job(time.sleep, 0.02)
    raise AssertionError("not reached")


def _holds(hass, entry) -> bool:
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    return bool(manager.ring and manager.ring.writer.status()["bytes"])


async def _end(hass, entry):
    await hass.data[KEY_CAPTURES][entry.entry_id].async_ring_stop()
    await hass.async_block_till_done()


@pytest.mark.parametrize(
    ("states", "saves"),
    [
        (("unavailable", "on"), 0),
        (("unknown", "on"), 0),
        (("unavailable", "off"), 1),
        (("off",), 1),
    ],
)
async def test_being_unavailable_for_a_while_is_no_change(hass, fake_client, entry, states, saves):
    _holding(fake_client)
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry,
        options={**entry.options, "ring_trigger": "binary_sensor.nas", "ring_after": 0},
    )
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    for state in states:
        hass.states.async_set("binary_sensor.nas", state)
        await hass.async_block_till_done()
        async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=5))
        await hass.async_block_till_done(wait_background_tasks=False)

    assert len(manager.files()) == saves
    await _end(hass, entry)


async def test_the_ring_buffer_can_be_started_again_at_once(hass, fake_client, entry):
    _holding(fake_client)
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    await manager.async_ring_stop()
    manager.ring_start("1-lan", 5, 10 * 1048576)

    assert manager.ring_active
    await _end(hass, entry)


async def test_a_ring_buffer_that_gets_nothing_is_logged_once_and_shown(
    hass, fake_client, entry, caplog, monkeypatch
):
    from custom_components.fritz_box_settings import capture as module

    monkeypatch.setattr(module, "RING_RETRY_SECONDS", (0.02,))
    tries = []

    def capture(interface, path, seconds, max_bytes, stop, progress, sink=None):
        tries.append(1)
        if len(tries) < 4:
            raise OSError("unreachable")
        sink(HEADER + _packet(1))
        stop.wait(5)
        return "stopped"

    fake_client.capture = capture
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry) and manager.ring.error is None)

    assert caplog.text.count("gets nothing, it keeps trying") == 1
    assert "records again" in caplog.text
    assert manager.ring_problem is None
    await _end(hass, entry)


@pytest.mark.parametrize("save_on_end", [True, False])
async def test_a_running_ring_buffer_comes_back_after_a_reload(
    hass, fake_client, entry, save_on_end
):
    asked = _holding(fake_client)
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_save_on_end": save_on_end}
    )
    await _setup(hass, entry)
    hass.data[KEY_CAPTURES][entry.entry_id].ring_start("1-eth1", 7, 20 * 1048576, bpf="arp")
    await _until(hass, lambda: _holds(hass, entry))

    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    ring = hass.data[KEY_CAPTURES][entry.entry_id].ring
    assert (ring.interface, ring.minutes, ring.max_bytes, ring.bpf) == (
        "1-eth1",
        7,
        20 * 1048576,
        "arp",
    )
    await _until(hass, lambda: len(asked) == 2)

    # ended on purpose it stays ended
    await _end(hass, entry)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert not hass.data[KEY_CAPTURES][entry.entry_id].ring_active


async def test_settings_changed_while_it_runs_count_from_the_next_start(hass, fake_client, entry):
    asked = _holding(fake_client)
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))
    assert not manager.ring_state()["outdated"]

    manager.async_configure(minutes=9, filter="arp")

    assert (manager.ring.minutes, manager.ring.bpf) == (5, "")
    assert manager.ring_state()["outdated"]
    # after a reload it starts with the new settings
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    ring = hass.data[KEY_CAPTURES][entry.entry_id].ring
    assert (ring.minutes, ring.bpf, ring.origin) == (9, "arp", "restart")
    await _until(hass, lambda: asked[-1] == ("1-lan", "arp"))
    await _end(hass, entry)


async def test_ending_a_ring_buffer_tells_whether_it_was_saved(
    hass, hass_ws_client, fake_client, entry
):
    _holding(fake_client)
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    # narrowed to a device that sends nothing: nothing can be kept
    manager.ring_start("1-lan", 5, 10 * 1048576, "aa:bb:cc:dd:ee:99")
    await _until(hass, lambda: _holds(hass, entry))

    reply = await _call(client, RING_STOP, entry_id=entry.entry_id)

    assert reply["result"] == {"saved": None, "held": True}
    assert manager.ring_problem[0] == "save_failed"


async def test_the_entities_tell_about_the_ring_buffer(hass, fake_client, entry):
    _holding(fake_client)
    hass.states.async_set("binary_sensor.nas", "on")
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_trigger": "binary_sensor.nas"}
    )
    await _setup(hass, entry)
    problem = "binary_sensor.fritz_network_ring_problem"
    last = "sensor.fritz_network_ring_last_save"
    switch = "switch.fritz_network_ring_buffer"
    button = "button.fritz_network_ring_save"

    # a trigger and no ring buffer: nothing would be saved
    assert hass.states.get(problem).state == "on"
    assert hass.states.get(problem).attributes["reason"] == "trigger_without_ring"
    assert hass.states.get(last).state == "unknown"
    # with a trigger set, switch and button are there from the start
    with pytest.raises(HomeAssistantError) as refused:
        await hass.services.async_call("button", "press", {"entity_id": button}, blocking=True)
    assert refused.value.translation_key == "ring_not_running"

    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    await _until(hass, lambda: _holds(hass, entry))
    await hass.async_block_till_done()
    assert hass.states.get(problem).state == "off"
    with pytest.raises(HomeAssistantError) as busy:
        await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    assert busy.value.translation_key == "ring_busy"

    await hass.services.async_call("button", "press", {"entity_id": button}, blocking=True)
    await hass.async_block_till_done()
    saved = hass.states.get(last)
    assert saved.state != "unknown"
    assert saved.attributes["cause"] == "button"
    assert saved.attributes["file"].endswith("-ring.pcap")
    await _end(hass, entry)
    # what was saved last is kept over a reload
    kept = hass.states.get(last)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert hass.states.get(last).attributes == kept.attributes


async def test_the_running_sensor_tells_how_the_ring_buffer_runs(hass, fake_client, entry):
    _holding(fake_client)
    await _setup(hass, entry)
    running = "binary_sensor.fritz_network_ring_running"
    assert hass.states.get(running).state == "off"

    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 7, 20 * 1048576, bpf="arp")
    await _until(hass, lambda: _holds(hass, entry))
    # what it holds is told anew by the minute
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=61))
    await hass.async_block_till_done()

    state = hass.states.get(running)
    assert state.state == "on"
    told = state.attributes
    assert (told["started_by"], told["interface"], told["minutes"]) == ("panel", "1-lan", 7)
    assert (told["size_limit_mb"], told["filter"], told["error"]) == (20, "arp", None)
    assert told["running_since"]
    assert "held_mb" in told and "held_seconds" in told

    await _end(hass, entry)
    state = hass.states.get(running)
    assert state.state == "off"
    assert "interface" not in state.attributes


async def test_the_switch_and_button_of_the_box_are_there_also_after_an_earlier_version(
    hass, fake_client, entry
):
    from homeassistant.helpers import entity_registry as er

    registry = er.async_get(hass)
    await _setup(hass, entry)
    switch, button = "switch.fritz_network_ring_buffer", "button.fritz_network_ring_save"
    for entity_id in (switch, button):
        assert registry.async_get(entity_id).disabled_by is None
    assert hass.states.get(switch).state == "off"

    # as an earlier version left them, and one the user switched off themself
    registry.async_update_entity(switch, disabled_by=er.RegistryEntryDisabler.INTEGRATION)
    registry.async_update_entity(button, disabled_by=er.RegistryEntryDisabler.USER)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()

    assert registry.async_get(switch).disabled_by is None
    assert registry.async_get(button).disabled_by is er.RegistryEntryDisabler.USER


async def _save_action(hass, **data):
    await hass.services.async_call(DOMAIN, "ring_save", data, blocking=True)
    await hass.async_block_till_done()


async def test_the_action_saves_the_ring_buffer_at_once(hass, fake_client, entry):
    from homeassistant.exceptions import ServiceValidationError

    _holding(fake_client)
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    for data in ({}, {"all": True}):
        with pytest.raises(ServiceValidationError) as refused:
            await _save_action(hass, **data)
        assert refused.value.translation_key == "ring_not_running"

    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))
    await _save_action(hass, entity_id="switch.fritz_network_ring_buffer")

    [item] = await hass.async_add_executor_job(manager.files)
    assert item["cause"] == "action"
    with pytest.raises(ServiceValidationError) as nothing:
        await _save_action(hass, entity_id="sensor.fritz_network_failed_polls")
    assert nothing.value.translation_key == "no_ring_target"
    await _end(hass, entry)


async def test_the_action_can_wait_before_it_saves(hass, fake_client, entry):
    _holding(fake_client)
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    await _save_action(hass, delay=30)
    await _save_action(hass, delay=30)  # while one waits, none is added
    assert manager.files() == []
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=31))
    await hass.async_block_till_done(wait_background_tasks=False)

    assert [f["cause"] for f in manager.files()] == ["action"]

    # a ring buffer that ends while a save waits drops the wait: ending saves
    await _save_action(hass, delay=30)
    await _end(hass, entry)
    assert manager._cancel_later is None


OLD_OPTIONS = {
    "ring_autostart": True,
    "ring_interface": "1-eth1",
    "ring_minutes": 12,
    "ring_mb": 40,
    "ring_filter": "udp port 53",
    "ring_trigger": "binary_sensor.nas",
    "ring_trigger_state": "off",
    "ring_after": 7,
    "ring_repeater": "aa:bb:cc:00:00:09",
    "ring_repeater_interface": "1-ath1",
    "ring_repeater_mb": 30,
}


async def test_the_options_of_earlier_versions_are_taken_over_once(hass, fake_client, entry):
    asked = _holding(fake_client)
    hass.config_entries.async_update_entry(entry, options={**entry.options, **OLD_OPTIONS})
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]

    assert manager.ring_config == {
        "interface": "1-eth1",
        "minutes": 12,
        "mb": 40,
        "filter": "udp port 53",
        "device": None,
    }
    assert manager.ring_trigger == {"entity": "binary_sensor.nas", "state": "off", "after": 7}
    # also of a repeater that is not controlled right now
    assert manager.rings["config"]["aa:bb:cc:00:00:09"] == {
        "interface": "1-ath1",
        "minutes": 12,
        "mb": 30,
    }
    # moved: nothing of it stays in the options, and the entry is of the new version
    assert not set(OLD_OPTIONS) & set(entry.options)
    assert entry.minor_version == 3
    await _until(hass, lambda: _holds(hass, entry))  # the autostart became "on"
    assert asked == [("1-eth1", "udp port 53")]

    # what is changed afterwards stays: the old options do not come back over it
    await manager.async_ring_stop()
    manager.async_configure(minutes=3)
    manager.async_set_trigger(None, None, 30)
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    assert manager.ring_config["minutes"] == 3
    assert manager.ring_trigger["entity"] is None
    assert not manager.ring_active


async def test_the_old_options_stay_where_they_cannot_be_stored(
    hass, fake_client, entry, monkeypatch
):
    from homeassistant.config_entries import ConfigEntryState

    from custom_components.fritz_box_settings import capture as module

    async def lost(self, data):
        return None  # a write that fails is only logged by the storage

    monkeypatch.setattr(module.Store, "async_save", lost)
    hass.config_entries.async_update_entry(entry, options={**entry.options, **OLD_OPTIONS})

    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    assert entry.state is ConfigEntryState.MIGRATION_ERROR
    assert {key: entry.options[key] for key in OLD_OPTIONS} == OLD_OPTIONS
    assert entry.minor_version == 1


async def test_what_earlier_stages_took_over_is_not_overwritten(
    hass, hass_storage, fake_client, entry
):
    key = f"{DOMAIN}.capture.{entry.entry_id}"
    hass_storage[key] = {
        "version": 1,
        "key": key,
        "data": {"rings": {"config": {"": {"minutes": 3}}, "migrated": True}},
    }
    hass.config_entries.async_update_entry(entry, options={**entry.options, **OLD_OPTIONS})
    await _setup(hass, entry)

    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    assert manager.ring_config["minutes"] == 3
    assert manager.ring_trigger["entity"] is None
    assert not set(OLD_OPTIONS) & set(entry.options)


async def test_a_trigger_set_in_the_panel_counts_at_once(hass, hass_ws_client, fake_client, entry):
    _holding(fake_client)
    hass.states.async_set("binary_sensor.nas", "on")
    hass.states.async_set("binary_sensor.other", "on")
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    async def trigger(entity, **more):
        return await _call(
            client,
            f"{DOMAIN}/capture/ring_trigger",
            entry_id=entry.entry_id,
            entity=entity,
            after=0,
            **more,
        )

    reply = await trigger("binary_sensor.nas")
    assert reply["result"]["ring_trigger"]["entity"] == "binary_sensor.nas"
    assert (await trigger("binary_sensor.other"))["success"]  # the one before is let go
    hass.states.async_set("binary_sensor.nas", "off")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=1))
    await hass.async_block_till_done(wait_background_tasks=False)
    assert manager.files() == []
    hass.states.async_set("binary_sensor.other", "off")
    await hass.async_block_till_done()
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=1))
    await hass.async_block_till_done(wait_background_tasks=False)
    assert [f["trigger"] for f in manager.files()] == ["binary_sensor.other"]

    assert (await trigger("not an entity"))["error"]["code"] == "invalid"
    # what came before the event must still be in the buffer: the one that runs holds 5 minutes
    assert manager.trigger_limit == 290
    manager.async_set_trigger("binary_sensor.nas", None, 290)
    with pytest.raises(ValueError, match="longer than the ring buffer"):
        manager.async_set_trigger("binary_sensor.nas", None, 291)
    manager.async_set_trigger(None, None, 300)  # clearing it is always possible
    await _end(hass, entry)


async def test_the_panel_and_the_entities_share_the_settings(
    hass, hass_ws_client, fake_client, entry
):
    from homeassistant.exceptions import HomeAssistantError

    asked = _holding(fake_client)
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    minutes = "number.fritz_network_ring_minutes"
    size = "number.fritz_network_ring_size"
    interface = "select.fritz_network_ring_interface"
    bpf = "text.fritz_network_ring_filter"

    reply = await _call(
        client,
        f"{DOMAIN}/capture/ring_configure",
        entry_id=entry.entry_id,
        interface="1-lan",
        minutes=8,
        mb=60,
        bpf="arp",
    )
    assert reply["result"]["ring_config"]["minutes"] == 8
    await hass.async_block_till_done()
    assert float(hass.states.get(minutes).state) == 8
    assert float(hass.states.get(size).state) == 60
    assert hass.states.get(bpf).state == "arp"
    # the interface is shown by name, with the id of the box
    lan = "Whole home network (1-lan)"
    vap = "Wi-Fi 2.4 GHz (assumed) (1-vap0)"
    internet = "1. Internetverbindung (2-1)"
    assert hass.states.get(interface).state == lan
    assert hass.states.get(interface).attributes["interface"] == "1-lan"
    assert vap in hass.states.get(interface).attributes["options"]

    async def call(domain, service, entity_id, **data):
        await hass.services.async_call(
            domain, service, {"entity_id": entity_id, **data}, blocking=True
        )

    await call("number", "set_value", minutes, value=4)
    await call("select", "select_option", interface, option=vap)
    await call("text", "set_value", bpf, value="udp port 53")
    status = (await _call(client, STATUS, entry_id=entry.entry_id))["result"]
    assert status["ring_config"] == {
        "interface": "1-vap0",
        "minutes": 4,
        "mb": 60,
        "filter": "udp port 53",
        "device": None,
    }
    # what cannot be applied is refused: a filter on the internet connection
    with pytest.raises(HomeAssistantError) as refused:
        await call("select", "select_option", interface, option=internet)
    assert refused.value.translation_key == "capture_filter_invalid"

    await call("switch", "turn_on", "switch.fritz_network_ring_buffer")
    await _until(hass, lambda: _holds(hass, entry))
    assert asked == [("1-vap0", "udp port 53")]
    await _end(hass, entry)

    # a filter longer than a state holds is left as it is
    long = " or ".join(f"host 192.168.178.{n}" for n in range(1, 15))
    hass.data[KEY_CAPTURES][entry.entry_id].async_configure(filter=long)
    await hass.async_block_till_done()
    assert hass.states.get(bpf).state == "unknown"
    assert hass.states.get(bpf).attributes["too_long"] is True


async def test_saving_on_reload_and_stop_is_a_switch_and_moves_out_of_the_options(
    hass, hass_ws_client, fake_client, entry
):
    # an entry of the stage before: the rings are taken over, this was still an option
    hass.config_entries.async_update_entry(
        entry, options={**entry.options, "ring_save_on_end": False}, minor_version=2
    )
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    switch = "switch.fritz_network_ring_save_on_end"
    assert "ring_save_on_end" not in entry.options
    assert not manager.save_on_end
    assert hass.states.get(switch).state == "off"

    await hass.services.async_call("switch", "turn_on", {"entity_id": switch}, blocking=True)
    status = (await _call(client, STATUS, entry_id=entry.entry_id))["result"]
    assert status["ring_save_on_end"] is True
    reply = await _call(
        client, f"{DOMAIN}/capture/ring_save_on_end", entry_id=entry.entry_id, enabled=False
    )
    assert reply["result"]["ring_save_on_end"] is False
    await hass.async_block_till_done()
    assert hass.states.get(switch).state == "off"
    # kept over a reload
    await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert not hass.data[KEY_CAPTURES][entry.entry_id].save_on_end


def test_the_names_of_the_interfaces_are_those_of_the_panel():
    from custom_components.fritz_box_settings.interface_names import interface_name

    def name(ident, label="x", band=None, language="de", **more):
        return interface_name({"id": ident, "label": label, **more}, band, language)

    assert name("1-eth2") == "LAN-Anschluss 3"
    assert name("1-vap0") == "WLAN 2,4 GHz (angenommen)"
    assert name("1-vap1", band="5ghz") == "WLAN 5 GHz"
    assert name("1-vap7") == "WLAN-Zugangspunkt 8"
    assert name("1-guest4") == "Gastnetz 2,4 GHz"
    assert name("1-wg0", language="en-GB") == "WireGuard connection 0"
    assert name("3-0") == "Routing, gesamter Verkehr"
    assert name("3-17", "AP2") == "Routing: AP2"
    assert name("2-1", "1. Internet") == "1. Internet"
    assert name("1-lan", repeater=True) == "Netzwerk des Repeaters"
    assert name("1-ath0", "ath0", repeater=True, language="fr") == "ath0"


async def test_the_overview_tells_of_ring_buffers(hass, fake_client, entry):
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    assert manager.overview() == {"captures": [], "running": 0, "problems": [], "events": []}

    hass.states.async_set("binary_sensor.door", "off", {"friendly_name": "Door"})
    now = dt_util.utcnow()
    manager.last_saves[""] = {
        "time": now.isoformat(),
        "cause": "trigger",
        "trigger": "binary_sensor.door",
    }
    manager.failures = [
        {"time": now.isoformat(), "ring": True, "cause": "filter", "source": None},
        {"time": (now - timedelta(days=2)).isoformat(), "ring": True, "cause": "button"},
        {"time": now.isoformat(), "ring": False, "error": "no"},
    ]
    manager.set_problem("filter_refused", "no")

    told = manager.overview()

    assert [p["state"] for p in told["problems"]] == ["filter_refused"]
    assert [(e["kind"], e.get("trigger")) for e in told["events"]] == [
        ("saved", "Door"),
        ("ended", None),
        ("capture_failed", None),
    ]


async def test_the_panel_hears_of_a_ring_buffer_at_once(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/subscribe_topology", "entry_id": entry.entry_id}
    )
    await client.receive_json()
    assert (await client.receive_json())["event"]["ring"]["problems"] == []

    manager.set_problem("stopped", "gone")

    told = (await client.receive_json())["event"]["ring"]["problems"]
    assert [p["state"] for p in told] == ["stopped"]


async def test_a_discarded_ring_buffer_ends_without_a_file(
    hass, hass_ws_client, fake_client, entry
):
    _holding(fake_client)
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    reply = await _call(client, RING_STOP, entry_id=entry.entry_id, discard=True)

    assert reply["result"] == {"saved": None, "held": True}
    assert not manager.ring_active
    assert manager.files() == []
    assert manager.last_save is None
    assert manager.rings["on"] == []  # it does not come back


async def test_the_box_and_the_repeaters_have_an_address_for_the_packet_filter(
    hass, hass_ws_client, fake_client, entry
):
    from custom_components.fritz_box_settings.websocket_api import build_topology

    await _setup(hass, entry)
    nodes = build_topology(hass, entry.runtime_data)["nodes"]
    master = next(n for n in nodes if n["role"] == "master")
    assert master["ip"]


async def test_the_panel_hears_when_a_capture_starts_and_ends(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    told = []
    manager.async_add_listener(lambda: told.append(manager.overview()))

    manager.start("1-lan", 60, 10 * 1048576)

    running = told[0]["captures"]
    assert [(c["interface"]["id"], c["seconds"], c["name"]) for c in running] == [
        ("1-lan", 60, None)
    ]
    manager.stop()
    await hass.async_block_till_done(wait_background_tasks=True)
    assert told[-1]["captures"] == []
    assert [e["kind"] for e in told[-1]["events"]] == ["capture_saved"]


async def test_each_ring_buffer_waits_no_longer_than_it_holds(hass, fake_client, entry):
    _holding(fake_client)
    hass.states.async_set("binary_sensor.door", "off")
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 30, 10 * 1048576)
    manager.async_set_trigger("binary_sensor.door", "on", 1500)
    # the long one ends, a short one takes its place: the trigger keeps its long wait
    await manager.async_ring_stop(discard=True)
    manager.ring_start("1-lan", 1, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))

    hass.states.async_set("binary_sensor.door", "on")
    await hass.async_block_till_done(wait_background_tasks=False)
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=55))
    await hass.async_block_till_done(wait_background_tasks=False)
    await _until(hass, lambda: len(manager.files()) == 1)

    assert manager.files()[0]["cause"] == "trigger"
    await manager.async_ring_stop(discard=True)


async def test_a_discarded_ring_buffer_takes_its_waiting_save_along(hass, fake_client, entry):
    _holding(fake_client)
    hass.states.async_set("binary_sensor.door", "off")
    await _setup(hass, entry)
    manager = hass.data[KEY_CAPTURES][entry.entry_id]
    manager.ring_start("1-lan", 5, 10 * 1048576)
    manager.async_set_trigger("binary_sensor.door", "on", 30)
    await _until(hass, lambda: _holds(hass, entry))
    hass.states.async_set("binary_sensor.door", "on")
    await hass.async_block_till_done(wait_background_tasks=False)

    await manager.async_ring_stop(discard=True)
    manager.ring_start("1-lan", 5, 10 * 1048576)
    await _until(hass, lambda: _holds(hass, entry))
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=40))
    await hass.async_block_till_done(wait_background_tasks=False)

    assert manager.files() == []
    await manager.async_ring_stop(discard=True)


def test_a_repeater_capture_keeps_the_band_of_its_interface():
    repeater = CaptureManager(None, "e", None, source="aa:bb", main=CaptureManager(None, "e", None))
    repeater._interfaces = [{"id": "1-ath0", "label": "ath0", "band": "5ghz"}]
    repeater.job = Job("1-ath0", "x.pcap", time.monotonic(), 60, 1)

    assert repeater._running_capture()["interface"]["band"] == "5ghz"
