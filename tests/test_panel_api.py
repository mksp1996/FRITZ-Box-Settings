"""The commands behind the clean-up and filter pages of the panel."""

from dataclasses import replace
from datetime import timedelta

from homeassistant.util import dt as dt_util
import pytest

from custom_components.fritz_box_settings.const import DOMAIN

from .conftest import BOX, LAN, OFFLINE, WLAN

OFFLINE_SENSOR = "sensor.fritz_020000000001_last_online"
CLEANUP = f"{DOMAIN}/cleanup/list"
HIDE = f"{DOMAIN}/devices/hide"
UNHIDE = f"{DOMAIN}/devices/unhide"
BOX_STATE = f"{DOMAIN}/devices/box_state"
BOX_DELETE = f"{DOMAIN}/devices/box_delete"
RESERVATION = f"{DOMAIN}/device/reservation"
PREVIEW = f"{DOMAIN}/filter/preview"
APPLY = f"{DOMAIN}/filter/apply"


async def _setup(hass, entry):
    await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    return entry.runtime_data


def _ago(days):
    return (dt_util.utcnow() - timedelta(days=days)).isoformat()


async def _call(client, command, **data):
    await client.send_json_auto_id({"type": command, **data})
    return await client.receive_json()


async def test_the_clean_up_list_has_offline_devices_with_a_known_time(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _call(client, CLEANUP, entry_id=entry.entry_id)
    assert result["result"]["devices"] == []  # no time on record yet

    hass.states.async_set(OFFLINE_SENSOR, _ago(40))
    result = (await _call(client, CLEANUP, entry_id=entry.entry_id))["result"]

    assert [d["mac"] for d in result["devices"]] == [OFFLINE]
    assert result["devices"][0]["days"] == 40
    assert result["days"] == 30
    assert result["hidden"] == []


async def test_hiding_removes_offline_devices_and_refuses_the_others(
    hass, hass_ws_client, fake_client, entry
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = (
        await _call(
            client, HIDE, entry_id=entry.entry_id, macs=[OFFLINE, LAN, BOX, "02:99:99:99:99:99"]
        )
    )["result"]
    await hass.async_block_till_done()

    assert result["hidden"] == [OFFLINE]
    assert {r["mac"]: r["reason"] for r in result["refused"]} == {
        LAN: "online",
        BOX: "node",
        "02:99:99:99:99:99": "unknown",
    }
    assert entry.options["hidden_macs"] == [OFFLINE]
    assert OFFLINE not in coordinator.data.hosts
    assert LAN in coordinator.data.hosts

    listed = (await _call(client, CLEANUP, entry_id=entry.entry_id))["result"]
    assert [h["mac"] for h in listed["hidden"]] == [OFFLINE]


async def test_deleting_in_the_box_removes_the_device_and_a_return_makes_it_new(
    hass, hass_ws_client, fake_client, entry
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)
    listed = list(fake_client.hosts)
    gone = [h for h in listed if h.mac != OFFLINE]

    def delete(mac):
        fake_client.hosts = gone
        return "deleted"

    fake_client.delete_box_device = delete
    assert hass.states.get(OFFLINE_SENSOR)

    result = await _call(client, BOX_DELETE, entry_id=entry.entry_id, mac=OFFLINE)
    await hass.async_block_till_done()

    assert result["result"] == {"result": "deleted"}
    assert OFFLINE not in coordinator.data.hosts
    assert hass.states.get(OFFLINE_SENSOR) is None
    assert not entry.options.get("hidden_macs")

    fake_client.hosts = listed
    await coordinator.async_refresh()
    await hass.async_block_till_done()

    assert hass.states.get(OFFLINE_SENSOR)


async def test_a_refusal_of_the_box_keeps_the_device(hass, hass_ws_client, fake_client, entry):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)
    asked = []
    fake_client.delete_box_device = lambda mac: asked.append(mac) or "refused"

    result = await _call(client, BOX_DELETE, entry_id=entry.entry_id, mac=OFFLINE)
    assert result["result"] == {"result": "refused"}
    assert OFFLINE in coordinator.data.hosts
    assert hass.states.get(OFFLINE_SENSOR)

    for mac, why in ((LAN, "online"), (BOX, "locked"), ("02:99:99:99:99:99", "missing")):
        result = await _call(client, BOX_DELETE, entry_id=entry.entry_id, mac=mac)
        assert result["result"] == {"result": why}
        result = await _call(client, BOX_STATE, entry_id=entry.entry_id, mac=mac)
        assert result["result"] == {"state": why}
    assert asked == [OFFLINE]


async def test_unhiding_brings_a_device_back(hass, hass_ws_client, fake_client, entry):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    await _call(client, HIDE, entry_id=entry.entry_id, macs=[OFFLINE])
    await hass.async_block_till_done()

    result = await _call(client, UNHIDE, entry_id=entry.entry_id, macs=[OFFLINE])
    await hass.async_block_till_done()

    assert result["result"] == {"unhidden": [OFFLINE]}
    assert entry.options["hidden_macs"] == []
    assert OFFLINE in entry.runtime_data.data.hosts


async def test_the_preview_shows_what_a_filter_would_do_and_writes_nothing(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    options_before = dict(entry.options)

    result = (
        await _call(
            client,
            PREVIEW,
            entry_id=entry.entry_id,
            options={"filter_mode": "include", "filter_devices": [LAN]},
        )
    )["result"]

    assert [d["mac"] for d in result["keep"]] == [LAN]
    assert WLAN in {d["mac"] for d in result["remove"]}
    assert result["add"] == []
    assert result["options"]["filter_mode"] == "include"
    assert LAN in {d["mac"] for d in result["devices"]}
    assert BOX not in {d["mac"] for d in result["devices"]}
    assert dict(entry.options) == options_before


async def test_the_preview_without_changes_shows_the_state(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = (await _call(client, PREVIEW, entry_id=entry.entry_id))["result"]

    assert result["remove"] == [] and result["add"] == []
    assert result["options"] == {
        "filter_mode": "all",
        "filter_devices": [],
        "ignore_guests": False,
        "ignore_private_macs": False,
    }


async def test_applying_needs_the_list_the_caller_was_shown(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    options = {"filter_mode": "include", "filter_devices": [LAN]}
    preview = (await _call(client, PREVIEW, entry_id=entry.entry_id, options=options))["result"]
    shown = [d["mac"] for d in preview["remove"]]

    stale = await _call(client, APPLY, entry_id=entry.entry_id, options=options, expected_remove=[])
    assert not stale["success"]
    assert stale["error"]["code"] == "changed"
    assert entry.options.get("filter_mode") is None

    ok = await _call(client, APPLY, entry_id=entry.entry_id, options=options, expected_remove=shown)
    await hass.async_block_till_done()

    assert ok["success"]
    assert entry.options["filter_mode"] == "include"
    assert entry.options["filter_devices"] == [LAN]
    assert WLAN not in entry.runtime_data.data.hosts


async def test_the_new_commands_need_an_administrator_and_a_known_box(
    hass, hass_ws_client, hass_admin_user, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    for command, extra in (
        (CLEANUP, {}),
        (HIDE, {"macs": []}),
        (UNHIDE, {"macs": []}),
        (PREVIEW, {}),
        (APPLY, {"options": {}, "expected_remove": []}),
    ):
        result = await _call(client, command, entry_id="nope", **extra)
        assert result["error"]["code"] == "not_found", command

    hass_admin_user.groups = []
    client = await hass_ws_client(hass)
    for command, extra in ((CLEANUP, {}), (PREVIEW, {})):
        result = await _call(client, command, entry_id=entry.entry_id, **extra)
        assert result["error"]["code"] == "unauthorized", command


async def test_a_filter_option_the_panel_may_not_set_is_refused(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _call(client, PREVIEW, entry_id=entry.entry_id, options={"hidden_macs": [LAN]})

    assert not result["success"]


ACTION = f"{DOMAIN}/device/action"


async def test_a_device_is_changed_at_the_box_without_any_entity(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)
    ip = next(h.ip for h in fake_client.hosts if h.mac == LAN)

    for action, value, call in (
        ("internet_access", False, ("internet", ip, False)),
        ("priority", True, ("priority", ip, True)),
        ("filter_profile", "filtprof2", ("profile", ip, "filtprof2")),
    ):
        result = await _call(
            client, ACTION, entry_id=entry.entry_id, mac=LAN, action=action, value=value
        )
        assert result["success"], result
        assert call in fake_client.calls
    result = await _call(client, ACTION, entry_id=entry.entry_id, mac=LAN, action="wake_on_lan")
    assert result["success"]
    assert ("wol", LAN) in fake_client.calls


async def test_a_device_action_refuses_unknown_values_devices_and_missing_rights(
    hass, hass_ws_client, fake_client, entry
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)

    unknown_profile = await _call(
        client, ACTION, entry_id=entry.entry_id, mac=LAN, action="filter_profile", value="nope"
    )
    assert not unknown_profile["success"]
    not_a_switch = await _call(
        client, ACTION, entry_id=entry.entry_id, mac=LAN, action="priority", value="on"
    )
    assert not not_a_switch["success"]
    unknown_device = await _call(
        client,
        ACTION,
        entry_id=entry.entry_id,
        mac="02:99:99:99:99:99",
        action="priority",
        value=True,
    )
    assert unknown_device["error"]["code"] == "not_found"

    coordinator.can_write = False
    refused = await _call(
        client, ACTION, entry_id=entry.entry_id, mac=LAN, action="priority", value=True
    )
    assert refused["error"]["code"] == "unauthorized"
    assert not [c for c in fake_client.calls if c[0] in ("priority", "profile")]


async def test_a_switch_for_a_device_without_an_address_is_refused(
    hass, hass_ws_client, fake_client, entry
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)
    coordinator.all_hosts[LAN] = replace(coordinator.all_hosts[LAN], ip="")

    for action in ("internet_access", "priority"):
        result = await _call(
            client, ACTION, entry_id=entry.entry_id, mac=LAN, action=action, value=True
        )
        assert result["error"]["code"] == "not_supported", action
    assert not [c for c in fake_client.calls if c[0] in ("internet", "priority")]


async def test_a_failure_of_the_box_on_a_device_action_is_an_answer_not_a_trace(
    hass, hass_ws_client, fake_client, entry
):
    from fritzconnection.core.exceptions import FritzConnectionException

    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)

    async def fail(host, value):
        raise FritzConnectionException("boom")

    coordinator.async_set_internet_access = fail
    result = await _call(
        client, ACTION, entry_id=entry.entry_id, mac=LAN, action="internet_access", value=False
    )
    assert result["error"]["code"] == "unknown_error"


async def test_a_box_that_cannot_be_reached_is_an_answer_not_a_trace_on_the_address_pages(
    hass, hass_ws_client, fake_client, entry
):
    await _setup(hass, entry)
    client = await hass_ws_client(hass)

    def off():
        raise OSError("no route to host")

    fake_client.get_network = off
    fake_client.get_ip_reservation = lambda mac: off()

    for command, data in (
        ("fritz_box_settings/address/overview", {}),
        ("fritz_box_settings/device/ip", {"mac": LAN}),
        ("fritz_box_settings/address/pool", {"first": "192.168.178.20", "last": "192.168.178.200"}),
    ):
        result = await _call(client, command, entry_id=entry.entry_id, **data)
        assert result["success"] is False, command
        assert result["error"]["code"] == "unknown_error", command


async def test_refresh_asks_the_box_now_and_needs_an_administrator(
    hass, hass_ws_client, fake_client, entry, hass_admin_user
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)

    result = await _call(client, f"{DOMAIN}/refresh", entry_id=entry.entry_id)
    assert result["result"] == {"ok": coordinator.last_update_success}
    assert result["result"]["ok"] is True

    missing = await _call(client, f"{DOMAIN}/refresh", entry_id="nope")
    assert missing["error"]["code"] == "not_found"

    hass_admin_user.groups = []
    client = await hass_ws_client(hass)
    denied = await _call(client, f"{DOMAIN}/refresh", entry_id=entry.entry_id)
    assert denied["error"]["code"] == "unauthorized"


async def test_a_fixed_address_is_set_only_where_it_fits(hass, hass_ws_client, fake_client, entry):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)

    async def ask(mac, ip, fixed=True, expected="192.168.178.30"):
        answer = await _call(
            client,
            RESERVATION,
            entry_id=entry.entry_id,
            mac=mac,
            expected_ip=expected,
            ip=ip,
            fixed=fixed,
        )
        return answer["result"]["result"]

    assert await ask(BOX, "192.168.178.40") == "locked"
    assert await ask("02:99:99:99:99:99", "192.168.178.40") == "missing"
    assert await ask(LAN, "192.168.179.40") == "outside"
    assert await ask(LAN, "192.168.178.255") == "edge"
    assert await ask(LAN, "192.168.178.1") == "gateway"
    assert await ask(LAN, "192.168.178.40", fixed=False) == "invalid"
    fake_client.network = None
    assert await ask(LAN, "192.168.178.40") == "unchecked"
    assert not [c for c in fake_client.calls if c[0] == "reservation"]

    # the same address needs no look at the network
    assert await ask(LAN, "192.168.178.30") == "saved"
    assert coordinator.ip_reservations[LAN][1] is True

    fake_client.writable = False
    coordinator.can_write = False
    answer = await _call(
        client,
        RESERVATION,
        entry_id=entry.entry_id,
        mac=LAN,
        expected_ip="192.168.178.30",
        ip="192.168.178.30",
        fixed=False,
    )
    assert answer["error"]["code"] == "unauthorized"


@pytest.mark.parametrize("result", ["failed", "refused", "unverified"])
async def test_a_doubtful_write_forgets_what_was_read(
    hass, hass_ws_client, fake_client, entry, result
):
    coordinator = await _setup(hass, entry)
    client = await hass_ws_client(hass)
    fake_client.reservation_result = result
    # a time that no read can have: whatever stands there afterwards was read anew
    coordinator.ip_reservations[LAN] = (float("inf"), False)

    await _call(
        client,
        RESERVATION,
        entry_id=entry.entry_id,
        mac=LAN,
        expected_ip="192.168.178.30",
        ip="192.168.178.30",
        fixed=True,
    )
    await hass.async_block_till_done()

    assert coordinator.ip_reservations.get(LAN, (0, None))[0] != float("inf")
