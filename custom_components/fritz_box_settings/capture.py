"""Packet captures of the box: started from the panel, kept as pcap files, downloaded from there.

The box streams a capture over HTTP for as long as the connection stays open. One capture runs at
a time per box; it ends after the chosen time, at the size limit, or when the user stops it.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Mapping
import contextlib
from dataclasses import dataclass, field
from datetime import datetime, timedelta
import http.client
import json
import logging
from pathlib import Path
import re
import shutil
import struct
import threading
import time
from typing import Any
import uuid
import xml.etree.ElementTree as ET

from aiohttp import web
from homeassistant.components.http import HomeAssistantView
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, HomeAssistant, callback, valid_entity_id
from homeassistant.helpers.event import async_call_later, async_track_state_change_event
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import pcap
from .api import FilterRejected, NoMatch
from .const import (
    CONF_RING_AFTER,
    CONF_RING_AUTOSTART,
    CONF_RING_FILTER,
    CONF_RING_INTERFACE,
    CONF_RING_MB,
    CONF_RING_MINUTES,
    CONF_RING_REPEATER,
    CONF_RING_REPEATER_AUTOSTART,
    CONF_RING_REPEATER_FILTER,
    CONF_RING_REPEATER_INTERFACE,
    CONF_RING_REPEATER_MB,
    CONF_RING_SAVE_ON_END,
    CONF_RING_TRIGGER,
    CONF_RING_TRIGGER_STATE,
    DEFAULT_RING_AFTER,
    DEFAULT_RING_INTERFACE,
    DEFAULT_RING_MB,
    DEFAULT_RING_MINUTES,
    DEFAULT_RING_REPEATER_INTERFACE,
    DOMAIN,
    HISTORY_SAVE_DELAY,
)

_LOGGER = logging.getLogger(__name__)

# the name of an interface as the box has it: type, a dash, a name ("1-lan", "2-1", "3-17")
INTERFACE_RE = re.compile(r"^\d-[0-9A-Za-z_]+$")
# a packet filter is passed to the box as it is: only what the syntax of tcpdump needs
BPF_RE = re.compile(r"^[A-Za-z0-9 .:/()\[\]!&|<>=+*_-]*$")
BPF_MAX = 512
# the box was seen to apply a filter on its home network interfaces; on the internet connection
# it records everything all the same
BPF_INTERFACE_PREFIX = "1-"
# the snap length of the box is 1600: a record that claims more is not a record
MAX_RECORD = 262144
# the interfaces offered when the box does not list its own
DEFAULT_INTERFACES = [
    {"id": "2-1", "label": "1. Internet connection", "group": "internet"},
    {"id": "1-lan", "label": "lan", "group": "lan"},
]
GROUP_ORDER = ["internet", "lan", "wlan", "vpn", "routing"]
INTERFACES_MAX_AGE = 600
STORAGE_VERSION = 1
# the Wi-Fi access points of the box whose band is looked for
WIFI_AP_RE = re.compile(r"^1-vap\d+$")
DETECT_SECONDS = 10
DETECT_PAUSE = 2.0
DETECT_MAX_BYTES = 5 * 1024 * 1024
MIN_SECONDS = 5
MAX_SECONDS = 600
DEFAULT_SECONDS = 60
MAX_BYTES = 200 * 1024 * 1024
DEFAULT_BYTES = 50 * 1024 * 1024
KEEP_FILES = 30
DIR_NAME = "fritzbox_captures"
KEY_CAPTURES = f"{DOMAIN}_captures"
FILE_RE = re.compile(r"^[a-z0-9]+_\d{8}-\d{6}(-[0-9a-f]{12})?(-ring)?\.pcap$")
FILE_PARTS_RE = re.compile(r"^([a-z0-9]+)_\d{8}-\d{6}(?:-([0-9a-f]{12}))?(-ring)?\.pcap$")
# next to each capture a small file with what is known about it: the interface, the device,
# why it ended, how many packets and how long; the list reads it instead of the capture
META_SUFFIX = ".json"
META_RE = re.compile(FILE_RE.pattern.removesuffix("$") + re.escape(META_SUFFIX) + "$")
# the captures that failed or kept nothing are listed too, the newest of them
KEEP_FAILURES = 10
# the ring buffer: segments of this length, kept for the window, never more than the size limit
RING_DIR = "ring"
RING_SEGMENT_SECONDS = 30
RING_MIN_MINUTES = 1
RING_MAX_MINUTES = 30
RING_MAX_MB = 500
RING_RETRY_SECONDS = (5, 15, 60)
RING_STOP_WAIT = 10
# seconds until a change of what is kept about the ring buffers is written
RING_STORE_DELAY = 1
# who started the ring buffer that runs
ORIGIN_SWITCH = "switch"
ORIGIN_PANEL = "panel"
ORIGIN_RESTART = "restart"
# the longest the trigger may wait before it saves
RING_MAX_AFTER = RING_MAX_MINUTES * 60 - 10  # what came before must still be held
# states that say nothing about what the trigger entity watches
NO_STATE = (STATE_UNAVAILABLE, STATE_UNKNOWN)
SAVED_JUST_NOW = "the ring buffer was saved a moment ago"
VIEW_URL = f"/api/{DOMAIN}/capture/{{entry_id}}/{{name}}"


def interface_slug(interface: str) -> str:
    """The part of a file name that stands for an interface: letters and digits only."""
    return re.sub(r"[^a-z0-9]", "", interface.lower())


class InvalidFilter(ValueError):
    """A packet filter that is not sent to the box: its text, or the interface it is for."""


def clean_bpf(text: str | None) -> str:
    """The packet filter as it is sent: one line, single spaces; "" for none.

    Only the shape is checked, the box judges the expression. Raises InvalidFilter.
    """
    bpf = " ".join((text or "").split())
    if len(bpf) > BPF_MAX:
        raise InvalidFilter(f"the packet filter is longer than {BPF_MAX} characters")
    if not BPF_RE.match(bpf):
        raise InvalidFilter("the packet filter has a character that is not allowed")
    depth = 0
    for char in bpf:
        depth += (char == "(") - (char == ")")
        if depth < 0:
            break
    if depth:
        raise InvalidFilter("the brackets of the packet filter do not match")
    if bpf and bpf.split()[-1] in ("and", "or", "not"):
        raise InvalidFilter("the packet filter is not complete")
    return bpf


def check_filter(interface: str, text: str | None) -> str:
    """The packet filter for a capture on an interface, cleaned; raises InvalidFilter."""
    bpf = clean_bpf(text)
    if bpf and not interface.startswith(BPF_INTERFACE_PREFIX):
        raise InvalidFilter("a packet filter works on the home network interfaces only")
    return bpf


def _natural(text: str) -> list[tuple[int, int | str]]:
    """A sort key that puts eth2 before eth10 and 2-1 before 2-3."""
    return [(0, int(p)) if p.isdigit() else (1, p) for p in re.split(r"(\d+)", text) if p]


def curate_interfaces(found: list[dict[str, str]]) -> list[dict[str, str]]:
    """The interfaces of the box worth offering, in groups; the technical ones stay out.

    The box lists about seventy: internal trace and tunnel interfaces among them. Offered are the
    internet connections, the LAN ports, the Wi-Fi access points (the radios give nothing), the
    WireGuard connections and the routing interfaces.
    """
    offered = []
    for item in found:
        interface = item["id"]
        if interface.startswith("2-"):
            group = "internet"
        elif interface == "1-lan" or re.fullmatch(r"1-eth\d+", interface):
            group = "lan"
        elif re.fullmatch(r"1-(vap\d|guest\d?)", interface):
            group = "wlan"
        elif re.fullmatch(r"1-wg\d+", interface):
            group = "vpn"  # the WireGuard connections of the box
        elif interface.startswith("3-"):
            group = "routing"
        else:
            continue
        offered.append({**item, "group": group})
    offered.sort(key=lambda i: (GROUP_ORDER.index(i["group"]), _natural(i["id"])))
    return offered


# the interfaces of a repeater worth offering: its access points ("1-ath0") and its network
REPEATER_AP_RE = re.compile(r"^1-ath\d+$")
REPEATER_LAN_RE = re.compile(r"^1-(lan|eth\d+)$")
# the rows of the raw radio interfaces name the band of an access point: "AP (2.4 GHz, ath0) - ..."
REPEATER_BAND_RE = re.compile(r"\((2\.4|5|6) GHz, (\w+)\)")
REPEATER_BANDS = {"2.4": "2_4ghz", "5": "5ghz", "6": "6ghz"}
REPEATER_FALLBACK = [{"id": "1-lan", "label": "lan", "group": "lan", "repeater": True}]


def curate_repeater_interfaces(found: list[dict[str, str]]) -> list[dict[str, Any]]:
    """The interfaces of a repeater worth offering: the access points with their band, the network.

    The names were seen on a FRITZ!Repeater 1200 AX. A repeater without access points of that
    name gets everything of the home network it lists.
    """
    bands = {}
    for item in found:
        if match := REPEATER_BAND_RE.search(item.get("label", "")):
            bands[f"1-{match.group(2)}"] = REPEATER_BANDS[match.group(1)]
    named = any(REPEATER_AP_RE.match(item["id"]) for item in found)
    offered = []
    for item in found:
        interface = item["id"]
        if REPEATER_AP_RE.match(interface):
            group = "wlan"
        elif REPEATER_LAN_RE.match(interface):
            group = "lan"
        elif not named and interface.startswith("1-"):
            group = "wlan"
        else:
            continue
        offered.append({**item, "group": group, "band": bands.get(interface), "repeater": True})
    offered.sort(key=lambda i: (i["group"] != "wlan", _natural(i["id"])))
    return offered


class RepeaterClient:
    """The capture calls of a repeater. Its client is made anew after an error, so it is looked
    up at every call."""

    def __init__(self, current: Callable[[], Any]) -> None:
        self._current = current

    def _client(self) -> Any:
        client = self._current()
        if client is None:
            raise ValueError("the repeater is not connected")
        return client

    def get_capture_interfaces(self) -> list[dict[str, str]]:
        return self._client().get_capture_interfaces()

    def capture(self, *args: Any, **kwargs: Any) -> str:
        return self._client().capture(*args, **kwargs)


class RingTotalError(ValueError):
    """A ring buffer that would take the ones that run over the memory they may hold."""


def source_prefix(source: str | None) -> str:
    """What a file of a repeater starts with, so two sources never write the same name."""
    return f"r{source.replace(':', '').lower()[-6:]}x" if source else ""


# a Wi-Fi interface is named after a band when this share of the devices seen on it are on it
BAND_SHARE = 0.8
BAND_MIN_DEVICES = 2


def wifi_bands(links: dict[str, Any], ap_mac: str | None = None) -> dict[str, str]:
    """The band of every device the mesh knows on Wi-Fi: {mac: "2_4ghz" | "5ghz" | ...}.

    With ``ap_mac`` only the devices that hang on that access point itself: a device behind a
    repeater has the band it has there, but its traffic reaches the box over the link of the
    repeater, so it would be counted on the wrong band. A multi-link device on several bands
    is left out, as its traffic does not tell which of them carried it.
    """
    # the mesh writes the type in capitals ("WLAN", "LAN")
    return {
        mac: link.band
        for mac, link in links.items()
        if link.link_type.lower() == "wlan"
        and link.band
        and not link.multi_band
        and (ap_mac is None or link.ap_mac == ap_mac)
    }


def decide_band(votes: dict[str, int]) -> str | None:
    """The band an interface carries, from how many devices of each band were seen on it.

    None when too few devices were seen or they are on several bands: that is no answer, and the
    panel then leaves the interface unnamed.
    """
    total = sum(votes.values())
    if total < BAND_MIN_DEVICES:
        return None
    band, count = max(votes.items(), key=lambda item: item[1])
    return band if count / total >= BAND_SHARE else None


def count_bands(seen: dict[str, int], bands: dict[str, str]) -> dict[str, int]:
    """How many different devices of each band appear among the MAC addresses of a capture."""
    votes: dict[str, int] = {}
    for mac in seen:
        if band := bands.get(mac):
            votes[band] = votes.get(band, 0) + 1
    return votes


def detect_wifi_bands(
    client: Any,
    interfaces: list[str],
    bands: dict[str, str],
    directory: Path,
    seconds: int = DETECT_SECONDS,
    pause: float = DETECT_PAUSE,
) -> tuple[dict[str, str | None], dict[str, dict[str, int]]]:
    """Which band each Wi-Fi access point carries, by the devices that packets are sent to on it.

    Records a few seconds on each interface, one after the other with a pause. Only packets *to*
    a device count: they leave over the access point the device is connected to, while a device
    that sends can also show up where it only looks for networks. A device seen on more than one
    interface says nothing and is left out. Returns the band per interface (None where it is not
    clear) and the votes behind it. Blocking: call it from an executor thread.
    """
    seen: dict[str, set[str]] = {}
    for n, interface in enumerate(interfaces):
        if n:
            time.sleep(pause)  # the box ends the one recording before it starts the next
        path = directory / f"detect-{interface_slug(interface)}.pcap"
        try:
            client.capture(
                interface, path, seconds, DETECT_MAX_BYTES, threading.Event(), lambda _: None
            )
            seen[interface] = set(pcap.macs(path, senders=False))
        except ValueError:  # the box sent nothing: nobody is on that access point just now
            seen[interface] = set()
        finally:
            path.unlink(missing_ok=True)
    result: dict[str, str | None] = {}
    votes: dict[str, dict[str, int]] = {}
    for interface, macs in seen.items():
        elsewhere = set().union(*(m for i, m in seen.items() if i != interface))
        votes[interface] = count_bands(dict.fromkeys(macs - elsewhere, 1), bands)
        result[interface] = decide_band(votes[interface])
    return result, votes


class SegmentWriter:
    """Cuts the pcap stream of a capture into segments in memory and keeps only the newest.

    Nothing is written to the disk while it records (flash cards wear out): a save joins the
    segments into one file. Segments end at a packet boundary and each carries the pcap header,
    so any run of them is a capture of its own. What is older than the window, or beyond the
    size limit, is dropped. Thread-safe: the stream is fed from one thread, a save may come
    from another.
    """

    def __init__(
        self,
        window_seconds: float,
        max_bytes: int,
        segment_seconds: float = RING_SEGMENT_SECONDS,
        clock: Any = time.monotonic,
        expire: bool = False,
    ) -> None:
        """With ``expire`` packets older than the window are dropped also while none arrive, as
        happens with a packet filter."""
        self._expire_when_quiet = expire
        self.window_seconds = window_seconds
        self.max_bytes = max_bytes
        self.segment_seconds = segment_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._buffer = b""
        self._record_size = 16
        self._header: bytes | None = None
        self._segments: list[dict[str, Any]] = []  # data (bytearray), start, end, bytes
        self._open = False  # whether the last segment still takes packets

    def new_stream(self) -> None:
        """A new capture of the box begins: its header comes first again."""
        with self._lock:
            self._buffer = b""
            self._header = None
            self._open = False

    def feed(self, chunk: bytes) -> None:
        with self._lock:
            self._buffer += chunk
            if self._header is None:
                if len(self._buffer) < 24:
                    return
                head = self._buffer[:24]
                if head[:4] not in pcap.MAGICS:
                    raise ValueError("not a pcap stream")
                order, _nano, extended = pcap.MAGICS[head[:4]]
                self._order = order
                self._record_size = 24 if extended else 16
                self._header = head
                self._buffer = self._buffer[24:]
            record = struct.Struct(f"{self._order}IIII")
            position = 0
            while len(self._buffer) - position >= self._record_size:
                captured = record.unpack_from(self._buffer, position)[2]
                if captured > MAX_RECORD:
                    # a stream out of step: the buffer would grow without end waiting for it
                    raise ValueError("not a pcap stream")
                end = position + self._record_size + captured
                if len(self._buffer) < end:
                    break
                self._write(self._buffer[position:end])
                position = end
            self._buffer = self._buffer[position:]

    def _write(self, data: bytes) -> None:
        now = self._clock()
        current = self._segments[-1] if self._open and self._segments else None
        if current and (
            now - current["start"] >= self.segment_seconds
            or current["bytes"] >= max(1024 * 1024, self.max_bytes // 10)
        ):
            current = None
        if current is None:
            current = {"data": bytearray(self._header), "start": now, "end": now, "bytes": 24}
            self._segments.append(current)
            self._open = True
        current["data"] += data
        current["bytes"] += len(data)
        current["end"] = now
        self._prune(now)

    def _prune(self, now: float) -> None:
        # the segment being written always stays; the others go when too old or too many bytes
        while len(self._segments) > 1:
            total = sum(seg["bytes"] for seg in self._segments)
            oldest = self._segments[0]
            if now - oldest["end"] <= self.window_seconds and total <= self.max_bytes:
                break
            self._segments.pop(0)

    def _expire(self) -> None:
        if not self._expire_when_quiet:
            return
        now = self._clock()
        while self._segments and now - self._segments[0]["end"] > self.window_seconds:
            self._segments.pop(0)
        if not self._segments:
            self._open = False

    def status(self) -> dict[str, Any]:
        """How much is held: seconds of traffic and bytes."""
        with self._lock:
            self._expire()
            if not self._segments:
                return {"seconds": 0.0, "bytes": 0}
            span = self._clock() - self._segments[0]["start"]
            return {
                "seconds": round(min(span, self.window_seconds + self.segment_seconds), 1),
                "bytes": sum(seg["bytes"] for seg in self._segments),
            }

    def save(self, target: Path) -> int:
        """Join what is held into one pcap file; the number of bytes written.

        Raises ValueError when nothing has arrived yet.
        """
        with self._lock:
            self._expire()
            # a closed segment is never changed again: it is held, not copied; only the open one is
            segments: list[bytes | bytearray] = [seg["data"] for seg in self._segments]
            if segments and self._open:
                segments[-1] = bytes(segments[-1])
        if not segments:
            raise ValueError("the ring buffer holds nothing yet")
        written = 0
        with target.open("wb") as out:
            for index, data in enumerate(segments):
                view = memoryview(data)
                if index:
                    view = view[24:]  # one header is enough
                out.write(view)
                written += len(view)
        return written

    def close(self, *, delete: bool = True) -> None:
        with self._lock:
            self._open = False
            if delete:
                self._segments = []


@dataclass(eq=False)  # a ring buffer is itself: saves that wait are kept by it
class Ring:
    """The ring buffer that runs now: what it records and how long it holds."""

    interface: str
    minutes: int
    max_bytes: int
    writer: SegmentWriter
    device: str | None = None
    ips: tuple[str, ...] = ()
    error: str | None = None
    stop: Any = field(default_factory=threading.Event, repr=False)
    device_name: str | None = None
    bpf: str = ""  # the packet filter the box applies
    origin: str = "panel"  # who started it: autostart, switch or panel
    since: datetime | None = None

    def wait(self, seconds: float) -> float:
        """A wait before a save, cut so that what happened before it is still held."""
        return max(0, min(seconds, self.minutes * 60 - 10))


@dataclass
class Job:
    """The capture that runs now or ran last."""

    interface: str
    name: str
    started: float
    seconds: int
    max_bytes: int
    device: str | None = None  # the MAC the capture is narrowed to afterwards
    ips: tuple[str, ...] = ()
    device_name: str | None = None  # the name of that device when the capture began
    bytes: int = 0
    state: str = "running"  # running, done, failed
    reason: str | None = None  # why it ended: time, size, stopped; the error when it failed
    stop: Any = field(default=None, repr=False)
    bpf: str = ""

    def as_dict(self) -> dict[str, Any]:
        return {
            "interface": self.interface,
            "name": self.name,
            "state": self.state,
            "reason": self.reason,
            "seconds": self.seconds,
            "elapsed": round(min(time.monotonic() - self.started, self.seconds), 1)
            if self.state == "running"
            else None,
            "bytes": self.bytes,
            "max_bytes": self.max_bytes,
            "device": self.device.replace(":", "") if self.device else None,
            "bpf": self.bpf or None,
        }


class CaptureManager:
    """Starts, stops and lists the captures of one box."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry_id: str,
        client: Any,
        *,
        source: str | None = None,
        main: CaptureManager | None = None,
    ) -> None:
        """The captures of the box, or with ``source`` (its MAC) and ``main`` of a repeater.

        All of them keep their files in the directory of the box and their failures in its list.
        """
        self.source = source
        self.main = main
        self._source_name: Callable[[], str] | None = None
        self._login_refused: Callable[[], bool] | None = None
        self.repeaters: dict[str, CaptureManager] = {}
        self._hass = hass
        self._entry_id = entry_id
        self._client = client
        self.job: Job | None = None
        self.bands: dict[str, str] = {}  # interface -> band, as last found
        self.failures: list[dict[str, Any]] = []  # the captures that kept nothing, newest first
        self._store: Store | None = None
        self.detecting = False
        self._interfaces: list[dict[str, str]] | None = None
        self._interfaces_at = 0.0
        self._task: asyncio.Task[None] | None = None
        self.ring: Ring | None = None
        self._ring_task: asyncio.Task[None] | None = None
        # what went wrong with the ring buffer last, (reason, text); a new start clears it
        self.problem: tuple[str, str | None] | None = None
        # kept by the box for itself and its repeaters, by the MAC of the repeater ("" the box):
        # the settings of each ring buffer, the ones that are on (they come back after a reload
        # or restart), the trigger that saves them, and what was saved from one last
        self.rings: dict[str, Any] = _read_rings(None)
        self.last_saves: dict[str, dict[str, Any]] = {}
        # the capture of each recorder that was kept last, by the MAC of the repeater ("" the box)
        self.last_captures: dict[str, dict[str, Any]] = {}
        # the addresses and the name of a device of the box, to narrow a ring buffer to it
        self.host_info: Callable[[str], tuple[tuple[str, ...], str | None]] | None = None
        self._trigger_undo: list[Callable[[], None]] = []
        self.pending: set[str] = set()  # repeaters whose ring buffer may still come at the setup
        self._cancel_later: Callable[[], None] | None = None  # a save an action asked for
        self._listeners: list[Callable[[], None]] = []

    @callback
    def async_add_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Be told when the ring buffer starts, stops or saves; returns the way to stop."""
        self._listeners.append(listener)
        return lambda: self._listeners.remove(listener) if listener in self._listeners else None

    @callback
    def _notify(self) -> None:
        """Tell the listeners; those of the box also hear of its repeaters."""
        box = self.main
        for listener in [*self._listeners, *(box._listeners if box else ())]:  # noqa: SLF001
            listener()

    @property
    def _key(self) -> str:
        return self.source or ""

    @property
    def last_save(self) -> dict[str, Any] | None:
        """What was saved from the ring buffer last: time, file, cause, trigger, size."""
        return (self.main or self).last_saves.get(self._key)

    @property
    def login_refused(self) -> bool:
        """Whether this is a repeater that keeps refusing the login."""
        return self._login_refused is not None and self._login_refused()

    @property
    def ring_problem(self) -> tuple[str, str | None] | None:
        """Why the ring buffer needs a look, as (reason, text); None if all is well.

        The box also says when a trigger entity is set while no ring buffer runs at all.
        """
        if self.login_refused and (self.ring is not None or self.problem):
            return ("login_refused", None)
        if self.ring is not None and self.ring.error:
            return ("error", self.ring.error)
        if self.problem:
            return self.problem
        if (
            self.main is None
            and self.ring_trigger["entity"]
            and not self.pending
            and not any(m.ring_active for m in self.family)
        ):
            return ("trigger_without_ring", None)
        return None

    def _running_capture(self) -> dict[str, Any]:
        """The capture of this recorder that runs now, for the overview of the panel."""
        job = self.job
        assert job is not None
        listed = next((i for i in self._interfaces or [] if i["id"] == job.interface), None)
        left = max(0.0, job.seconds - (time.monotonic() - job.started))
        return {
            "name": self.source_name,
            "interface": {
                **(listed or {"id": job.interface, "label": job.interface}),
                # the bands found are those of the box; a repeater tells its own with the interface
                "band": (listed or {}).get("band")
                if self.source
                else self.bands.get(job.interface),
            },
            "device": job.device_name,
            "seconds": job.seconds,
            "ends": (dt_util.utcnow() + timedelta(seconds=left)).isoformat(),
        }

    def overview(self) -> dict[str, Any]:
        """What the overview of the panel says of the captures of the box and its repeaters.

        The captures that run, how many ring buffers do, those that need a look (see
        ``ring_problem``), and of the last day the last capture and ring buffer save of each
        and what failed. Read from memory only.
        """
        since = (dt_util.utcnow() - timedelta(days=1)).isoformat()
        family = self.family

        def entity_name(entity_id: str | None) -> str | None:
            state = self._hass.states.get(entity_id) if entity_id else None
            return state.name if state else entity_id

        problems = [
            {
                "name": m.source_name,
                "state": found[0],
                "error": found[1],
                "trigger": entity_name(m.ring_trigger["entity"]),
            }
            for m in family
            if (found := m.ring_problem) is not None
        ]
        events = [
            {
                "time": save["time"],
                "name": m.source_name,
                "kind": "saved",
                "cause": save.get("cause"),
                "trigger": entity_name(save.get("trigger")),
            }
            for m in family
            if (save := m.last_save) and str(save.get("time", "")) > since
        ]
        events += [
            {
                "time": f["time"],
                "name": self.name_of(f.get("source"), f.get("source_name")),
                "kind": "ended" if f.get("cause") == "filter" else "not_saved",
                "cause": f.get("cause"),
                "trigger": entity_name(f.get("trigger")),
            }
            for f in self.failures
            if f.get("ring") and str(f.get("time", "")) > since
        ]
        events += [
            {
                "time": kept["time"],
                "name": m.source_name,
                "kind": "capture_saved",
                "seconds": kept.get("seconds"),
                "bytes": kept.get("bytes"),
            }
            for m in family
            if (kept := (self.main or self).last_captures.get(m._key))  # noqa: SLF001
            and str(kept.get("time", "")) > since
        ]
        events += [
            {
                "time": f["time"],
                "name": self.name_of(f.get("source"), f.get("source_name")),
                "kind": "capture_failed",
                "error": f.get("error"),
            }
            for f in self.failures
            if not f.get("ring") and str(f.get("time", "")) > since
        ]
        return {
            "captures": [m._running_capture() for m in family if m.running],  # noqa: SLF001
            "running": sum(m.ring_active for m in family),
            "problems": problems,
            "events": events,
        }

    @callback
    def login_changed(self) -> None:
        """The repeater began or stopped refusing the login."""
        self._notify()

    @callback
    def set_problem(self, reason: str, text: str | None) -> None:
        self.problem = (reason, text)
        self._notify()

    @callback
    def repeater_ring_settled(self, mac: str) -> None:
        """The ring buffer of a repeater has had its chance to start at the setup."""
        self.pending.discard(mac)
        self._notify()

    @callback
    def forget_other_repeaters(self, controlled: set[str]) -> None:
        """Nothing is to come back on a repeater that is no longer controlled."""
        kept = [key for key in self.rings["on"] if not key or key in controlled]
        if kept != self.rings["on"]:
            self.rings["on"] = kept
            self.keep()

    @callback
    def forget_ring(self) -> None:
        """The ring buffer is not to come back: it was ended on purpose, or cannot run."""
        box = self.main or self
        if self._key in box.rings["on"]:
            box.rings["on"].remove(self._key)
            box.keep()

    @property
    def ring_config(self) -> dict[str, Any]:
        """The settings the ring buffer starts with: interface, minutes, mb, filter, device."""
        stored = (self.main or self).rings["config"].get(self._key) or {}
        fallback = DEFAULT_RING_REPEATER_INTERFACE if self.source else DEFAULT_RING_INTERFACE
        return {
            "interface": stored.get("interface") or fallback,
            "minutes": int(stored.get("minutes") or DEFAULT_RING_MINUTES),
            "mb": int(stored.get("mb") or DEFAULT_RING_MB),
            "filter": stored.get("filter") or "",
            "device": stored.get("device") or None,
        }

    @callback
    def async_configure(self, **changes: Any) -> None:
        """Change settings of the ring buffer; they count from its next start.

        Raises ValueError (InvalidFilter for the packet filter) and changes nothing then.
        """
        config = {**self.ring_config, **changes}
        if not INTERFACE_RE.match(str(config["interface"])):
            raise ValueError("unknown interface")
        if not RING_MIN_MINUTES <= config["minutes"] <= RING_MAX_MINUTES:
            raise ValueError("invalid duration")
        if not 1 <= config["mb"] <= RING_MAX_MB:
            raise ValueError("invalid size")
        config["filter"] = check_filter(config["interface"], config["filter"])
        if config["device"] and not re.fullmatch(r"([0-9a-f]{2}:){5}[0-9a-f]{2}", config["device"]):
            raise ValueError("invalid device")
        box = self.main or self
        box.rings["config"][self._key] = config
        box.keep()
        self._notify()

    @property
    def ring_outdated(self) -> bool:
        """Whether the ring buffer that runs has other settings than the next one would get."""
        ring = self.ring
        if ring is None:
            return False
        running = (ring.interface, ring.minutes, ring.max_bytes // 1048576, ring.bpf, ring.device)
        config = self.ring_config
        return running != tuple(
            config[key] for key in ("interface", "minutes", "mb", "filter", "device")
        )

    def start_configured(self, origin: str) -> Ring:
        """Start the ring buffer with its settings; raises ValueError like ring_start."""
        config = self.ring_config
        box = self.main or self
        ips: tuple[str, ...] = ()
        name = None
        if config["device"] and box.host_info is not None:
            ips, name = box.host_info(config["device"])
        return self.ring_start(
            config["interface"],
            config["minutes"],
            config["mb"] * 1048576,
            config["device"],
            ips,
            name,
            bpf=config["filter"],
            origin=origin,
        )

    @property
    def save_on_end(self) -> bool:
        """Whether the ring buffers are saved when the integration is reloaded or Home
        Assistant stops; one setting of the box for all of them."""
        return bool((self.main or self).rings["save_on_end"])

    @callback
    def async_set_save_on_end(self, enabled: bool) -> None:
        box = self.main or self
        box.rings["save_on_end"] = enabled
        box.keep()
        box._notify()  # noqa: SLF001

    @property
    def ring_trigger(self) -> dict[str, Any]:
        """The entity whose change saves the ring buffers, the state and the wait after it."""
        stored = (self.main or self).rings["trigger"]
        after = stored.get("after")
        return {
            "entity": stored.get("entity") or None,
            "state": stored.get("state") or None,
            "after": DEFAULT_RING_AFTER if after is None else int(after),
        }

    @property
    def trigger_limit(self) -> int:
        """The longest wait after the trigger, in seconds.

        What came before the event must still be in every ring buffer that runs; while none
        does, in the one of the box as it is set.
        """
        running = [m.ring.minutes for m in self.family if m.ring is not None]
        minutes = min(running) if running else self.ring_config["minutes"]
        return max(0, min(RING_MAX_AFTER, minutes * 60 - 10))

    @callback
    def async_set_trigger(self, entity: str | None, state: str | None, after: int) -> None:
        """Set or clear the trigger of the box; it counts at once. Raises ValueError."""
        if entity and not valid_entity_id(entity):
            raise ValueError("unknown entity")
        if not 0 <= after <= RING_MAX_AFTER:
            raise ValueError("invalid wait")
        if entity and after > self.trigger_limit:
            raise ValueError("wait longer than the ring buffer")
        self.rings["trigger"] = {
            "entity": entity or None,
            "state": (state or "").strip() or None,
            "after": after,
        }
        self.keep()
        self.watch_trigger()
        self._notify()

    @callback
    def watch_trigger(self) -> None:
        """Watch the trigger entity of the box.

        A change of it (to the chosen state, or any) saves what the ring buffers of the box and
        of its repeaters hold after the wait; a second change in the meantime does not add one.
        Each waits no longer than it holds, so the moment of the change is still in its file, and
        only the ring buffer that ran at the change is saved: one ended or discarded meanwhile is
        not, nor one started in its place. That the entity is unavailable or unknown for a while
        is no change.
        """
        self.unwatch_trigger()
        trigger = self.ring_trigger
        entity, wanted, after = trigger["entity"], trigger["state"], trigger["after"]
        if not entity:
            return
        # the saves that wait, each for the ring buffer that ran at the change
        pending: dict[Ring, Callable[[], None]] = {}

        def schedule(manager: CaptureManager, ring: Ring) -> None:
            async def save(_now: Any) -> None:
                pending.pop(ring, None)
                if manager.ring is ring:
                    await manager.async_save_triggered(entity)

            pending[ring] = async_call_later(self._hass, ring.wait(after), save)

        present = self._hass.states.get(entity)
        # the last state that said something
        last = present.state if present and present.state not in NO_STATE else None

        @callback
        def changed(event: Event) -> None:
            nonlocal last
            old, new = event.data.get("old_state"), event.data.get("new_state")
            if new is None:
                return
            if wanted in NO_STATE:  # asked for on purpose
                if old is None or old.state == new.state or new.state != wanted:
                    return
            else:
                if new.state in NO_STATE:
                    return
                previous, last = last, new.state
                if previous is None or previous == new.state:
                    return  # only a change of the state counts, not of an attribute
                if wanted and new.state != wanted:
                    return
            for manager in self.family:
                if manager.ring is not None and manager.ring not in pending:
                    schedule(manager, manager.ring)

        @callback
        def cancel() -> None:
            for undo in pending.values():
                undo()
            pending.clear()

        self._trigger_undo = [
            async_track_state_change_event(self._hass, [entity], changed),
            cancel,
        ]

    @callback
    def unwatch_trigger(self) -> None:
        for undo in self._trigger_undo:
            undo()
        self._trigger_undo = []

    @classmethod
    async def async_load(cls, hass: HomeAssistant, entry_id: str, client: Any) -> CaptureManager:
        """The manager with the bands found earlier, which are kept over restarts."""
        manager = cls(hass, entry_id, client)
        manager._store = Store(hass, STORAGE_VERSION, f"{DOMAIN}.capture.{entry_id}")  # noqa: SLF001
        stored = await manager._store.async_load()  # noqa: SLF001
        if isinstance(stored, dict) and isinstance(stored.get("bands"), dict):
            manager.bands = {k: v for k, v in stored["bands"].items() if INTERFACE_RE.match(k)}
        if isinstance(stored, dict) and isinstance(kept := stored.get("last_saves"), dict):
            manager.last_saves = {k: v for k, v in kept.items() if isinstance(v, dict)}
        if isinstance(stored, dict) and isinstance(kept := stored.get("last_captures"), dict):
            manager.last_captures = {k: v for k, v in kept.items() if isinstance(v, dict)}
        manager.rings = _read_rings(stored)
        if isinstance(stored, dict) and isinstance(stored.get("failures"), list):
            manager.failures = [f for f in stored["failures"] if isinstance(f, dict)][
                :KEEP_FAILURES
            ]
        return manager

    @callback
    def add_repeater(
        self,
        mac: str,
        current: Callable[[], Any],
        name: Callable[[], str],
        refused: Callable[[], bool] | None = None,
    ) -> CaptureManager:
        """The captures of a repeater of this box.

        ``current`` gives its client of the moment, ``name`` its name: at the setup the mesh may
        not tell it yet, and it may change. ``refused`` says whether it keeps refusing the login.
        """
        manager = CaptureManager(
            self._hass, self._entry_id, RepeaterClient(current), source=mac, main=self
        )
        manager._source_name = name  # noqa: SLF001
        manager._login_refused = refused  # noqa: SLF001
        self.repeaters[mac] = manager
        return manager

    @property
    def source_name(self) -> str | None:
        """The name of the repeater as it is known now; None for the box."""
        return self._source_name() if self._source_name else None

    def name_of(self, source: str | None, kept: str | None) -> str | None:
        """The name of a recorder for the list: the present one, else the one kept with the entry.

        A repeater whose name is not known goes by its MAC, as one that is gone does.
        """
        repeater = (self.main or self).repeaters.get(source) if source else None
        current = repeater.source_name if repeater else None
        return current if current and current != source else kept

    def failure_list(self) -> list[dict[str, Any]]:
        """The failed captures, with the present names of the repeaters."""
        return [
            {**f, "source_name": self.name_of(f.get("source"), f.get("source_name"))}
            for f in list(self.failures)
        ]

    @property
    def family(self) -> list[CaptureManager]:
        """The box and its repeaters."""
        box = self.main or self
        return [box, *box.repeaters.values()]

    def _stored(self) -> dict[str, Any]:
        return {
            "bands": self.bands,
            "failures": self.failures,
            "rings": self.rings,
            "last_saves": self.last_saves,
            "last_captures": self.last_captures,
        }

    @callback
    def keep(self) -> None:
        """Write what is kept about the ring buffers soon: it matters after a restart."""
        if self._store is not None:
            self._store.async_delay_save(self._stored, RING_STORE_DELAY)

    def save_bands(self) -> None:
        """Keep the bands found; in the event loop, the thread that found them may not save."""
        if self._store is not None:
            self._store.async_delay_save(self._stored, HISTORY_SAVE_DELAY)

    @callback
    def _remember_failure(
        self,
        interface: str,
        error: str,
        *,
        device: str | None = None,
        device_name: str | None = None,
        ring: bool = False,
        trigger: str | None = None,
        cause: str | None = None,
        bpf: str = "",
    ) -> None:
        """Keep a capture that failed or kept nothing in the list, so it does not just vanish."""
        box = self.main or self
        box.failures.insert(
            0,
            {
                "id": uuid.uuid4().hex[:12],
                "time": dt_util.utcnow().isoformat(),
                "interface": interface,
                "device": device.replace(":", "") if device else None,
                "device_name": device_name,
                "ring": ring,
                "trigger": trigger,
                "cause": cause,
                "bpf": bpf or None,
                "error": error,
                "source": self.source,
                "source_name": self.source_name,
            },
        )
        del box.failures[KEEP_FAILURES:]
        box.save_bands()

    @callback
    def dismiss_failure(self, failure_id: str) -> bool:
        """Remove a failed capture from the list; False when there is none of that id."""
        kept = [f for f in self.failures if f.get("id") != failure_id]
        if len(kept) == len(self.failures):
            return False
        self.failures = kept
        self.save_bands()
        return True

    async def async_flush(self) -> None:
        if self._store is not None:
            await self._store.async_save(self._stored())
        # an ended ring buffer drops its segments before the box is gone
        tasks = [m._ring_task for m in self.family if m._ring_task and not m._ring_task.done()]  # noqa: SLF001
        if tasks:
            with contextlib.suppress(TimeoutError, asyncio.CancelledError):
                await asyncio.wait_for(asyncio.shield(asyncio.gather(*tasks)), RING_STOP_WAIT)

    def begin_detection(self) -> None:
        """Claim the box for the detection; call it in the event loop, before the executor job.

        Refused while a capture runs or another detection does. The flag is set here, in the same
        step as the check, so no capture can be started in between.
        """
        if self.busy:
            raise ValueError("busy")
        self.detecting = True

    def detect_bands(self, wifi: dict[str, str], *, claimed: bool = False) -> dict[str, Any]:
        """Find out which band the Wi-Fi access points of the box carry; blocking, for an executor.

        ``wifi`` are the devices of the mesh on Wi-Fi at the box itself, {mac: band}. Refused while
        a capture runs. What is found is kept; an access point it is not clear for is left unnamed.
        ``claimed`` says that ``begin_detection`` was called before.
        """
        if not claimed:
            self.begin_detection()
        directory = self.directory
        try:
            interfaces = [i["id"] for i in self.interfaces() if WIFI_AP_RE.match(i["id"])]
            if not interfaces:
                raise ValueError("no access points")
            directory.mkdir(parents=True, exist_ok=True)
            result, votes = detect_wifi_bands(self._client, interfaces, wifi, directory)
        finally:
            self.detecting = False
        found = {i: band for i, band in result.items() if band}
        # an access point that is clear now replaces the old answer, an unclear one keeps none
        self.bands = {**{k: v for k, v in self.bands.items() if k not in result}, **found}
        return {
            "bands": found,
            "undecided": [i for i, band in result.items() if not band],
            "votes": votes,
        }

    @property
    def directory(self) -> Path:
        return Path(self._hass.config.path(DIR_NAME)) / self._entry_id

    @property
    def running(self) -> bool:
        return self.job is not None and self.job.state == "running"

    @property
    def ring_active(self) -> bool:
        return self.ring is not None

    @property
    def busy(self) -> bool:
        """The box records one thing at a time: a capture, the detection or the ring buffer."""
        return self.running or self.detecting or self.ring_active

    def interfaces(self) -> list[dict[str, str]]:
        """What the box lets a capture listen on; blocking, so call it from an executor thread.

        Asked of the box at most every few minutes; a box that does not tell gets a short list.
        """
        curate = curate_repeater_interfaces if self.source else curate_interfaces
        fallback = REPEATER_FALLBACK if self.source else DEFAULT_INTERFACES
        now = time.monotonic()
        if self._interfaces is None or now - self._interfaces_at > INTERFACES_MAX_AGE:
            try:
                listed = curate(self._client.get_capture_interfaces())
            except (
                OSError,
                ValueError,
                PermissionError,
                http.client.HTTPException,
                ET.ParseError,
            ) as err:
                _LOGGER.debug(
                    "%s did not list its capture interfaces: %s", self.source or "The box", err
                )
                listed = []
            else:
                if not listed:
                    _LOGGER.debug(
                        "%s listed no capture interface to offer", self.source or "The box"
                    )
            self._interfaces = listed or [dict(i) for i in fallback]
            self._interfaces_at = now if listed else now - INTERFACES_MAX_AGE + 30
        return self._interfaces

    def start(
        self,
        interface: str,
        seconds: int,
        max_bytes: int,
        device: str | None = None,
        ips: tuple[str, ...] = (),
        device_name: str | None = None,
        bpf: str = "",
    ) -> Job:
        """Begin a capture; raises ValueError for a bad request or when one is running."""
        if not INTERFACE_RE.match(interface):
            raise ValueError("unknown interface")
        bpf = check_filter(interface, bpf)
        if self.busy:
            raise ValueError("busy")
        seconds = max(MIN_SECONDS, min(MAX_SECONDS, seconds))
        max_bytes = max(1024 * 1024, min(MAX_BYTES, max_bytes))
        stamp = dt_util.now().strftime("%Y%m%d-%H%M%S")
        suffix = f"-{device.replace(':', '')}" if device else ""
        name = f"{source_prefix(self.source)}{interface_slug(interface)}_{stamp}{suffix}.pcap"
        if not FILE_RE.match(name):
            raise ValueError("invalid device")
        job = Job(
            interface=interface,
            name=name,
            started=time.monotonic(),
            seconds=seconds,
            max_bytes=max_bytes,
            device=device,
            ips=ips,
            device_name=device_name,
            bpf=bpf,
        )
        job.stop = threading.Event()
        self.job = job
        self._task = self._hass.async_create_task(self._run(job))
        self._notify()
        return job

    def stop(self) -> None:
        if self.running and self.job is not None and self.job.stop is not None:
            self.job.stop.set()

    def ring_start(
        self,
        interface: str,
        minutes: int,
        max_bytes: int,
        device: str | None = None,
        ips: tuple[str, ...] = (),
        device_name: str | None = None,
        bpf: str = "",
        origin: str = ORIGIN_PANEL,
    ) -> Ring:
        """Begin the ring buffer; raises ValueError for a bad request or when the box is busy."""
        if not INTERFACE_RE.match(interface):
            raise ValueError("unknown interface")
        bpf = check_filter(interface, bpf)
        if self.busy:
            raise ValueError("busy")
        minutes = max(RING_MIN_MINUTES, min(RING_MAX_MINUTES, minutes))
        max_bytes = max(1024 * 1024, min(RING_MAX_MB * 1048576, max_bytes))
        if device and not re.fullmatch(r"([0-9a-f]{2}:){5}[0-9a-f]{2}", device):
            raise ValueError("invalid device")
        others = sum(m.ring.max_bytes for m in self.family if m.ring is not None)
        if others + max_bytes > RING_MAX_MB * 1048576:
            raise RingTotalError(f"the ring buffers together may hold at most {RING_MAX_MB} MB")
        writer = SegmentWriter(minutes * 60, max_bytes, expire=bool(bpf))
        ring = Ring(
            interface,
            minutes,
            max_bytes,
            writer,
            device,
            ips,
            device_name=device_name,
            bpf=bpf,
            origin=origin,
            since=dt_util.utcnow(),
        )
        self.ring = ring
        self.problem = None
        # what it starts with are its settings from now on, and it stays on until it is ended
        box = self.main or self
        box.rings["config"][self._key] = {
            "interface": interface,
            "minutes": minutes,
            "mb": max_bytes // 1048576,
            "filter": bpf,
            "device": device,
        }
        if self._key not in box.rings["on"]:
            box.rings["on"].append(self._key)
        box.keep()
        # a background task: it runs for as long as the ring buffer does, and nothing waits for it
        self._ring_task = self._hass.async_create_background_task(
            self._ring_run(ring), f"{DOMAIN}_ring_buffer"
        )
        self._notify()
        return ring

    def ring_stop(self) -> None:
        """End the ring buffer at once; what it holds is dropped (see async_ring_stop)."""
        if self.ring is not None:
            self.ring.stop.set()

    async def async_ring_stop(self, cause: str = "stop", *, discard: bool = False) -> str | None:
        """End the ring buffer, and keep what it holds as a capture file first.

        With ``discard`` nothing is saved: what it holds, and a save that still waits, are gone.

        With the cause "stop" it was ended on purpose and does not come back; after a reload or
        restart it does. Waits until the box is free again, so it can be started anew at once.

        Returns the name of the file, or None where nothing was held or the save failed (a failed
        save is in the list of failures; the ring buffer ends all the same).
        """
        ring = self.ring
        if ring is None:
            return None
        name = None
        if not discard and ring.writer.status()["bytes"]:
            try:
                name = await self.async_ring_save(cause=cause)
            except ValueError as err:
                _LOGGER.warning("The ring buffer ended without a save: %s", err)
        if cause == "stop":
            self.forget_ring()
        ring.stop.set()  # the one that was saved, whatever became of the manager's meanwhile
        task = self._ring_task
        if self.ring is ring and task is not None and not task.done():
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(asyncio.shield(task), RING_STOP_WAIT)
        return name

    async def async_stop_rings(self, cause: str = "stop") -> None:
        """End the ring buffers of the box and of its repeaters; each is saved first."""
        for manager in self.family:
            await manager.async_ring_stop(cause)

    async def async_save_triggered(self, trigger: str) -> None:
        """Save this ring buffer after the trigger entity changed; a failure is only logged."""
        try:
            await self.async_ring_save(trigger=trigger)
        except ValueError as err:
            # nobody waits for this save: say it where it is seen (the panel lists it too)
            _LOGGER.warning(
                "The ring buffer was not saved after %s changed (%s): %s",
                trigger,
                self.source_name or "box",
                err,
            )

    async def _ring_run(self, ring: Ring) -> None:
        def work() -> str | None:
            """Record until the ring buffer is ended; returns why the box refused its filter."""
            shutil.rmtree(
                self.directory / RING_DIR, ignore_errors=True
            )  # segments of versions that wrote them to the disk
            failures = 0

            def failed(error: str) -> None:
                if ring.error is None:
                    _LOGGER.warning(
                        "The ring buffer on %s gets nothing, it keeps trying: %s",
                        ring.interface,
                        error,
                    )
                    ring.error = error
                    self._hass.loop.call_soon_threadsafe(self._notify)
                ring.error = error

            def works() -> None:
                if ring.error is not None:
                    _LOGGER.info("The ring buffer on %s records again", ring.interface)
                    ring.error = None
                    self._hass.loop.call_soon_threadsafe(self._notify)

            def received(chunk: bytes) -> None:
                ring.writer.feed(chunk)
                works()

            while not ring.stop.is_set():
                ring.writer.new_stream()
                try:
                    self._client.capture(
                        ring.interface,
                        None,
                        10**9,
                        10**12,
                        ring.stop,
                        lambda _: None,
                        received,
                        **({"bpf": ring.bpf} if ring.bpf else {}),
                    )
                except FilterRejected as err:
                    return str(err)  # asking again would get the same answer
                except NoMatch:
                    works()  # a quiet filtered capture: simply record on
                    failures = 0
                    ring.stop.wait(2)
                except (OSError, ValueError, PermissionError, http.client.HTTPException) as err:
                    if not ring.stop.is_set():
                        failed(str(err))
                    delay = RING_RETRY_SECONDS[min(failures, len(RING_RETRY_SECONDS) - 1)]
                    failures += 1
                    ring.stop.wait(delay)
                else:
                    works()
                    failures = 0
                    ring.stop.wait(2)  # the box ends one recording before it starts the next
            return None

        try:
            if refused := await self._hass.async_add_executor_job(work):
                _LOGGER.warning("The ring buffer on %s ended: %s", ring.interface, refused)
                self._remember_failure(
                    ring.interface,
                    refused,
                    device=ring.device,
                    device_name=ring.device_name,
                    ring=True,
                    cause="filter",
                    bpf=ring.bpf,
                )
                self.problem = ("filter_refused", refused)
                self.forget_ring()
        except Exception as err:  # noqa: BLE001 - the thread must not take the loop with it
            _LOGGER.exception("The ring buffer on %s stopped", ring.interface)
            self.problem = ("stopped", str(err))
            self.forget_ring()
        finally:
            ring.stop.set()  # a cancelled task must not leave its thread reading from the box
            await self._hass.async_add_executor_job(ring.writer.close)
            if self.ring is ring:
                self._drop_later()
                self.ring = None
            self._notify()

    def ring_state(self) -> dict[str, Any]:
        ring = self.ring
        if ring is None:
            return {"active": False}
        return {
            "active": True,
            "interface": ring.interface,
            "device": ring.device.replace(":", "") if ring.device else None,
            "minutes": ring.minutes,
            "max_mb": ring.max_bytes // 1048576,
            "bpf": ring.bpf or None,
            "outdated": self.ring_outdated,
            "error": ring.error,
            **ring.writer.status(),
        }

    def _save_ring(self, ring: Ring, trigger: str | None, cause: str) -> tuple[str, dict[str, Any]]:
        stamp = dt_util.now().strftime("%Y%m%d-%H%M%S")
        suffix = f"-{ring.device.replace(':', '')}" if ring.device else ""
        slug = f"{source_prefix(self.source)}{interface_slug(ring.interface)}"
        name = f"{slug}_{stamp}{suffix}-ring.pcap"
        path = self.directory / name
        if path.exists():
            # a second save in the same second (the button and a trigger): do not overwrite
            raise ValueError(SAVED_JUST_NOW)
        self.directory.mkdir(parents=True, exist_ok=True)
        if ring.device:
            joined = path.with_suffix(".tmp")
            try:
                ring.writer.save(joined)
                kept = pcap.filter_device(joined, path, ring.device, set(ring.ips))
            finally:
                joined.unlink(missing_ok=True)
            if kept == 0:
                path.unlink(missing_ok=True)
                raise ValueError("the device sent or received nothing in that time")
        else:
            ring.writer.save(path)
        meta = write_meta(
            path,
            {
                "interface": ring.interface,
                "device": ring.device,
                "device_name": ring.device_name,
                "bpf": ring.bpf or None,
                "ring": True,
                "trigger": trigger,
                "cause": cause,
                "source": self.source,
                "source_name": self.source_name,
                "reason": None,
            },
        )
        self._prune()
        return name, meta

    async def async_ring_save(self, trigger: str | None = None, cause: str = "button") -> str:
        """Keep what the ring buffer holds as a capture file; the ring goes on recording.

        ``trigger`` is the entity whose change saved it. Without one, ``cause`` says what did:
        "button", "stop" (the ring buffer was ended), "unload" or "shutdown". A save that fails
        is kept in the list of failures and raises ValueError, also for an error of the disk.
        """
        ring = self.ring
        if ring is None:
            raise ValueError("not running")
        if trigger:
            cause = "trigger"
        try:
            name, meta = await self._hass.async_add_executor_job(
                self._save_ring, ring, trigger, cause
            )
        except (ValueError, OSError) as err:
            self._remember_failure(
                ring.interface,
                str(err),
                device=ring.device,
                device_name=ring.device_name,
                ring=True,
                trigger=trigger,
                cause=cause,
                bpf=ring.bpf,
            )
            if str(err) != SAVED_JUST_NOW:
                self.problem = ("save_failed", str(err))
            self._notify()
            raise ValueError(str(err)) from err
        if self.problem and self.problem[0] == "save_failed":
            self.problem = None
        box = self.main or self
        box.last_saves[self._key] = {
            "time": dt_util.utcnow().isoformat(),
            "file": name,
            "cause": cause,
            "trigger": trigger,
            "bytes": meta.get("bytes"),
            "packets": meta.get("packets"),
        }
        box.keep()
        self._notify()
        return name

    @callback
    def async_save_later(self, delay: float) -> None:
        """Save the ring buffer after a wait, to catch what follows an event. The wait is no
        longer than the ring buffer holds, or the event would be gone from it. While one save
        waits, another is not added. A ring buffer that ends before drops it: ending saves."""
        if self._cancel_later is not None or self.ring is None:
            return

        async def save(_now: Any) -> None:
            self._cancel_later = None
            if self.ring is None:
                return
            try:
                await self.async_ring_save(cause="action")
            except ValueError as err:
                # nobody waits for this save: say it where it is seen (the panel lists it too)
                _LOGGER.warning("The ring buffer was not saved after the wait: %s", err)

        self._cancel_later = async_call_later(self._hass, self.ring.wait(delay), save)

    @callback
    def _drop_later(self) -> None:
        if self._cancel_later is not None:
            self._cancel_later()
            self._cancel_later = None

    async def _run(self, job: Job) -> None:
        directory = self.directory
        path = directory / job.name

        def work() -> str:
            directory.mkdir(parents=True, exist_ok=True)

            def progress(written: int) -> None:
                job.bytes = written

            reason = self._client.capture(
                job.interface,
                path,
                job.seconds,
                job.max_bytes,
                job.stop,
                progress,
                **({"bpf": job.bpf} if job.bpf else {}),
            )
            if job.device:
                narrowed = path.with_suffix(".tmp")
                kept = pcap.filter_device(path, narrowed, job.device, set(job.ips))
                narrowed.replace(path)
                job.bytes = path.stat().st_size
                if kept == 0:
                    path.unlink()
                    raise ValueError("the device sent or received nothing in that time")
            write_meta(
                path,
                {
                    "interface": job.interface,
                    "device": job.device,
                    "device_name": job.device_name,
                    "bpf": job.bpf or None,
                    "ring": False,
                    "trigger": None,
                    "source": self.source,
                    "source_name": self.source_name,
                    "reason": reason,
                    "limit_seconds": job.seconds,
                },
            )
            return reason

        try:
            job.reason = await self._hass.async_add_executor_job(work)
            job.state = "done"
            box = self.main or self
            box.last_captures[self._key] = {
                "time": dt_util.utcnow().isoformat(),
                "seconds": round(min(time.monotonic() - job.started, job.seconds)),
                "bytes": job.bytes,
            }
            box.keep()
        except Exception as err:  # noqa: BLE001 - whatever the box or the disk did, the panel shows it
            _LOGGER.warning("The capture on %s failed: %s", job.interface, err)
            job.state = "failed"
            job.reason = str(err)
            self._remember_failure(
                job.interface,
                str(err),
                device=job.device,
                device_name=job.device_name,
                bpf=job.bpf,
            )
            await self._hass.async_add_executor_job(
                lambda: [p.unlink(missing_ok=True) for p in (path, meta_path(path))]
            )
        await self._hass.async_add_executor_job(self._prune)
        self._notify()

    def _prune(self) -> None:
        """Keep the newest captures; their small files of details go with them."""
        directory = self.directory
        found = self._found()
        for path, _stat in found[KEEP_FILES:]:
            if self.is_recording(path.name):
                continue
            path.unlink(missing_ok=True)
            meta_path(path).unlink(missing_ok=True)
        if directory.is_dir():
            for path in directory.iterdir():
                # the details of a capture deleted by hand; those of one just saved stay
                capture = directory / path.name[: -len(META_SUFFIX)]
                if META_RE.match(path.name) and not capture.exists():
                    path.unlink(missing_ok=True)

    def _found(self) -> list[tuple[Path, Any]]:
        """The capture files with their stat, newest first."""
        if not self.directory.is_dir():
            return []
        found = []
        for path in self.directory.iterdir():
            if FILE_RE.match(path.name) and path.is_file():
                # another source may prune the same directory at this moment
                with contextlib.suppress(FileNotFoundError):
                    found.append((path, path.stat()))
        found.sort(key=lambda item: item[1].st_mtime, reverse=True)
        return found

    def files(self) -> list[dict[str, Any]]:
        """The kept captures, newest first, with what is known about each.

        The details come from the small file next to each capture. An older capture that has
        none is counted once (only the record headers are read) and gets one.
        """
        listed = []
        for path, stat in self._found():
            parts = FILE_PARTS_RE.match(path.name)
            recording = self.is_recording(path.name)
            meta = {} if recording else read_meta(path, stat.st_size)
            if recording:
                owner = next(m for m in self.family if m._writes(path.name))  # noqa: SLF001
                meta = {"source": owner.source, "source_name": owner.source_name}
            listed.append(
                {
                    "name": path.name,
                    "bytes": stat.st_size,
                    "time": datetime.fromtimestamp(stat.st_mtime, dt_util.UTC).isoformat(),
                    "interface": path.name.split("_", 1)[0],
                    "interface_id": meta.get("interface"),
                    "device": parts and parts.group(2),
                    "device_name": meta.get("device_name"),
                    "ring": bool(parts and parts.group(3)),
                    "bpf": meta.get("bpf"),
                    "trigger": meta.get("trigger"),
                    "cause": meta.get("cause"),
                    "source": meta.get("source"),
                    "source_name": self.name_of(meta.get("source"), meta.get("source_name")),
                    "reason": meta.get("reason"),
                    "packets": meta.get("packets"),
                    "seconds": meta.get("seconds"),
                    "recording": recording,
                }
            )
        return listed

    def summary(self, name: str) -> pcap.Summary | None:
        """What a kept capture contains; None where it is gone or cannot be read."""
        path = self.directory / name
        if not FILE_RE.match(name) or not path.is_file():
            return None
        try:
            return pcap.summarize(path)
        except (pcap.PcapError, OSError):
            return None

    def is_recording(self, name: str) -> bool:
        """Whether the file is the one a running capture writes, of the box or of a repeater."""
        return any(m._writes(name) for m in self.family)  # noqa: SLF001

    def _writes(self, name: str) -> bool:
        return bool(self.running and self.job and self.job.name == name)

    def delete(self, name: str) -> bool:
        if not FILE_RE.match(name):
            return False
        path = self.directory / name
        if not path.is_file() or self.is_recording(name):
            return False
        path.unlink()
        meta_path(path).unlink(missing_ok=True)
        return True


def meta_path(path: Path) -> Path:
    """The small file with the details of a capture."""
    return path.with_name(path.name + META_SUFFIX)


def write_meta(path: Path, meta: dict[str, Any]) -> dict[str, Any]:
    """Count the finished capture and keep what is known about it next to it; blocking."""
    try:
        size = path.stat().st_size
    except OSError:
        return meta  # deleted meanwhile: nothing to count, and the list must not fail for it
    try:
        packets, first, last = pcap.stats(path)
    except (pcap.PcapError, OSError):
        packets, first, last = None, None, None
    meta = {
        **meta,
        "bytes": size,
        "packets": packets,
        "seconds": round(last - first, 1) if first is not None and last is not None else None,
    }
    with contextlib.suppress(OSError):
        meta_path(path).write_text(json.dumps(meta), encoding="utf-8")
    return meta


def read_meta(path: Path, size: int) -> dict[str, Any]:
    """The details of a capture; made once for a capture that has none yet (or a changed one)."""
    meta: Any = {}
    with contextlib.suppress(OSError, ValueError):
        meta = json.loads(meta_path(path).read_text(encoding="utf-8"))
    if not isinstance(meta, dict):
        meta = {}
    if meta.get("bytes") == size:
        return meta
    # older than the details, or changed after them: counted again, what was known stays
    return write_meta(path, {k: v for k, v in meta.items() if k not in ("packets", "seconds")})


class CaptureDownloadView(HomeAssistantView):
    """Serves a kept capture to an administrator."""

    url = VIEW_URL
    name = f"api:{DOMAIN}:capture"
    requires_auth = True

    async def get(self, request: web.Request, entry_id: str, name: str) -> web.StreamResponse:
        hass: HomeAssistant = request.app["hass"]
        if not request["hass_user"].is_admin:
            return web.Response(status=403)
        manager = hass.data.get(KEY_CAPTURES, {}).get(entry_id)
        if manager is None or not FILE_RE.match(name):
            return web.Response(status=404)
        path = manager.directory / name
        if not await hass.async_add_executor_job(path.is_file):
            return web.Response(status=404)
        if manager.is_recording(name):
            return web.Response(status=409)  # still being written: not a file to take yet
        return web.FileResponse(
            path,
            headers={
                "Content-Type": "application/vnd.tcpdump.pcap",
                "Content-Disposition": f'attachment; filename="{name}"',
            },
        )


@callback
def _async_start(manager: CaptureManager) -> None:
    """Start a ring buffer nobody waits for: what stops it is logged and shown as a problem."""
    try:
        manager.start_configured(ORIGIN_RESTART)
    except (ValueError, TypeError) as err:
        _LOGGER.warning(
            "The ring buffer of %s did not start: %s", manager.source_name or "the box", err
        )
        manager.set_problem("start_failed", str(err))


# what earlier versions kept about the ring buffers in the options of the integration
OLD_RING_OPTIONS = (
    CONF_RING_AUTOSTART,
    CONF_RING_INTERFACE,
    CONF_RING_FILTER,
    CONF_RING_MINUTES,
    CONF_RING_MB,
    CONF_RING_TRIGGER,
    CONF_RING_TRIGGER_STATE,
    CONF_RING_AFTER,
    CONF_RING_REPEATER,
    CONF_RING_REPEATER_AUTOSTART,
    CONF_RING_REPEATER_INTERFACE,
    CONF_RING_REPEATER_FILTER,
    CONF_RING_REPEATER_MB,
    CONF_RING_SAVE_ON_END,
)


def take_over_ring_options(rings: dict[str, Any], options: Mapping[str, Any]) -> None:
    """Add to what is kept about the ring buffers what the options of earlier versions held.

    Done once: what was taken over before is not touched again.
    """
    if rings["migrated"]:
        return
    config, on = rings["config"], rings["on"]
    wanted = [("", CONF_RING_INTERFACE, CONF_RING_MB, CONF_RING_FILTER, CONF_RING_AUTOSTART)]
    if repeater := options.get(CONF_RING_REPEATER):
        wanted.append(
            (
                repeater,
                CONF_RING_REPEATER_INTERFACE,
                CONF_RING_REPEATER_MB,
                CONF_RING_REPEATER_FILTER,
                CONF_RING_REPEATER_AUTOSTART,
            )
        )
    for key, interface, size, bpf, autostart in wanted:
        found = {
            name: options[option]
            for name, option in (
                ("interface", interface),
                ("minutes", CONF_RING_MINUTES),
                ("mb", size),
                ("filter", bpf),
            )
            if options.get(option)
        }
        if found and key not in config:
            config[key] = found
        if options.get(autostart) and key not in on:
            on.append(key)
    if options.get(CONF_RING_TRIGGER) and not rings["trigger"]:
        rings["trigger"] = {
            "entity": options[CONF_RING_TRIGGER],
            "state": options.get(CONF_RING_TRIGGER_STATE) or None,
            "after": options.get(CONF_RING_AFTER, DEFAULT_RING_AFTER),
        }
    rings["migrated"] = True


def _read_rings(stored: Any) -> dict[str, Any]:
    """What is kept about the ring buffers, from the storage; what is not there or odd is empty."""
    rings: dict[str, Any] = {
        "config": {},
        "on": [],
        "trigger": {},
        "save_on_end": True,
        "migrated": False,
    }
    kept = stored.get("rings") if isinstance(stored, dict) else None
    if isinstance(kept, dict):
        for key, empty in list(rings.items()):
            if isinstance(kept.get(key), type(empty)):
                rings[key] = kept[key]
    return rings


async def async_move_ring_options(
    hass: HomeAssistant, entry_id: str, options: Mapping[str, Any]
) -> bool:
    """Move the ring buffer settings of the options into the storage of the captures.

    True only once they are read back from there: the caller then takes them out of the
    options. The storage only logs a write that failed.
    """
    key = f"{DOMAIN}.capture.{entry_id}"
    store: Store = Store(hass, STORAGE_VERSION, key)
    stored = await store.async_load()
    data = dict(stored) if isinstance(stored, dict) else {}
    data["rings"] = rings = _read_rings(data)
    take_over_ring_options(rings, options)
    # an option of its own until the options let go of the ring buffers altogether
    if CONF_RING_SAVE_ON_END in options:
        rings["save_on_end"] = bool(options[CONF_RING_SAVE_ON_END])
    await store.async_save(data)
    read = await Store(hass, STORAGE_VERSION, key).async_load()
    return isinstance(read, dict) and read.get("rings") == rings


@callback
def async_resume_ring(manager: CaptureManager) -> None:
    """Start the ring buffer at the setup if it is on."""
    box = manager.main or manager
    if not manager.ring_active and (manager.source or "") in box.rings["on"]:
        _async_start(manager)


@callback
def async_setup_ring(hass: HomeAssistant, entry: ConfigEntry, manager: CaptureManager) -> None:
    """Bring up the ring buffer of the box and watch the trigger entity.

    The ring buffer of a repeater comes up once the repeater has answered.
    """
    async_resume_ring(manager)
    manager.watch_trigger()
    entry.async_on_unload(manager.unwatch_trigger)
