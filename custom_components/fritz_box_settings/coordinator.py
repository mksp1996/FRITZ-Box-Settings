"""DataUpdateCoordinator for the FRITZ!Box network integration."""

from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
from dataclasses import replace
from datetime import datetime, timedelta
import logging
import time
from typing import Any
from xml.etree import ElementTree as ET

from fritzconnection.core.exceptions import (
    FritzAuthorizationError,
    FritzConnectionException,
    FritzSecurityError,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import (
    ConfigEntryAuthFailed,
    HomeAssistantError,
    ServiceValidationError,
)
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util
import requests

from .addresses import AddressNotes
from .api import ROUTE_INTERFACE, FritzNetworkClient
from .const import (
    BACKOFF_AFTER_FAILURES,
    CONF_ADOPT_NAMES,
    CONF_CONSIDER_HOME,
    CONF_NOISE_WARN_DB,
    CONF_SCAN_INTERVAL,
    CONF_SHOW_VENDOR,
    CONF_SKIP_OFFLINE,
    CONF_WAKE_ON_LAN_WIFI,
    DEFAULT_ADOPT_NAMES,
    DEFAULT_CONSIDER_HOME,
    DEFAULT_NOISE_WARN_DB,
    DEFAULT_SCAN_INTERVAL,
    DEFAULT_SHOW_VENDOR,
    DEFAULT_SKIP_OFFLINE,
    DEFAULT_WAKE_ON_LAN_WIFI,
    DOMAIN,
    EVENT_DEVICE_RENAMED,
    EVENT_DEVICE_ROAMED,
    EVENT_INTERNET_DISCONNECTED,
    EVENT_INTERNET_IP_CHANGED,
    EVENT_INTERNET_RECONNECTED,
    EVENT_NEW_DEVICE,
    FILTER_PROFILE_REFRESH_POLLS,
    FIRMWARE_REFRESH_POLLS,
    INTERNET_DETAIL_POLLS,
    INTERNET_EVENTS,
    INTERNET_HISTORY,
    MAX_BACKOFF_SECONDS,
    MESH_KEEP_POLLS,
    RESERVATION_PER_POLL,
    RESERVATION_REFRESH_SECONDS,
    ROAM_CONFIRM_POLLS,
    ROUTES_FAILED_READS,
    ROUTES_GONE_READS,
    ROUTES_POLLS,
    VPN_EMPTY_POLLS,
    VPN_VERIFY_SECONDS,
    WAN_OVERRIDE_SECONDS,
    vpn_identifier,
)
from .filters import select_hosts
from .history import DeviceHistory
from .latency import LatencyMonitor
from .models import (
    HOST_LINKS,
    ClientLink,
    FirmwareInfo,
    Host,
    InternetInfo,
    MeshNode,
    MeshTopology,
    NetworkData,
    PortRule,
    VpnConnection,
    WifiNetwork,
    dhcp_pool_of,
    parse_firmware,
    parse_internet,
    parse_vpn,
)
from .routes import RouteRefused, home_network, validate_route
from .utilization import UtilizationMonitor
from .vendor import vendor_of

_LOGGER = logging.getLogger(__name__)

type FritzNetworkConfigEntry = ConfigEntry[FritzNetworkCoordinator]

# seconds the time the connection was set up may differ between polls before it counts as new
INTERNET_SINCE_TOLERANCE = 10
# What a write to the box can raise: the fritzconnection errors, and the network errors of requests,
# which fritzconnection passes on as they are (a box that is down, a timeout).
ACTION_ERRORS = (FritzConnectionException, OSError)
_FETCH_ERRORS = (FritzConnectionException, OSError, ET.ParseError, ValueError, KeyError)

# the byte counters of the box are 32 bit on some models and wrap around
_COUNTER_WRAP = 2**32
# a rate beyond this (kbit/s) is a counter that jumped, not traffic
_MAX_RATE_KBIT = 10_000_000


class FritzNetworkCoordinator(DataUpdateCoordinator[NetworkData]):
    """Polls the host list and the mesh topology of the box."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        client: FritzNetworkClient,
        serial: str,
        can_write: bool,
        box_device_id: str,
        history: DeviceHistory | None = None,
    ) -> None:
        self._base_interval = entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
        super().__init__(
            hass,
            _LOGGER,
            config_entry=entry,
            name=DOMAIN,
            update_interval=timedelta(seconds=self._base_interval),
        )
        self.client = client
        self.serial = serial
        self.can_write = can_write
        self.box_device_id = box_device_id
        self.history = history
        # what the user noted about the address space; set up with the entry
        self.addresses: AddressNotes | None = None
        self.latency: LatencyMonitor | None = None
        self.utilization_history: UtilizationMonitor | None = None
        # Unfiltered host list: the options flow offers it for selection.
        self.all_hosts: dict[str, Host] = {}
        # None until the first poll: what the box lists then is not new.
        self._known_macs: set[str] | None = None
        # devices deleted in the box: mac -> when, so that a poll that ran then cannot bring
        # them back; and the ones the entities are being told about right now
        self._deleted_at: dict[str, float] = {}
        self.deleted_macs: set[str] = set()
        # the access point each device is confirmed at, and one it was seen at since
        self._access_points: dict[str, str] = {}
        self._pending_roam: dict[str, tuple[str, int]] = {}
        # the repeaters the user chose to control, by the MAC of their mesh node; see repeater.py
        self.repeaters: dict[str, Any] = {}
        self.last_active: dict[str, datetime] = {}
        self._failures = 0
        self.last_success: datetime | None = None
        # (mac, Host field) -> (value, monotonic deadline): see WAN_OVERRIDE_SECONDS
        self._overrides: dict[tuple[str, str], tuple[Any, float]] = {}
        # id -> name of the access profiles of the box, read now and then
        self.filter_profiles: dict[str, str] = {}
        self._polls = 0
        self._mesh_failures = 0  # reads of the mesh that failed in a row
        # the nodes of the mesh read last, kept over restarts for a setup whose read fails
        self._node_store: Store[list[dict[str, Any]]] = Store(
            hass, 1, f"{DOMAIN}.mesh.{entry.entry_id}"
        )
        self._stored_nodes: list[dict[str, Any]] = []
        # when the box started, as far as known; moved only if it differs by more than a minute
        # (the uptime is read now and then, and each read is a little different)
        self.box_boot: datetime | None = None
        # when the internet connection was set up, and the reading it was worked out from
        self.internet_since: datetime | None = None
        self._since_info: InternetInfo | None = None
        self._uptime_stale = False
        # the CPU temperature: whether the box has the sensor (None = not asked yet), the last
        # value, and how many entities want it; it is read only while one does
        # whether the box passes status information over UPnP (the internet values come from it)
        self.upnp_enabled: bool | None = None
        self.cpu_supported: bool | None = None
        self.cpu_temperature: int | None = None
        self._cpu_demand = 0
        self._cpu_stale = False
        # CPU load and RAM from one page: whether the box has them (None = not asked yet), the
        # last values and how many entities want them
        self.util_supported: bool | None = None
        self.utilization: dict[str, int] = {}
        self._util_demand = 0
        self._util_stale = False
        self.note_uptime(getattr(client, "uptime", None))
        # The first poll reads only what the devices and the internet card need, so the setup is
        # not held up by the web interface of the box; a second poll right after it reads the rest.
        self._lean = True
        # polls in a row that gave no WireGuard list although there had been one
        self._vpn_empty = 0
        # the static routes: failed reads in a row, reads in a row that missed a route that was
        # seen before, and the networks whose route is gone (their entities are removed)
        self._routes_failed = 0
        self._routes_missing: dict[str, int] = {}
        self._routes_force = False
        self._routes_generation = 0  # counts the routes written from the event loop
        self.routes_gone: set[str] = set()
        # the internet connection: the slow part of the last read, the byte counters of the poll
        # before, the throughput since then, the last hour of it and what happened to the line
        self._internet_slow: dict[str, Any] = {}
        self._internet_counters: tuple[float, int, int] | None = None
        self.internet_rate: tuple[float, float] | None = None
        # (value, monotonic deadline) of a guest Wi-Fi switch the box has not shown yet
        self._guest_override: tuple[bool, float] | None = None
        # when the guest password was last set from here, for what shows it (the QR code)
        self.guest_password_changed: datetime | None = None
        # the other Wi-Fi networks, read every tenth poll; a switch just made shows at once
        self._wifi: dict[str, WifiNetwork] | None = None
        self._wifi_overrides: dict[str, tuple[bool, float]] = {}
        self._wifi_force = False
        # the port forwardings: read once to see what there is, then only while a switch is on
        self._port_rules: dict[str, PortRule] | None = None
        self._port_overrides: dict[str, tuple[bool, float]] = {}
        self._port_demand = 0
        self._port_stale = False
        # the firmware offer of the box, asked for now and then
        self._firmware: FirmwareInfo | None = None
        # the DHCP range of the box, asked for now and then
        self._dhcp_pool: tuple[int, int] | None = None
        # whether the box always gives a device the same address: mac -> (when read, fixed or None)
        self.ip_reservations: dict[str, tuple[float, bool | None]] = {}
        # the home network as the box described it last: mask, gateway, DHCP range, reserved
        self.network: dict[str, Any] | None = None
        # the repeaters the box did not list, and since when
        self.repeaters_lost_since: dict[str, datetime] = {}
        # since when the noise margin of the DSL line has been below the limit
        self.internet_low_margin_since: datetime | None = None
        self.internet_samples: deque[tuple[float, float, float]] = deque(maxlen=INTERNET_HISTORY)
        self.internet_events: deque[dict[str, Any]] = deque(
            history.connection_events()[:INTERNET_EVENTS] if history else (), maxlen=INTERNET_EVENTS
        )
        # How long the last and the slowest poll took, shown in the diagnostics.
        self.last_fetch_seconds: float | None = None
        self.slowest_fetch_seconds: float = 0.0
        # Options at setup: removing a device only adds to the hidden list and
        # needs no reload (see __init__._async_update_listener).
        self.options_snapshot = dict(entry.options)
        # the logins of repeaters kept in the data, as set at the setup
        self.logins_snapshot: dict[str, dict[str, str]] = {}

    @property
    def _options(self):
        return self.config_entry.options

    def _fetch_internet(self) -> tuple[dict[str, Any], dict[str, Any]] | None:
        """The internet connection; it must never fail the poll of the devices."""
        previous = self.data.internet if self.data else None
        try:
            details = not self._internet_slow or self._polls % INTERNET_DETAIL_POLLS == 0
            fast, slow = self.client.get_internet(details)
            uptime = int(fast.get("GetStatusInfo", {}).get("NewUptime", 0))
            # a new connection may have a new address: read it now, not at the next round
            status = fast.get("GetStatusInfo", {}).get("NewConnectionStatus")
            if (
                not details
                and previous
                and (
                    (previous.uptime is not None and uptime < previous.uptime)
                    # a line that dropped: its state is read now, not at the tenth poll
                    or (previous.connected and status is not None and status != "Connected")
                )
            ):
                slow = self.client.get_internet(True)[1]
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Internet connection unavailable: %s", err)
            return None
        return fast, slow

    def _fetch_firmware(self) -> None:
        """The firmware offer, now and then; what was known stays if the box does not answer."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            offer = parse_firmware(self.client.get_firmware())
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Firmware offer unavailable: %s", err)
            return
        if offer is not None:
            self._firmware = offer

    def note_uptime(self, seconds: int | None) -> None:
        """When the box started, from how long it has run; kept while it moves by a minute."""
        if seconds is None:
            return
        boot = (dt_util.utcnow() - timedelta(seconds=seconds)).replace(second=0, microsecond=0)
        if self.box_boot is None or abs((boot - self.box_boot).total_seconds()) > 60:
            self.box_boot = boot

    def internet_connected_since(self, info: InternetInfo) -> datetime | None:
        """When the internet connection was set up, from its uptime; None while it is down.

        Kept still while the connection stays: each poll reads the uptime a little differently,
        and a state that moves with every poll is no state. It moves when the value differs by
        more than ten seconds, that is when the connection was set up anew.
        """
        if self._since_info is info:
            return self.internet_since
        self._since_info = info
        if info.connected is not True or info.uptime is None:
            self.internet_since = None
            return None
        since = (dt_util.utcnow() - timedelta(seconds=info.uptime)).replace(microsecond=0)
        if (
            self.internet_since is None
            or abs((since - self.internet_since).total_seconds()) > INTERNET_SINCE_TOLERANCE
        ):
            self.internet_since = since
        return self.internet_since

    def _fetch_uptime(self) -> None:
        """How long the box has run, now and then and after it was unreachable or restarted.

        The setup read it already, so the first poll does not. The answer of the box is large
        (its event log), hence not at every poll.
        """
        if not self._uptime_stale and (self._polls == 0 or self._polls % FIRMWARE_REFRESH_POLLS):
            return
        try:
            self.note_uptime(self.client.read_uptime())
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Uptime unavailable: %s", err)
            return
        self._uptime_stale = False

    @callback
    def async_want_cpu_temperature(self) -> Callable[[], None]:
        """An entity wants the temperature: it is read from the next poll on, until it is gone."""
        self._cpu_demand += 1
        self._cpu_stale = True

        @callback
        def _release() -> None:
            self._cpu_demand -= 1

        return _release

    @callback
    def async_want_utilization(self) -> Callable[[], None]:
        """An entity wants CPU load or RAM: read from the next poll on, until it is gone."""
        self._util_demand += 1
        self._util_stale = True

        @callback
        def _release() -> None:
            self._util_demand -= 1

        return _release

    def _fetch_utilization(self) -> None:
        """CPU load and RAM, if the box tells them and an entity wants them (as the temperature)."""
        if self.util_supported is False:
            return
        probing = self.util_supported is None
        if not probing and not (
            self._util_demand and (self._util_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            found = self.client.get_utilization()
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            _LOGGER.debug("CPU load and RAM unavailable: %s", err)
            return
        self._util_stale = False
        if not found:
            if probing:
                self.util_supported = False
            return
        self.util_supported = True
        self.utilization = found

    def _fetch_cpu_temperature(self) -> None:
        """The CPU temperature, if the box has the sensor and an entity wants it.

        Asked once to see whether the sensor is there, then at every ``INTERNET_DETAIL_POLLS``-th
        poll while an entity is on (a web request each). A box that says it has none is not asked
        again until the next setup; a read that fails is tried again.
        """
        if self.cpu_supported is False:
            return
        probing = self.cpu_supported is None
        if not probing and not (
            self._cpu_demand and (self._cpu_stale or self._polls % INTERNET_DETAIL_POLLS == 0)
        ):
            return
        try:
            value = self.client.get_cpu_temperature()
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            _LOGGER.debug("CPU temperature unavailable: %s", err)
            return
        self._cpu_stale = False
        if value is None:
            if probing:
                self.cpu_supported = False
            return
        self.cpu_supported = True
        self.cpu_temperature = value

    def _fetch_upnp(self) -> None:
        """Whether UPnP status information is on, now and then; the last answer stays otherwise."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            enabled = self.client.get_upnp_enabled()
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("UPnP status unavailable: %s", err)
            return
        if enabled is not None:
            self.upnp_enabled = enabled

    def _fetch_dhcp_pool(self) -> None:
        """The DHCP range, now and then; what was known stays if the box does not answer."""
        if self._polls % FIRMWARE_REFRESH_POLLS:
            return
        try:
            network = self.client.get_network()
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("DHCP range unavailable: %s", err)
            return
        if network is not None:
            self._dhcp_pool = dhcp_pool_of(network)
            self.network = network

    def _fetch_reservations(self, hosts: list[Host]) -> None:
        """Read the fixed-address state of the devices never read or read longer ago than an hour.

        The box tells it only in its web interface. One request answers for all devices; those it
        leaves open take a request each, so a poll reads no more than ``RESERVATION_PER_POLL`` of
        them, the ones never read and online first. A device the box does not answer for is asked
        again after the same time as the others.
        """
        now = time.monotonic()
        due = sorted(
            (
                h
                for h in hosts
                if (read := self.ip_reservations.get(h.mac)) is None
                or now - read[0] > RESERVATION_REFRESH_SECONDS
            ),
            key=lambda h: (h.mac in self.ip_reservations, not h.active),
        )
        if not due:
            return
        macs = [h.mac for h in due]
        try:
            found = self.client.get_ip_reservations(macs, max_age=0, limit=RESERVATION_PER_POLL)
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            _LOGGER.debug("Fixed addresses unavailable: %s", err)
            found = dict.fromkeys(macs[:RESERVATION_PER_POLL])
        for mac, reservation in found.items():
            self.ip_reservations[mac] = (
                now,
                reservation["fixed"] if isinstance(reservation, dict) else None,
            )

    def _fetch_routes(self) -> list[dict[str, Any]] | None:
        """The static routes, read every ``ROUTES_POLLS`` polls; the last stay if a read fails.

        Only read where there are entities for them, that is with the right to change settings.
        After ``ROUTES_FAILED_READS`` failed reads in a row the routes count as unknown, so their
        entities turn unavailable instead of showing a state nobody has checked for a long time.
        """
        if not self.can_write:
            return None
        previous = self.data.routes if self.data else None
        if previous is not None and not self._routes_force and self._polls % ROUTES_POLLS:
            return previous
        self._routes_force = False
        try:
            found = self.client.get_routes()
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            _LOGGER.debug("Static routes unavailable: %s", err)
            self._routes_failed += 1
            return previous if self._routes_failed < ROUTES_FAILED_READS else None
        self._routes_failed = 0
        return found

    def _note_routes(self, found: list[dict[str, Any]]) -> None:
        """Count the reads that miss a route seen before; two in a row make it gone."""
        networks = {route["network"] for route in found}
        for network in networks:
            self._routes_missing[network] = 0
        for network in list(self._routes_missing):
            if network in networks:
                continue
            self._routes_missing[network] += 1
            if self._routes_missing[network] >= ROUTES_GONE_READS:
                del self._routes_missing[network]
                self.routes_gone.add(network)

    def _fetch_vpn(self) -> list[VpnConnection] | None:
        """The WireGuard connections; what was known stays if the box does not answer.

        A list that is empty or missing although there were connections is not believed at once:
        the box answers like that while it starts up or when the session was dropped. It is taken
        after ``VPN_EMPTY_POLLS`` polls in a row.
        """
        previous = self.data.vpn if self.data else None
        try:
            found = parse_vpn(self.client.get_vpn())
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError, TypeError) as err:
            _LOGGER.debug("WireGuard connections unavailable: %s", err)
            return previous
        if previous and not found:
            self._vpn_empty += 1
            if self._vpn_empty < VPN_EMPTY_POLLS:
                _LOGGER.debug(
                    "No WireGuard list from the box (%d), keeping the last", self._vpn_empty
                )
                return previous
        else:
            self._vpn_empty = 0
        return found

    def _fetch_wifi(self) -> None:
        """The Wi-Fi networks by band, now and then; the last stay if the box does not answer.

        Only where there are switches for them, that is with the right to change settings.
        """
        if not self.can_write:
            return
        # a switch just made is read at every poll until the box shows it, then every tenth poll
        due = self._wifi_force or bool(self._wifi_overrides)
        if self._wifi is not None and not due and self._polls % INTERNET_DETAIL_POLLS:
            return
        self._wifi_force = False
        try:
            found = self.client.get_wifi_networks()
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Wi-Fi networks unavailable: %s", err)
            return
        self._wifi = found or self._wifi

    @callback
    def async_want_port_rules(self) -> Callable[[], None]:
        """A switch for a forwarding is on: the forwardings are read from the next poll on."""
        self._port_demand += 1
        self._port_stale = True

        @callback
        def _release() -> None:
            self._port_demand -= 1

        return _release

    def _fetch_port_rules(self) -> None:
        """The port forwardings: once to see what there is, then while a switch is on.

        The read costs a request for each forwarding, so it is not made for switches that are
        off (they are off by default). A switch just made is read at every poll until the box
        shows it. Only with the right to change settings, which switching needs.
        """
        if not self.can_write:
            return
        first = self._port_rules is None
        due = (
            self._port_stale
            or bool(self._port_overrides)
            or (self._port_demand and self._polls % INTERNET_DETAIL_POLLS == 0)
        )
        if not first and not due:
            return
        try:
            found = self.client.get_port_rules()
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Port forwardings unavailable: %s", err)
            return
        self._port_stale = False
        self._port_rules = found

    def _apply_port_overrides(self) -> dict[str, PortRule] | None:
        """The forwardings, with a switch just made shown until the box shows it too."""
        if self._port_rules is None:
            return None
        shown = dict(self._port_rules)
        for key, (value, deadline) in list(self._port_overrides.items()):
            rule = shown.get(key)
            if rule is None or rule.enabled == value or time.monotonic() > deadline:
                del self._port_overrides[key]
            else:
                shown[key] = replace(rule, enabled=value)
        return shown

    def _apply_wifi_overrides(self) -> dict[str, WifiNetwork] | None:
        """The networks, with a switch just made shown until the box shows it too."""
        if self._wifi is None:
            return None
        shown = dict(self._wifi)
        for key, (value, deadline) in list(self._wifi_overrides.items()):
            network = shown.get(key)
            if network is None or network.enabled == value or time.monotonic() > deadline:
                del self._wifi_overrides[key]
            else:
                shown[key] = replace(network, enabled=value)
        return shown

    def _fetch_guest_wifi(self) -> bool | None:
        try:
            return self.client.get_guest_wifi()
        except (*_FETCH_ERRORS, TypeError) as err:
            _LOGGER.debug("Guest Wi-Fi unavailable: %s", err)
            return None

    async def async_load_nodes(self) -> None:
        """Read the nodes of the mesh as they were last; before the first refresh."""
        self._stored_nodes = await self._node_store.async_load() or []

    async def _async_store_nodes(self, mesh: MeshTopology | None) -> None:
        """Keep who the box and the repeaters are; written only when that changed."""
        if mesh is None or not mesh.nodes:
            return
        nodes = [
            {
                "uid": node.uid,
                "mac": node.mac,
                "name": node.name,
                "model": node.model,
                "firmware": node.firmware,
                "role": node.role,
                "macs": sorted(node.macs),
            }
            for node in mesh.nodes.values()
        ]
        if nodes != self._stored_nodes:
            self._stored_nodes = nodes
            await self._node_store.async_save(nodes)

    def _mesh_after_failure(self, err: Exception) -> MeshTopology | None:
        """The mesh to go on with after a read that failed (a box without a mesh answers None).

        Without it the box and the repeaters would pass for ordinary devices, with switches that
        block them. So the mesh read last stays for some polls, then only its nodes. At the setup
        the nodes kept from before the restart stand in; with none, the box is asked once more.
        """
        if self.data is None:
            if self._stored_nodes:
                nodes = (
                    MeshNode(**{**node, "macs": frozenset(node["macs"])})
                    for node in self._stored_nodes
                )
                return MeshTopology(nodes={node.uid: node for node in nodes})
            try:
                return self.client.get_mesh()
            except _FETCH_ERRORS:
                return None
        known = self.data.mesh
        if known is None:
            return None
        self._mesh_failures += 1
        if self._mesh_failures <= MESH_KEEP_POLLS:
            return known
        return MeshTopology(
            nodes={uid: replace(node, radios={}) for uid, node in known.nodes.items()}
        )

    def _fetch(
        self,
    ) -> tuple[
        list[Host],
        MeshTopology | None,
        tuple[dict, dict] | None,
        bool | None,
        list[VpnConnection] | None,
        list[dict[str, Any]] | None,
    ]:
        lean = self._lean
        hosts = self.client.get_hosts()
        try:
            mesh = self.client.get_mesh()
        except FritzAuthorizationError:
            raise
        except _FETCH_ERRORS as err:
            _LOGGER.debug("Mesh topology unavailable: %s", err)
            mesh = self._mesh_after_failure(err)
        else:
            self._mesh_failures = 0
        if self.can_write and self._polls % FILTER_PROFILE_REFRESH_POLLS == 0:
            try:
                self.filter_profiles = self.client.get_filter_profiles()
            except FritzAuthorizationError:
                raise
            except _FETCH_ERRORS as err:
                _LOGGER.debug("Access profiles unavailable: %s", err)
        internet = self._fetch_internet()
        guest = self._fetch_guest_wifi()
        if lean:
            # the VPN, the routes, the firmware, the DHCP range and the fixed addresses wait for the
            # poll that follows; it counts as the first, so everything that is due then is read
            vpn, routes = self.data.vpn if self.data else None, None
            self._lean = False
        else:
            vpn = self._fetch_vpn()
            routes = self._fetch_routes()
            self._fetch_firmware()
            self._fetch_dhcp_pool()
            self._fetch_upnp()
            self._fetch_uptime()
            self._fetch_wifi()
            self._fetch_port_rules()
            self._fetch_cpu_temperature()
            self._fetch_utilization()
            self._fetch_reservations([h for h in hosts if h.ip and not h.guest])
            self._polls += 1
        return hosts, mesh, internet, guest, vpn, routes

    async def _async_update_data(self) -> NetworkData:
        started = time.monotonic()
        routes_generation = self._routes_generation
        try:
            hosts, mesh, wan, guest, vpn, routes = await self.hass.async_add_executor_job(
                self._fetch
            )
        except (FritzAuthorizationError, FritzSecurityError) as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except _FETCH_ERRORS as err:
            self._register_failure()
            raise UpdateFailed(f"Error talking to the FRITZ!Box: {err}") from err

        self.last_fetch_seconds = round(time.monotonic() - started, 2)
        self.slowest_fetch_seconds = max(self.slowest_fetch_seconds, self.last_fetch_seconds)
        _LOGGER.debug("Poll took %.2f s for %d hosts", self.last_fetch_seconds, len(hosts))
        self._reset_failures()
        if routes is not None and (self.data is None or routes is not self.data.routes):
            # a read of this poll (the other answers are the routes known): counted here, in the
            # event loop, where the changes from the panel are counted too
            if routes_generation == self._routes_generation:
                self._note_routes(routes)
        if routes_generation != self._routes_generation and self.data is not None:
            # routes were written while this poll ran: what it read may be older
            routes = self.data.routes
        self.last_success = dt_util.utcnow()
        hosts = [h for h in hosts if self._deleted_at.get(h.mac, float("-inf")) < started]
        self.all_hosts = {h.mac: h for h in hosts}
        selected = self._apply_filters(hosts, mesh)
        self._fire_new_devices(selected)
        self._fire_roaming(selected, mesh)
        self._apply_overrides(selected)

        now = dt_util.utcnow()
        for host in selected.values():
            if host.active:
                self.last_active[host.mac] = now

        self._record_history(selected, mesh)
        self._record_vpn(vpn)
        self._remove_filtered_devices(selected)
        self._sync_names(selected)
        self._sync_box_version(mesh)
        await self._async_store_nodes(mesh)
        return NetworkData(
            hosts=selected,
            mesh=mesh,
            internet=self._update_internet(wan),
            guest_wifi=self._apply_guest_override(guest),
            wifi=self._apply_wifi_overrides(),
            port_rules=self._apply_port_overrides(),
            firmware=self._firmware,
            vpn=vpn,
            routes=routes,
            dhcp_pool=self._dhcp_pool,
        )

    @property
    def installed_firmware(self) -> str | None:
        """The firmware the box runs now; the device description is read only at the connect."""
        if self.data and self.data.mesh and (version := self.data.mesh.master_version):
            return version
        return self.client.system_version

    def _sync_box_version(self, mesh: MeshTopology | None) -> None:
        """Keep the firmware version of the box device current after an update of the box."""
        version = (mesh.master_version if mesh else None) or None
        if not version:
            return
        devices = dr.async_get(self.hass)
        device = devices.async_get_device_by_identifier(
            (DOMAIN, self.serial), self.config_entry.entry_id
        )
        if device and device.sw_version != version:
            devices.async_update_device(device.id, sw_version=version)

    def _record_history(self, selected: dict[str, Host], mesh: MeshTopology | None) -> None:
        """Note online, signal and rate of every device for the sparklines."""
        if self.history is None:
            return
        now = dt_util.utcnow().timestamp()
        for host in selected.values():
            link = mesh.links.get(host.mac) if mesh else None
            rate = link.rate_download if link and link.rate_download else host.speed
            self.history.record(
                now,
                host.mac,
                self.is_connected(host),
                link.signal_dbm if link else None,
                rate or None,
            )
        if mesh:
            day = dt_util.as_local(dt_util.utcnow()).date().isoformat()
            for mac in selected:
                if counted := mesh.traffic.get(mac):
                    self.history.record_traffic(day, mac, *counted)
        self.history.prune(now)

    def _record_vpn(self, vpn: list[VpnConnection] | None) -> None:
        """Note which WireGuard tunnels stand, for the statistics of the VPN page."""
        if self.history is None or vpn is None:
            return
        now = dt_util.utcnow().timestamp()
        for connection in vpn:
            self.history.note_vpn(
                now, connection.key, connection.connected, connection.since, connection.active
            )

    def _apply_guest_override(self, polled: bool | None) -> bool | None:
        """Show a guest Wi-Fi switch just made until the box shows it too."""
        if self._guest_override is None:
            return polled
        value, deadline = self._guest_override
        if polled is None or polled == value or time.monotonic() > deadline:
            self._guest_override = None
            return polled
        return value

    def _update_internet(self, wan: tuple[dict, dict] | None) -> InternetInfo | None:
        """The internet connection, its throughput since the poll before and what changed."""
        previous = self.data.internet if self.data else None
        if wan is None:
            return previous
        fast, slow = wan
        if slow:
            self._internet_slow = slow
        info = parse_internet(fast, self._internet_slow)
        if info is None:
            return previous
        reconnected = bool(
            previous
            and previous.uptime is not None
            and info.uptime is not None
            and info.uptime < previous.uptime
        )
        self._note_internet_changes(previous, info, reconnected)
        self._note_addresses(info)
        self._track_line_margin(info)
        self._measure_throughput(info, reconnected)
        return info

    def _note_internet_changes(
        self, previous: InternetInfo | None, info: InternetInfo, reconnected: bool
    ) -> None:
        """Keep what happened to the connection for the panel and announce it."""
        if previous is None:
            return
        if previous.connected and info.connected is False:
            self._internet_event("disconnected", EVENT_INTERNET_DISCONNECTED)
        elif reconnected or (previous.connected is False and info.connected):
            self._internet_event("reconnected", EVENT_INTERNET_RECONNECTED)
        if (
            previous.external_ipv4
            and info.external_ipv4
            and previous.external_ipv4 != info.external_ipv4
        ):
            self._internet_event(
                "ip_changed",
                EVENT_INTERNET_IP_CHANGED,
                info.external_ipv4,
                {"old_ip": previous.external_ipv4, "new_ip": info.external_ipv4},
            )

    def _note_addresses(self, info: InternetInfo) -> None:
        """Keep which external addresses were in use and since when."""
        if self.history is None:
            return
        now = dt_util.utcnow().isoformat()
        self.history.note_address(now, "ipv4", info.external_ipv4)
        self.history.note_address(now, "ipv6", info.external_ipv6)
        self.history.note_address(now, "prefix", info.ipv6_prefix)

    def _track_line_margin(self, info: InternetInfo) -> None:
        margins = (
            [m for m in (info.dsl.noise_margin_down, info.dsl.noise_margin_up) if m is not None]
            if info.dsl
            else []
        )
        limit = self.config_entry.options.get(CONF_NOISE_WARN_DB, DEFAULT_NOISE_WARN_DB)
        if limit and margins and min(margins) < limit:
            self.internet_low_margin_since = self.internet_low_margin_since or dt_util.utcnow()
        else:
            self.internet_low_margin_since = None

    def _internet_event(
        self,
        kind: str,
        event_type: str,
        detail: str | None = None,
        data: dict[str, Any] | None = None,
    ) -> None:
        event = {"time": dt_util.utcnow().isoformat(), "kind": kind, "detail": detail}
        self.internet_events.appendleft(event)
        if self.history is not None:
            self.history.record_connection_event(event["time"], kind, detail)
        self.hass.bus.async_fire(event_type, data or {})

    def _measure_throughput(self, info: InternetInfo, reconnected: bool) -> None:
        """The rate between this and the last poll, from the byte counters of the box."""
        now = time.monotonic()
        previous, self._internet_counters = (
            self._internet_counters,
            (
                (now, info.bytes_sent, info.bytes_received)
                if info.bytes_sent is not None and info.bytes_received is not None
                else None
            ),
        )
        self.internet_rate = None
        if previous is None or self._internet_counters is None or reconnected:
            return
        seconds = now - previous[0]
        if seconds < 1:
            return
        rates = []
        for old, new in zip(previous[1:], self._internet_counters[1:], strict=True):
            delta = new - old
            if delta < 0 and old < _COUNTER_WRAP:
                delta += _COUNTER_WRAP
            rate = delta * 8 / 1000 / seconds
            if not 0 <= rate <= _MAX_RATE_KBIT:
                return
            rates.append(rate)
        # sent goes to the internet (upload), received comes from it (download)
        up, down = rates
        self.internet_rate = (down, up)
        self.internet_samples.append((dt_util.utcnow().timestamp(), down, up))

    def _apply_overrides(self, hosts: dict[str, Host]) -> None:
        """Show what was just asked for until the box shows it too."""
        now = time.monotonic()
        for (mac, attr), (value, deadline) in list(self._overrides.items()):
            host = hosts.get(mac)
            if host is None or getattr(host, attr) == value or now > deadline:
                del self._overrides[(mac, attr)]
            else:
                hosts[mac] = replace(host, **{attr: value})

    @property
    def failed_polls(self) -> int:
        """How many polls in a row failed."""
        return self._failures

    def _register_failure(self) -> None:
        self._failures += 1
        # the box may have restarted while it did not answer
        self._uptime_stale = True
        if self._failures >= BACKOFF_AFTER_FAILURES:
            factor = 2 ** (self._failures - BACKOFF_AFTER_FAILURES + 1)
            seconds = min(self._base_interval * factor, MAX_BACKOFF_SECONDS)
            self.update_interval = timedelta(seconds=seconds)

    def _reset_failures(self) -> None:
        if self._failures:
            self._failures = 0
            self.update_interval = timedelta(seconds=self._base_interval)

    def _apply_filters(self, hosts: list[Host], mesh: MeshTopology | None) -> dict[str, Host]:
        return select_hosts(hosts, mesh, self._options)

    def wants_wake_on_lan(self, host: Host) -> bool:
        """Whether the device gets the Wake on LAN controls.

        Not the ones known to sit on Wi-Fi, where a magic packet mostly does not arrive, unless the
        option says so. An offline device has no interface type and always gets them.
        """
        return host.interface_type != "802.11" or self._options.get(
            CONF_WAKE_ON_LAN_WIFI, DEFAULT_WAKE_ON_LAN_WIFI
        )

    def lost_repeaters(self) -> list[tuple[str, str]]:
        """The repeaters with a device here that the box does not list in its mesh now.

        (MAC, name) of each. Empty while there is no topology: then nothing is known.
        """
        mesh = self.data.mesh if self.data else None
        if mesh is None:
            return []
        lost = []
        for device in dr.async_entries_for_config_entry(
            dr.async_get(self.hass), self.config_entry.entry_id
        ):
            macs = {mac for domain, mac in device.identifiers if domain == DOMAIN}
            macs.discard(self.serial)
            macs.discard(vpn_identifier(self.serial))
            if not macs:
                continue
            mac = next(iter(macs))
            if mesh.node_by_mac(mac) is None:
                lost.append((mac, device.name_by_user or device.name or mac))
        return sorted(lost, key=lambda item: item[1].lower())

    def vendor(self, mac: str) -> str | None:
        """The vendor of a MAC address, if the option to show it is on."""
        if not self._options.get(CONF_SHOW_VENDOR, DEFAULT_SHOW_VENDOR):
            return None
        return vendor_of(mac)

    @staticmethod
    def panel_vendor(mac: str) -> str | None:
        """The vendor of a MAC address for the panel, which shows it whatever the option says."""
        return vendor_of(mac)

    def link_name(self, link: ClientLink) -> str | None:
        """The name of the box or repeater a link leads to, as the panel names it."""
        mesh = self.data.mesh if self.data else None
        node = mesh.nodes.get(link.ap_uid) if mesh else None
        return self.node_name(node) if node else link.ap_name or link.ap_mac

    def host_link_of(self, node: MeshNode) -> str | None:
        """How the host list names the link of a repeater, "lan" or "wlan"; for where the
        mesh names none."""
        return next(
            (
                HOST_LINKS[host.interface_type]
                for host in self.all_hosts.values()
                if {host.mac, *host.mac_list} & node.macs and host.interface_type in HOST_LINKS
            ),
            None,
        )

    def node_name(self, node: MeshNode) -> str:
        """The name of a mesh node: the one its host entry has, else the mesh name."""
        for host in self.all_hosts.values():
            if {host.mac, *host.mac_list} & node.macs:
                return host.name
        return node.name

    def wants_device(self, host: Host) -> bool:
        """Whether a device should be created for this host now.

        With "skip offline" a host that is offline and has no device yet waits
        until it comes online; existing devices are never touched.
        """
        if host.active or not self._options.get(CONF_SKIP_OFFLINE, DEFAULT_SKIP_OFFLINE):
            return True
        registry = dr.async_get(self.hass)
        return (
            registry.async_get_device_by_connection(
                (CONNECTION_NETWORK_MAC, host.mac), self.config_entry.entry_id
            )
            is not None
        )

    def _remove_filtered_devices(self, selected: dict[str, Host]) -> None:
        """Drop the devices of hosts a filter now excludes.

        Only hosts the box still lists count: a host that is merely gone from the
        list is not touched here.
        """
        registry = dr.async_get(self.hass)
        for device in dr.async_entries_for_config_entry(registry, self.config_entry.entry_id):
            # a repeater is part of the network whatever the filters say, also while the box does
            # not list it: its mesh entities tell that it is gone
            if any(domain == DOMAIN for domain, _ in device.identifiers):
                continue
            mac = next(
                (m for kind, m in device.connections if kind == CONNECTION_NETWORK_MAC), None
            )
            if mac in self.all_hosts and mac not in selected:
                # a device of another integration with the same MAC stays
                registry.async_update_device(
                    device.id, remove_config_entry_id=self.config_entry.entry_id
                )

    def _fire_new_devices(self, selected: dict[str, Host]) -> None:
        """Announce hosts the box lists for the first time since the integration runs.

        Hosts a filter excludes are not announced, and not again if they get
        selected later; devices that joined while Home Assistant was down are not
        announced either.
        """
        known, self._known_macs = self._known_macs, set(self.all_hosts)
        if known is None:
            return
        for mac in self._known_macs - known:
            if (host := selected.get(mac)) is not None:
                self.hass.bus.async_fire(
                    EVENT_NEW_DEVICE,
                    {"mac": mac, "name": host.name, "ip": host.ip, "vendor": self.vendor(mac)},
                )

    def _fire_roaming(self, selected: dict[str, Host], mesh: MeshTopology | None) -> None:
        """Announce a device that moved to another access point.

        The new access point has to show in several polls in a row, so a device
        that flaps between two does not fire on every poll. Seeing a device for the
        first time sets its access point and fires nothing.
        """
        if mesh is None:
            return
        names = {n.mac: self.node_name(n) for n in mesh.nodes.values()}
        for mac, host in selected.items():
            link = mesh.links.get(mac)
            if link is None or link.ap_mac is None:
                continue
            confirmed = self._access_points.get(mac)
            if confirmed is None or link.ap_mac == confirmed:
                self._access_points[mac] = link.ap_mac
                self._pending_roam.pop(mac, None)
                continue
            seen_at, count = self._pending_roam.get(mac, (None, 0))
            count = count + 1 if seen_at == link.ap_mac else 1
            if count < ROAM_CONFIRM_POLLS:
                self._pending_roam[mac] = (link.ap_mac, count)
                continue
            self._access_points[mac] = link.ap_mac
            self._pending_roam.pop(mac, None)
            self.hass.bus.async_fire(
                EVENT_DEVICE_ROAMED,
                {
                    "mac": mac,
                    "name": host.name,
                    "old_ap_mac": confirmed,
                    "old_ap": names.get(confirmed, confirmed),
                    "new_ap_mac": link.ap_mac,
                    "new_ap": names.get(link.ap_mac, link.ap_name or link.ap_mac),
                    "link_type": link.link_type.lower(),
                    "band": link.band,
                    "signal_dbm": link.signal_dbm,
                },
            )

    def _sync_names(self, hosts: dict[str, Host]) -> None:
        """Carry names changed in the box over to the device registry.

        Only `name` is written: a name set by the user (`name_by_user`) keeps
        winning in the UI.
        """
        if not self._options.get(CONF_ADOPT_NAMES, DEFAULT_ADOPT_NAMES):
            return
        registry = dr.async_get(self.hass)
        for host in hosts.values():
            device = registry.async_get_device_by_connection(
                (CONNECTION_NETWORK_MAC, host.mac), self.config_entry.entry_id
            )
            if device is None or device.name == host.name:
                continue
            old_name = device.name
            registry.async_update_device(device.id, name=host.name)
            self.hass.bus.async_fire(
                EVENT_DEVICE_RENAMED,
                {"mac": host.mac, "old_name": old_name, "new_name": host.name},
            )

    def is_connected(self, host: Host) -> bool:
        """Presence including the consider-home grace period."""
        if host.active:
            return True
        last = self.last_active.get(host.mac)
        if last is None:
            return False
        grace = self._options.get(CONF_CONSIDER_HOME, DEFAULT_CONSIDER_HOME)
        return (dt_util.utcnow() - last).total_seconds() < grace

    async def _async_set_by_ip(self, host: Host, attr: str, value: Any, action: Any) -> None:
        """Run an action the box takes by IPv4 address and show its result at once.

        If DHCP gave the address to another device since the last poll, the action
        would hit the wrong one. A small window between this check and the action
        remains.
        """
        if await self.hass.async_add_executor_job(self.client.get_host_ip, host.mac) != host.ip:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="ip_changed")
        await self.hass.async_add_executor_job(action, host.ip, value)
        await self._async_show_now(host.mac, attr, value)

    async def _async_show_now(self, mac: str, attr: str, value: Any) -> None:
        """Show a value just set until the box lists it too, and poll again."""
        self._overrides[(mac, attr)] = (value, time.monotonic() + WAN_OVERRIDE_SECONDS)
        hosts = dict(self.data.hosts)
        self._apply_overrides(hosts)
        self.async_set_updated_data(replace(self.data, hosts=hosts))
        await self.async_request_refresh()

    async def async_set_name(self, host: Host, name: str) -> None:
        """Rename a device in the box; the device in Home Assistant follows."""
        if host.name_writeable is False:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="name_not_writeable",
                translation_placeholders={"name": host.name},
            )
        await self.hass.async_add_executor_job(self.client.set_friendly_name, host.mac, name)
        await self._async_show_now(host.mac, "name", name)

    async def async_delete_from_box(self, host: Host) -> str:
        """Delete a device in the box and, only if that worked, in Home Assistant.

        The device is not put on the hidden list: if it connects again, it is a new one.
        Returns what ``delete_box_device`` says, "failed" when the box could not be asked.
        """
        try:
            result = await self.hass.async_add_executor_job(self.client.delete_box_device, host.mac)
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            _LOGGER.warning("Deleting %s in the box failed: %s", host.mac, err)
            return "failed"
        if result == "deleted":
            self._forget_host(host.mac)
            await self.async_request_refresh()
        return result

    async def async_set_reservation(self, mac: str, expected_ip: str, ip: str, fixed: bool) -> str:
        """Set or lift the fixed IPv4 address of a device in the box.

        Returns what ``set_box_reservation`` says, "failed" when the box could not be asked.
        """
        try:
            result = await self.hass.async_add_executor_job(
                self.client.set_box_reservation, mac, expected_ip, ip, fixed
            )
        except (*_FETCH_ERRORS, requests.RequestException, TypeError) as err:
            _LOGGER.warning("Setting the fixed IP of %s failed: %s", mac, err)
            return "failed"
        if result == "saved":
            self.ip_reservations[mac] = (time.monotonic(), fixed)
        elif result in ("failed", "refused", "unverified"):
            # the box may have taken some of it: forget what was read, the next poll asks first
            self.ip_reservations.pop(mac, None)
        else:
            return result
        await self.async_request_refresh()
        return result

    def _forget_host(self, mac: str) -> None:
        """Take a device the box no longer lists out of Home Assistant."""
        self._deleted_at[mac] = time.monotonic()
        self.all_hosts.pop(mac, None)
        self.last_active.pop(mac, None)
        if self._known_macs is not None:
            self._known_macs.discard(mac)
        registry = dr.async_get(self.hass)
        device = registry.async_get_device_by_connection(
            (CONNECTION_NETWORK_MAC, mac), self.config_entry.entry_id
        )
        if device is not None:
            registry.async_update_device(
                device.id, remove_config_entry_id=self.config_entry.entry_id
            )
        hosts = {m: h for m, h in self.data.hosts.items() if m != mac}
        self.deleted_macs.add(mac)
        try:
            self.async_set_updated_data(replace(self.data, hosts=hosts))
        finally:
            self.deleted_macs.discard(mac)

    async def async_set_internet_access(self, host: Host, allowed: bool) -> None:
        await self._async_set_by_ip(host, "wan_access", allowed, self.client.set_internet_access)

    async def async_set_priority(self, host: Host, enabled: bool) -> None:
        await self._async_set_by_ip(host, "priority", enabled, self.client.set_priority)

    async def async_set_filter_profile(self, host: Host, profile_id: str) -> None:
        await self._async_set_by_ip(
            host, "filter_profile", profile_id, self.client.set_filter_profile
        )

    async def async_set_wifi(self, key: str, enabled: bool) -> None:
        """Switch the Wi-Fi network of a band, show it at once and read the box at the next poll."""
        await self.hass.async_add_executor_job(self.client.set_wifi_enabled, key, enabled)
        self._wifi_overrides[key] = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self._wifi_force = True
        self.async_set_updated_data(replace(self.data, wifi=self._apply_wifi_overrides()))

    async def async_set_port_rule(self, key: str, enabled: bool) -> None:
        """Switch a port forwarding, show it at once and read the box at the next poll."""
        await self.hass.async_add_executor_job(self.client.set_port_rule_enabled, key, enabled)
        self._port_overrides[key] = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self._port_stale = True
        self.async_set_updated_data(replace(self.data, port_rules=self._apply_port_overrides()))

    async def async_set_guest_wifi_password(self, password: str | None, length: int) -> str:
        """Set the guest Wi-Fi password and return it; the password is never logged."""
        if self.data.guest_wifi is None:
            raise ServiceValidationError(translation_domain=DOMAIN, translation_key="no_guest_wifi")
        new = await self.hass.async_add_executor_job(
            self.client.set_guest_wifi_password, password, length
        )
        self.guest_password_changed = dt_util.utcnow()
        return new

    async def async_set_guest_wifi(self, enabled: bool) -> None:
        """Switch the guest Wi-Fi and show the new state until the box does."""
        await self.hass.async_add_executor_job(self.client.set_guest_wifi, enabled)
        self._guest_override = (enabled, time.monotonic() + WAN_OVERRIDE_SECONDS)
        self.async_set_updated_data(replace(self.data, guest_wifi=enabled))
        await self.async_request_refresh()

    def vpn_by_key(self, key: str) -> VpnConnection | None:
        """A WireGuard connection by what the entities know it by (see ``VpnConnection.key``)."""
        return next((c for c in self.data.vpn or () if c.key == key), None)

    async def async_set_vpn(self, key: str, enabled: bool) -> None:
        """Switch a WireGuard connection and show what the box then reports.

        The connection is found by its name, not by the identifier it had when the entity was
        made: the box numbers its connections by place, so deleting one moves the others up.
        The box takes the change without an answer that says so, so the connection is read
        back: if it is not in the state asked for, the action failed.
        """
        known = self.vpn_by_key(key)
        if known is None or not known.editable:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="vpn_unknown")
        try:
            await self.hass.async_add_executor_job(self.client.set_vpn, known.uid, enabled)
            await asyncio.sleep(VPN_VERIFY_SECONDS)
            found = parse_vpn(await self.hass.async_add_executor_job(self.client.get_vpn))
        except (*_FETCH_ERRORS, requests.RequestException, PermissionError) as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = next((c for c in found or () if c.key == key), None)
        if found is not None:
            self.async_set_updated_data(replace(self.data, vpn=found))
        if now is None or now.active != enabled:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="vpn_not_changed")

    async def async_set_route(self, network: str, enabled: bool) -> list[dict[str, Any]]:
        """Switch a static route by its network ("10.8.0.0/24"); returns the routes read back.

        The box takes the switch without an answer that says so, so the routes are read again: if
        the route is not in the state asked for, the action failed. Routes that share a network
        and differ only in their source switch together.
        """
        try:
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            matches = [route for route in routes if route["network"] == network]
            if not matches:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="route_unknown",
                    translation_placeholders={"network": network},
                )
            for route in matches:
                if route["enabled"] != enabled:
                    await self.hass.async_add_executor_job(
                        self.client.set_route_enabled, route, enabled
                    )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = [route for route in routes if route["network"] == network]
        if not now or any(route["enabled"] != enabled for route in now):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        self._store_routes(routes)
        return routes

    async def async_add_route(
        self, network: str, gateway: str, metric: int
    ) -> list[dict[str, Any]]:
        """Add a static route after the checks of ``validate_route``; returns the routes read back.

        The box makes a new route switched off (read on FRITZ!OS 8.25), so it is switched on
        afterwards. It answers without saying whether it took the route: if the route is not in the
        list, switched on, afterwards, the action failed.
        """
        try:
            info = await self.hass.async_add_executor_job(self.client.get_network)
            home = home_network(info)
            if home is None:
                raise HomeAssistantError(
                    translation_domain=DOMAIN, translation_key="route_home_unknown"
                )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            try:
                target, via = validate_route(network, gateway, metric, routes, home)
            except RouteRefused as err:
                raise ServiceValidationError(
                    translation_domain=DOMAIN, translation_key=f"route_{err.code}"
                ) from err
            interface = next((r["interface"] for r in routes if r["interface"]), ROUTE_INTERFACE)
            await self.hass.async_add_executor_job(
                self.client.add_route, target, via, metric, interface
            )
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            added = next((r for r in routes if r["network"] == str(target)), None)
            if added is not None and not added["enabled"]:
                await self.hass.async_add_executor_job(self.client.set_route_enabled, added, True)
                routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        now = next((r for r in routes if r["network"] == str(target)), None)
        if now is None or not now["enabled"]:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        self._store_routes(routes)
        return routes

    async def async_delete_route(self, network: str) -> list[dict[str, Any]]:
        """Delete a static route by its network; returns the routes read back."""
        try:
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
            matches = [route for route in routes if route["network"] == network]
            if not matches:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="route_unknown",
                    translation_placeholders={"network": network},
                )
            for route in matches:
                await self.hass.async_add_executor_job(self.client.delete_route, route)
            routes = await self.hass.async_add_executor_job(self.client.get_routes)
        except _FETCH_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        if any(route["network"] == network for route in routes):
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="route_not_changed")
        # deleted here on purpose: the entity goes at once, not after two more reads
        self._routes_missing.pop(network, None)
        self.routes_gone.add(network)
        self._store_routes(routes)
        return routes

    @callback
    def _store_routes(self, routes: list[dict[str, Any]]) -> None:
        """Show routes read back after a change to the entities, and count the read."""
        self._routes_failed = 0
        self._routes_force = True  # read the routes again with the next poll
        self._routes_generation += 1
        self._note_routes(routes)
        if self.data is not None:
            self.async_set_updated_data(replace(self.data, routes=routes))

    async def async_install_firmware(self) -> None:
        """Let the box install the firmware it offers; the polls fail while it restarts."""
        await self.hass.async_add_executor_job(self.client.install_firmware)

    async def async_reboot(self) -> None:
        """Restart the box; the polls fail for a few minutes and the backoff takes care of it."""
        await self.hass.async_add_executor_job(self.client.reboot)
        self._uptime_stale = True

    async def async_reconnect(self) -> None:
        """Hang up and dial in again, then read the connection once the box has had a moment."""
        await self.hass.async_add_executor_job(self.client.reconnect)
        await self.async_request_refresh()

    async def async_wake_on_lan(self, host: Host) -> None:
        await self.hass.async_add_executor_job(self.client.wake_on_lan, host.mac)
