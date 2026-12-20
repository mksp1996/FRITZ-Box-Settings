"""Sensors per client device."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
import ipaddress
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import (
    PERCENTAGE,
    SIGNAL_STRENGTH_DECIBELS,
    SIGNAL_STRENGTH_DECIBELS_MILLIWATT,
    EntityCategory,
    UnitOfDataRate,
    UnitOfInformation,
    UnitOfTemperature,
    UnitOfTime,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.restore_state import RestoredExtraData, RestoreEntity
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util

from .const import (
    DOMAIN,
    KEY_ACCESS_POINT,
    KEY_ADDRESS_ASSIGNMENT,
    KEY_BOX_UPTIME,
    KEY_CLIENTS,
    KEY_CONNECTION_TYPE,
    KEY_CPU_LOAD,
    KEY_CPU_TEMPERATURE,
    KEY_DEVICES_OFFLINE,
    KEY_DEVICES_ONLINE,
    KEY_DEVICES_TOTAL,
    KEY_DHCP_POOL,
    KEY_DSL_ATTENUATION_DOWN,
    KEY_DSL_ATTENUATION_UP,
    KEY_DSL_CRC_ERRORS,
    KEY_DSL_FEC_ERRORS,
    KEY_DSL_MAX_RATE_DOWN,
    KEY_DSL_MAX_RATE_UP,
    KEY_DSL_NOISE_DOWN,
    KEY_DSL_NOISE_UP,
    KEY_DSL_RATE_DOWN,
    KEY_DSL_RATE_UP,
    KEY_EXTERNAL_IPV4,
    KEY_EXTERNAL_IPV6,
    KEY_FAILED_POLLS,
    KEY_INTERNET_BYTES_RECEIVED,
    KEY_INTERNET_BYTES_SENT,
    KEY_INTERNET_CONNECTED_SINCE,
    KEY_INTERNET_DOWNLOAD,
    KEY_INTERNET_LINE_RATE_DOWN,
    KEY_INTERNET_LINE_RATE_UP,
    KEY_INTERNET_LINK_RATE_DOWN,
    KEY_INTERNET_LINK_RATE_UP,
    KEY_INTERNET_UPLOAD,
    KEY_INTERNET_UPTIME,
    KEY_IP_ADDRESS,
    KEY_LAST_ONLINE,
    KEY_LAST_UPDATE,
    KEY_LINK_RATE_DOWNLOAD,
    KEY_LINK_RATE_UPLOAD,
    KEY_MESH_NODES,
    KEY_MESH_STATUS,
    KEY_ONLINE_SINCE,
    KEY_RADIO_CHANNEL,
    KEY_RADIO_NOISE,
    KEY_RADIO_UTILIZATION,
    KEY_RAM_USAGE,
    KEY_RING_LAST_SAVE,
    KEY_SIGNAL_STRENGTH,
    KEY_SSID,
    KEY_UPLINK,
    KEY_VENDOR,
    KEY_VPN_SINCE,
    KEY_VPN_STATUS,
    KEY_VPN_UID,
    KEY_WLAN_BAND,
)
from .coordinator import FritzNetworkConfigEntry, FritzNetworkCoordinator
from .entity import (
    FritzNetworkClientEntity,
    FritzNetworkNodeEntity,
    FritzNetworkRepeaterEntity,
    FritzNetworkRingEntity,
    async_remove_node_client_entities,
    async_ring_sources,
    async_setup_client_entities,
    async_setup_node_entities,
    is_mesh_node,
    vpn_device_info,
)
from .models import ClientLink, Host, InternetInfo, MeshNode, Radio, VpnConnection
from .repeater import RepeaterCoordinator
from .vendor import vendor_of

CONNECTION_LAN = "lan"
CONNECTION_WLAN = "wlan"
ADDRESS_FIXED = "fixed"
ADDRESS_DHCP = "dhcp"
MESH_AVAILABLE = "available"
MESH_UNAVAILABLE = "unavailable"


PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    async_remove_node_client_entities(hass, entry, "sensor", (KEY_ACCESS_POINT, KEY_LAST_ONLINE))
    async_add_entities(
        FritzNetworkRingLastSave(hass, entry, source)
        for source in async_ring_sources(hass, entry, "sensor", KEY_RING_LAST_SAVE)
    )
    async_setup_client_entities(
        entry,
        async_add_entities,
        lambda coordinator, host: [
            FritzNetworkIpAddress(coordinator, host),
            FritzNetworkConnectionType(coordinator, host),
            FritzNetworkOnlineSince(coordinator, host),
            # the box and the repeaters are no clients at an access point, and always on
            *(
                []
                if is_mesh_node(coordinator, host)
                else [
                    FritzNetworkAccessPoint(coordinator, host),
                    FritzNetworkLastOnline(coordinator, host),
                ]
            ),
        ],
    )
    # only once the box has told: it does not for every model, and not at once for every device
    async_setup_client_entities(
        entry,
        async_add_entities,
        lambda coordinator, host: (
            []
            if is_mesh_node(coordinator, host) or host.guest
            else [FritzNetworkAddressAssignment(coordinator, host)]
            if (read := coordinator.ip_reservations.get(host.mac)) and read[1] is not None
            else None
        ),
    )
    # only for devices with a vendor behind their MAC: a randomized address has none
    async_setup_client_entities(
        entry,
        async_add_entities,
        lambda coordinator, host: (
            [FritzNetworkVendor(coordinator, host)]
            if not is_mesh_node(coordinator, host) and vendor_of(host.mac)
            else []
        ),
    )
    # only for devices the box has a connection for, so offline devices get
    # none until they come online
    async_setup_client_entities(
        entry,
        async_add_entities,
        lambda coordinator, host: (
            [FritzNetworkLinkSensor(coordinator, host, d) for d in LINK_SENSORS]
            if coordinator.data.mesh and host.mac in coordinator.data.mesh.links
            else None
        ),
    )

    async_setup_node_entities(
        entry,
        async_add_entities,
        lambda coordinator, node: [
            FritzNetworkClients(coordinator, node),
            *([] if node.role == "master" else [FritzNetworkUplink(coordinator, node)]),
            *(
                FritzNetworkRadio(coordinator, node, band, description)
                for band in node.radios
                for description in RADIO_SENSORS
            ),
        ],
    )

    coordinator = entry.runtime_data
    async_add_entities(
        [
            FritzNetworkDevicesOnline(coordinator),
            FritzNetworkDevicesOffline(coordinator),
            FritzNetworkDevicesTotal(coordinator),
            FritzNetworkMeshNodes(coordinator),
            FritzNetworkLastUpdate(coordinator),
            FritzNetworkFailedPolls(coordinator),
            FritzNetworkMeshStatus(coordinator),
            *([FritzNetworkBoxUptime(coordinator)] if coordinator.box_boot else []),
        ]
    )
    _async_setup_internet(coordinator, entry, async_add_entities)
    _async_remove_vpn_status(hass, entry)
    _async_setup_vpn(coordinator, entry, async_add_entities)
    _async_setup_dhcp_pool(coordinator, entry, async_add_entities)
    _async_setup_cpu_temperature(coordinator, entry, async_add_entities)
    _async_setup_utilization(coordinator, entry, async_add_entities)
    for repeater in coordinator.repeaters.values():
        _async_setup_repeater(repeater, entry, async_add_entities)

    gpon = getattr(coordinator, "gpon", None)
    if gpon is not None:
        async_add_entities(
            GponSensor(gpon, entry, key, description) for key, description in GPON_SENSORS.items()
        )


@callback
def _async_remove_vpn_status(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> None:
    """Remove the status sensors of earlier versions: the switch and the sensor say the same."""
    registry = er.async_get(hass)
    prefix = f"{entry.runtime_data.serial}_{KEY_VPN_STATUS}_"
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        if entity.domain == "sensor" and entity.unique_id.startswith(prefix):
            registry.async_remove(entity.entity_id)


@callback
def _async_setup_dhcp_pool(
    coordinator: FritzNetworkCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """The load of the DHCP range, once the box has told its range."""
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if added or coordinator.data.dhcp_pool is None:
            return
        added = True
        async_add_entities([FritzNetworkDhcpPool(coordinator)])

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


@callback
def _async_setup_cpu_temperature(
    coordinator: FritzNetworkCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """The CPU temperature, once the box has shown that it has the sensor."""
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if added or not coordinator.cpu_supported:
            return
        added = True
        async_add_entities([FritzNetworkCpuTemperature(coordinator)])

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


@callback
def _async_setup_utilization(
    coordinator: FritzNetworkCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """CPU load and RAM use, once the box has shown that it tells them."""
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if added or not coordinator.util_supported:
            return
        added = True
        async_add_entities(
            [
                FritzNetworkUtilization(coordinator, KEY_CPU_LOAD, "cpu"),
                FritzNetworkUtilization(coordinator, KEY_RAM_USAGE, "ram"),
            ]
        )

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


@callback
def _async_setup_repeater(
    repeater: RepeaterCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """The last restart of a repeater, and its CPU temperature once it has shown the sensor."""
    async_add_entities([FritzNetworkRepeaterUptime(repeater)])
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if added or not repeater.cpu_supported:
            return
        added = True
        async_add_entities([FritzNetworkRepeaterCpu(repeater)])

    _add()
    entry.async_on_unload(repeater.async_add_listener(_add))


@callback
def _async_setup_vpn(
    coordinator: FritzNetworkCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Status, time of connection and identifier for each WireGuard connection."""
    known: set[str] = set()

    @callback
    def _add() -> None:
        new = [c for c in coordinator.data.vpn or () if c.key not in known]
        if not new:
            return
        known.update(c.key for c in new)
        async_add_entities(
            FritzNetworkVpnSensor(coordinator, c, description)
            for c in new
            for description in VPN_SENSORS
        )

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


@callback
def _async_setup_internet(
    coordinator: FritzNetworkCoordinator,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """The sensors of the internet connection, once the box has told about it.

    Not every box does, and a DSL line only has the line values: what is missing at the start
    is added when it shows up.
    """
    added: set[str] = set()

    @callback
    def _add() -> None:
        internet = coordinator.data.internet
        if internet is None:
            return
        new = [
            description
            for description in INTERNET_SENSORS
            if description.key not in added
            and not (description.dsl and internet.dsl is None)
            and (description.suitable is None or description.suitable(internet))
        ]
        if not new:
            return
        added.update(description.key for description in new)
        async_add_entities(FritzNetworkInternetSensor(coordinator, d) for d in new)

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))


@dataclass(frozen=True, kw_only=True)
class LinkSensorDescription(SensorEntityDescription):
    """A value of the connection between a device and its access point."""

    value_fn: Callable[[ClientLink], str | float | None]


LINK_SENSORS = (
    LinkSensorDescription(
        key=KEY_SIGNAL_STRENGTH,
        translation_key=KEY_SIGNAL_STRENGTH,
        device_class=SensorDeviceClass.SIGNAL_STRENGTH,
        native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS_MILLIWATT,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda link: link.signal_dbm,
    ),
    LinkSensorDescription(
        key=KEY_LINK_RATE_DOWNLOAD,
        translation_key=KEY_LINK_RATE_DOWNLOAD,
        device_class=SensorDeviceClass.DATA_RATE,
        native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda link: link.rate_download,
    ),
    LinkSensorDescription(
        key=KEY_LINK_RATE_UPLOAD,
        translation_key=KEY_LINK_RATE_UPLOAD,
        device_class=SensorDeviceClass.DATA_RATE,
        native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda link: link.rate_upload,
    ),
    LinkSensorDescription(
        key=KEY_WLAN_BAND,
        translation_key=KEY_WLAN_BAND,
        device_class=SensorDeviceClass.ENUM,
        options=["2_4ghz", "5ghz", "6ghz"],
        value_fn=lambda link: link.band,
    ),
    LinkSensorDescription(
        key=KEY_SSID,
        translation_key=KEY_SSID,
        value_fn=lambda link: link.ssid,
    ),
)


class FritzNetworkLinkSensor(FritzNetworkClientEntity, SensorEntity):
    """Signal, rate, band and network name of the connection; off by default."""

    entity_description: LinkSensorDescription
    _attr_entity_registry_enabled_default = False
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(
        self,
        coordinator: FritzNetworkCoordinator,
        host: Host,
        description: LinkSensorDescription,
    ) -> None:
        super().__init__(coordinator, host, "sensor", description.key)
        self.entity_description = description

    @property
    def native_value(self) -> str | float | None:
        mesh = self.coordinator.data.mesh
        link = mesh.links.get(self._mac) if mesh else None
        return self.entity_description.value_fn(link) if link else None


@dataclass(frozen=True, kw_only=True)
class RadioSensorDescription(SensorEntityDescription):
    """A measurement of one Wi-Fi radio of an access point."""

    value_fn: Callable[[Radio], int | None]


RADIO_SENSORS = (
    RadioSensorDescription(
        key=KEY_RADIO_CHANNEL,
        translation_key=KEY_RADIO_CHANNEL,
        value_fn=lambda radio: radio.channel,
    ),
    RadioSensorDescription(
        key=KEY_RADIO_UTILIZATION,
        translation_key=KEY_RADIO_UTILIZATION,
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda radio: radio.utilization,
    ),
    RadioSensorDescription(
        key=KEY_RADIO_NOISE,
        translation_key=KEY_RADIO_NOISE,
        native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS_MILLIWATT,
        state_class=SensorStateClass.MEASUREMENT,
        value_fn=lambda radio: radio.noise_dbm,
    ),
)

BAND_NAMES = {"2_4ghz": "2.4 GHz", "5ghz": "5 GHz", "6ghz": "6 GHz"}


class FritzNetworkRadio(FritzNetworkNodeEntity, SensorEntity):
    """Channel, load and noise of one Wi-Fi radio of the box or a repeater."""

    entity_description: RadioSensorDescription
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False

    def __init__(
        self,
        coordinator: FritzNetworkCoordinator,
        node: MeshNode,
        band: str,
        description: RadioSensorDescription,
    ) -> None:
        super().__init__(coordinator, node, "sensor", f"{description.key}_{band}")
        self.entity_description = description
        self._band = band
        self._attr_translation_placeholders = {"band": BAND_NAMES.get(band, band)}

    @property
    def native_value(self) -> int | None:
        node = self.node
        radio = node.radios.get(self._band) if node else None
        return self.entity_description.value_fn(radio) if radio else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """The network behind the channel: its name, width and security, and the guest network."""
        node = self.node
        radio = node.radios.get(self._band) if node else None
        if radio is None or self.entity_description.key != KEY_RADIO_CHANNEL:
            return None
        return {
            "ssid": radio.ssid,
            "channel_width": radio.channel_width,
            "security": radio.security,
            "guest_network": radio.guest,
        }


class FritzNetworkUplink(FritzNetworkNodeEntity, SensorEntity):
    """What a repeater hangs on: the node it is linked to, and how."""

    _attr_translation_key = KEY_UPLINK
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: FritzNetworkCoordinator, node: MeshNode) -> None:
        super().__init__(coordinator, node, "sensor", KEY_UPLINK)

    @property
    def _link(self) -> ClientLink | None:
        mesh = self.coordinator.data.mesh
        node = self.node
        return mesh.uplink_of(node) if mesh and node else None

    @property
    def native_value(self) -> str | None:
        link = self._link
        return self.coordinator.link_name(link) if link else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if (link := self._link) is None:
            # the mesh names no link: what it hangs on stays open, the host list tells the kind
            node = self.node
            if node is None or node.role == "master":
                return None
            kind = self.coordinator.host_link_of(node)
            return {"connection": kind} if kind else None
        return {
            "connection": CONNECTION_WLAN if link.link_type == "WLAN" else CONNECTION_LAN,
            "band": link.band,
            "signal_dbm": link.signal_dbm,
            "rate_download": link.rate_download,
            "rate_upload": link.rate_upload,
        }


class FritzNetworkClients(FritzNetworkNodeEntity, SensorEntity):
    """How many devices are connected to the box or repeater."""

    _attr_translation_key = KEY_CLIENTS
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: FritzNetworkCoordinator, node: MeshNode) -> None:
        super().__init__(coordinator, node, "sensor", KEY_CLIENTS)

    @property
    def native_value(self) -> int | None:
        mesh = self.coordinator.data.mesh
        node = self.node
        if mesh is None or node is None:
            return None
        return sum(1 for link in mesh.links.values() if link.ap_uid == node.uid)


class FritzNetworkIpAddress(FritzNetworkClientEntity, SensorEntity):
    _attr_translation_key = KEY_IP_ADDRESS

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "sensor", KEY_IP_ADDRESS)

    @property
    def native_value(self) -> str | None:
        return host.ip if (host := self.host) else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if (host := self.host) is None:
            return None
        return {
            "in_dhcp_range": self._in_dhcp_range(host),
            "guest": host.guest,
            "vpn": host.vpn,
            "interface": host.interface_type,
            "port": host.port,
            "hostname": host.hostname,
        }

    def _in_dhcp_range(self, host: Host) -> bool | None:
        """Whether the address lies in the range the box hands out; None where it is not known."""
        if (pool := self.coordinator.data.dhcp_pool) is None or not host.ip:
            return None
        try:
            return pool[0] <= int(ipaddress.IPv4Address(host.ip)) <= pool[1]
        except ipaddress.AddressValueError:
            return None


class FritzNetworkAddressAssignment(FritzNetworkClientEntity, SensorEntity):
    """Whether the box always gives the device the same address or hands one out as it comes."""

    _attr_translation_key = KEY_ADDRESS_ASSIGNMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = [ADDRESS_FIXED, ADDRESS_DHCP]

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "sensor", KEY_ADDRESS_ASSIGNMENT)

    @property
    def native_value(self) -> str | None:
        read = self.coordinator.ip_reservations.get(self._mac)
        if read is None or read[1] is None:
            return None
        return ADDRESS_FIXED if read[1] else ADDRESS_DHCP


class FritzNetworkVendor(FritzNetworkClientEntity, SensorEntity):
    """The vendor behind the MAC address, whatever the option for the device info says."""

    _attr_translation_key = KEY_VENDOR
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "sensor", KEY_VENDOR)

    @property
    def native_value(self) -> str | None:
        return vendor_of(self._mac)


class FritzNetworkConnectionType(FritzNetworkClientEntity, SensorEntity):
    _attr_translation_key = KEY_CONNECTION_TYPE
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = [CONNECTION_LAN, CONNECTION_WLAN]

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "sensor", KEY_CONNECTION_TYPE)

    @property
    def native_value(self) -> str | None:
        host = self.host
        if host is None:
            return None
        link = (
            self.coordinator.data.mesh.links.get(self._mac) if self.coordinator.data.mesh else None
        )
        if link is not None:
            return CONNECTION_WLAN if link.link_type == "WLAN" else CONNECTION_LAN
        if host.interface_type == "802.11":
            return CONNECTION_WLAN
        if host.interface_type == "Ethernet":
            return CONNECTION_LAN
        return None


class FritzNetworkAccessPoint(FritzNetworkClientEntity, SensorEntity):
    _attr_translation_key = KEY_ACCESS_POINT

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "sensor", KEY_ACCESS_POINT)

    @property
    def _link(self) -> ClientLink | None:
        mesh = self.coordinator.data.mesh
        return mesh.links.get(self._mac) if mesh else None

    @property
    def native_value(self) -> str | None:
        link = self._link
        return self.coordinator.link_name(link) if link else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if (link := self._link) is None:
            return None
        return {
            "access_point_mac": link.ap_mac,
            "connection": CONNECTION_WLAN if link.link_type == "WLAN" else CONNECTION_LAN,
            "band": link.band,
            "ssid": link.ssid,
        }


class _ConnectionTime(FritzNetworkClientEntity, SensorEntity, RestoreEntity):
    """The time of the last transition between online and offline.

    The value changes only on a transition, so it does not write a new state
    on every poll: going online sets it to now, going offline to the last poll
    that still saw the device. Both the value and whether the device was online
    survive a restart, so a device that stayed online keeps its connect time.
    """

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host, key: str) -> None:
        super().__init__(coordinator, host, "sensor", key)
        self._value: datetime | None = None
        self._was_active: bool | None = None

    @property
    def extra_restore_state_data(self) -> RestoredExtraData:
        return RestoredExtraData(
            {
                "value": self._value.isoformat() if self._value else None,
                "was_active": self._was_active,
            }
        )

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if (extra := await self.async_get_last_extra_data()) is not None:
            data = extra.as_dict()
            self._value = dt_util.parse_datetime(data.get("value") or "")
            self._was_active = data.get("was_active")
        self._track(self.host)

    def _track(self, host: Host | None) -> None:
        if host is None:
            return
        if host.active and self._was_active is not True:
            self._value = dt_util.utcnow()
        elif not host.active and self._was_active is True:
            self._value = self.coordinator.last_active.get(self._mac, self._value)
        self._was_active = host.active

    @callback
    def _handle_coordinator_update(self) -> None:
        self._track(self.host)
        super()._handle_coordinator_update()


class FritzNetworkOnlineSince(_ConnectionTime):
    """Since when the device is online; unknown while it is offline."""

    _attr_translation_key = KEY_ONLINE_SINCE

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, KEY_ONLINE_SINCE)

    @property
    def native_value(self) -> datetime | None:
        return self._value if self._was_active else None


class FritzNetworkLastOnline(_ConnectionTime):
    """When the device was online the last time; unknown while it is online."""

    _attr_translation_key = KEY_LAST_ONLINE

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, KEY_LAST_ONLINE)

    @property
    def native_value(self) -> datetime | None:
        return self._value if self._was_active is False else None


class _BoxSensor(CoordinatorEntity[FritzNetworkCoordinator], SensorEntity):
    """A sensor of the box device itself."""

    _attr_has_entity_name = True

    def __init__(self, coordinator: FritzNetworkCoordinator, key: str) -> None:
        super().__init__(coordinator)
        self._attr_translation_key = key
        self._attr_unique_id = f"{coordinator.serial}_{key}"
        self.entity_id = f"sensor.fritz_network_{key}"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, coordinator.serial)})


class _DeviceCount(_BoxSensor):
    """How many of the devices in the network (after the filters) are in a state."""

    _attr_state_class = SensorStateClass.MEASUREMENT


class FritzNetworkDevicesOnline(_DeviceCount):
    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_DEVICES_ONLINE)

    @property
    def native_value(self) -> int:
        return sum(self.coordinator.is_connected(h) for h in self.coordinator.data.hosts.values())


class FritzNetworkDevicesOffline(_DeviceCount):
    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_DEVICES_OFFLINE)

    @property
    def native_value(self) -> int:
        return sum(
            not self.coordinator.is_connected(h) for h in self.coordinator.data.hosts.values()
        )


class FritzNetworkDevicesTotal(_DeviceCount):
    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_DEVICES_TOTAL)

    @property
    def native_value(self) -> int:
        return len(self.coordinator.data.hosts)


@dataclass(frozen=True, kw_only=True)
class InternetSensorDescription(SensorEntityDescription):
    """A value of the internet connection; ``dsl`` for the ones of the DSL line."""

    value_fn: Callable[[FritzNetworkCoordinator, InternetInfo], str | float | int | None]
    dsl: bool = False
    # whether the connection has this value at all; the entity is only made where it has
    suitable: Callable[[InternetInfo], bool] | None = None


def _no_dsl(info: InternetInfo) -> bool:
    """A connection that is not a DSL line (cable, fibre, mobile) and has a line rate."""
    return info.access_type not in (None, "DSL") and info.rate_down is not None


def _mbit(kbit: int | float | None) -> float | None:
    return None if kbit is None else round(kbit / 1000, 3)


def _measurement(key: str, **kwargs) -> dict:
    return {
        "key": key,
        "translation_key": key,
        "state_class": SensorStateClass.MEASUREMENT,
        "entity_category": EntityCategory.DIAGNOSTIC,
        "entity_registry_enabled_default": False,
        **kwargs,
    }


INTERNET_SENSORS = (
    # the throughput is what the history is for: on from the start
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_DOWNLOAD,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
            entity_category=None,
            entity_registry_enabled_default=True,
        ),
        value_fn=lambda c, i: _mbit(c.internet_rate[0]) if c.internet_rate else None,
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_UPLOAD,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
            entity_category=None,
            entity_registry_enabled_default=True,
        ),
        value_fn=lambda c, i: _mbit(c.internet_rate[1]) if c.internet_rate else None,
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_UPTIME,
            device_class=SensorDeviceClass.DURATION,
            native_unit_of_measurement=UnitOfTime.SECONDS,
        ),
        value_fn=lambda c, i: i.uptime,
    ),
    # the same as the uptime, as the time it began; what the core integration calls its uptime
    InternetSensorDescription(
        key=KEY_INTERNET_CONNECTED_SINCE,
        translation_key=KEY_INTERNET_CONNECTED_SINCE,
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda c, i: c.internet_connected_since(i),
    ),
    InternetSensorDescription(
        key=KEY_EXTERNAL_IPV4,
        translation_key=KEY_EXTERNAL_IPV4,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda c, i: i.external_ipv4,
    ),
    InternetSensorDescription(
        key=KEY_EXTERNAL_IPV6,
        translation_key=KEY_EXTERNAL_IPV6,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value_fn=lambda c, i: i.external_ipv6,
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_DSL_RATE_DOWN,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        dsl=True,
        value_fn=lambda c, i: _mbit(i.dsl.rate_down),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_DSL_RATE_UP,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        dsl=True,
        value_fn=lambda c, i: _mbit(i.dsl.rate_up),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_BYTES_RECEIVED,
            device_class=SensorDeviceClass.DATA_SIZE,
            native_unit_of_measurement=UnitOfInformation.BYTES,
            suggested_unit_of_measurement=UnitOfInformation.GIGABYTES,
            state_class=SensorStateClass.TOTAL_INCREASING,
        ),
        suitable=lambda i: i.bytes_received is not None,
        value_fn=lambda c, i: i.bytes_received,
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_BYTES_SENT,
            device_class=SensorDeviceClass.DATA_SIZE,
            native_unit_of_measurement=UnitOfInformation.BYTES,
            suggested_unit_of_measurement=UnitOfInformation.GIGABYTES,
            state_class=SensorStateClass.TOTAL_INCREASING,
        ),
        suitable=lambda i: i.bytes_sent is not None,
        value_fn=lambda c, i: i.bytes_sent,
    ),
    # a DSL line has its own rates below; on cable, fibre and mobile this is all there is
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_LINE_RATE_DOWN,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        suitable=_no_dsl,
        value_fn=lambda c, i: _mbit(i.rate_down),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_LINE_RATE_UP,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        suitable=lambda i: _no_dsl(i) and i.rate_up is not None,
        value_fn=lambda c, i: _mbit(i.rate_up),
    ),
    # the layer 1 maximum as the box reports it, DSL or not: it follows the line, and on a DSL
    # line it lies between the sync rate and the attainable rate (the core integration shows it)
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_LINK_RATE_DOWN,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        suitable=lambda i: i.link_rate_down is not None,
        value_fn=lambda c, i: _mbit(i.link_rate_down),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_INTERNET_LINK_RATE_UP,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        suitable=lambda i: i.link_rate_up is not None,
        value_fn=lambda c, i: _mbit(i.link_rate_up),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_DSL_MAX_RATE_DOWN,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        dsl=True,
        suitable=lambda i: i.dsl is not None and i.dsl.max_rate_down is not None,
        value_fn=lambda c, i: _mbit(i.dsl.max_rate_down),
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_DSL_MAX_RATE_UP,
            device_class=SensorDeviceClass.DATA_RATE,
            native_unit_of_measurement=UnitOfDataRate.MEGABITS_PER_SECOND,
        ),
        dsl=True,
        suitable=lambda i: i.dsl is not None and i.dsl.max_rate_up is not None,
        value_fn=lambda c, i: _mbit(i.dsl.max_rate_up),
    ),
    InternetSensorDescription(
        **_measurement(KEY_DSL_NOISE_DOWN, native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS),
        dsl=True,
        value_fn=lambda c, i: i.dsl.noise_margin_down,
    ),
    InternetSensorDescription(
        **_measurement(KEY_DSL_NOISE_UP, native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS),
        dsl=True,
        value_fn=lambda c, i: i.dsl.noise_margin_up,
    ),
    InternetSensorDescription(
        **_measurement(
            KEY_DSL_ATTENUATION_DOWN, native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS
        ),
        dsl=True,
        value_fn=lambda c, i: i.dsl.attenuation_down,
    ),
    InternetSensorDescription(
        **_measurement(KEY_DSL_ATTENUATION_UP, native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS),
        dsl=True,
        value_fn=lambda c, i: i.dsl.attenuation_up,
    ),
    InternetSensorDescription(
        **_measurement(KEY_DSL_FEC_ERRORS, state_class=SensorStateClass.TOTAL_INCREASING),
        dsl=True,
        value_fn=lambda c, i: i.dsl.fec_errors,
    ),
    InternetSensorDescription(
        **_measurement(KEY_DSL_CRC_ERRORS, state_class=SensorStateClass.TOTAL_INCREASING),
        dsl=True,
        value_fn=lambda c, i: i.dsl.crc_errors,
    ),
)


class FritzNetworkInternetSensor(_BoxSensor):
    """A value of the internet connection of the box."""

    entity_description: InternetSensorDescription

    def __init__(
        self, coordinator: FritzNetworkCoordinator, description: InternetSensorDescription
    ) -> None:
        super().__init__(coordinator, description.key)
        self.entity_description = description

    @property
    def available(self) -> bool:
        internet = self.coordinator.data.internet
        has_line = internet is not None and (
            internet.dsl is not None or not self.entity_description.dsl
        )
        return super().available and has_line

    @property
    def native_value(self) -> str | float | int | None:
        internet = self.coordinator.data.internet
        if internet is None or (self.entity_description.dsl and internet.dsl is None):
            return None
        return self.entity_description.value_fn(self.coordinator, internet)


class _BoxDiagnostic(_BoxSensor):
    """A diagnostic value of the connection to the box, off by default.

    It stays available while polls fail: that is when it is needed.
    """

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False

    @property
    def available(self) -> bool:
        return True


class FritzNetworkLastUpdate(_BoxDiagnostic):
    """When the box was last polled successfully."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_LAST_UPDATE)

    @property
    def native_value(self) -> datetime | None:
        return self.coordinator.last_success


class FritzNetworkBoxUptime(_BoxDiagnostic):
    """When the box started: the day and time of the last restart."""

    _attr_device_class = SensorDeviceClass.UPTIME
    _attr_entity_registry_enabled_default = True

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_BOX_UPTIME)

    @property
    def native_value(self) -> datetime | None:
        return self.coordinator.box_boot


class FritzNetworkCpuTemperature(_BoxSensor):
    """The temperature of the CPU of the box; off by default, and read only while it is on."""

    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_CPU_TEMPERATURE)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        # an entity that is off costs no request: only this one asks for the value
        self.async_on_remove(self.coordinator.async_want_cpu_temperature())

    @property
    def available(self) -> bool:
        return super().available and self.coordinator.cpu_temperature is not None

    @property
    def native_value(self) -> int | None:
        return self.coordinator.cpu_temperature


class FritzNetworkUtilization(_BoxSensor):
    """The CPU load or the RAM use of the box in percent; off by default, read only while on."""

    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False

    def __init__(self, coordinator: FritzNetworkCoordinator, key: str, field: str) -> None:
        super().__init__(coordinator, key)
        self._field = field

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        # an entity that is off costs no request: only an entity that is on asks for the values
        self.async_on_remove(self.coordinator.async_want_utilization())

    @property
    def available(self) -> bool:
        return super().available and self._field in self.coordinator.utilization

    @property
    def native_value(self) -> int | None:
        return self.coordinator.utilization.get(self._field)


class FritzNetworkRepeaterUptime(FritzNetworkRepeaterEntity, SensorEntity):
    """When a repeater started: the day and time of its last restart."""

    _attr_translation_key = KEY_BOX_UPTIME
    _attr_device_class = SensorDeviceClass.UPTIME
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    def __init__(self, coordinator: RepeaterCoordinator) -> None:
        super().__init__(coordinator, "sensor", KEY_BOX_UPTIME)

    @property
    def native_value(self) -> datetime | None:
        return self.coordinator.data.boot if self.coordinator.data else None


class FritzNetworkRepeaterCpu(FritzNetworkRepeaterEntity, SensorEntity):
    """The CPU temperature of a repeater; off by default, read only while it is on."""

    _attr_translation_key = KEY_CPU_TEMPERATURE
    _attr_device_class = SensorDeviceClass.TEMPERATURE
    _attr_native_unit_of_measurement = UnitOfTemperature.CELSIUS
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = False

    def __init__(self, coordinator: RepeaterCoordinator) -> None:
        super().__init__(coordinator, "sensor", KEY_CPU_TEMPERATURE)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(self.coordinator.async_want_cpu_temperature())

    @property
    def available(self) -> bool:
        return super().available and self.coordinator.data.cpu_temperature is not None

    @property
    def native_value(self) -> int | None:
        return self.coordinator.data.cpu_temperature if self.coordinator.data else None


class FritzNetworkFailedPolls(_BoxDiagnostic):
    """How many polls in a row failed."""

    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_FAILED_POLLS)

    @property
    def native_value(self) -> int:
        return self.coordinator.failed_polls


class FritzNetworkMeshNodes(_BoxSensor):
    """How many access points the mesh has, the box itself included.

    A repeater the box stops listing makes it drop, and the attributes name it.
    """

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_MESH_NODES)

    @property
    def native_value(self) -> int | None:
        mesh = self.coordinator.data.mesh
        return len(mesh.nodes) if mesh else None

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        mesh = self.coordinator.data.mesh
        if mesh is None:
            return None
        return {
            "repeaters": sum(n.role != "master" for n in mesh.nodes.values()),
            "lost_repeaters": [name for _, name in self.coordinator.lost_repeaters()],
        }


class FritzNetworkMeshStatus(_BoxDiagnostic):
    """Whether the mesh topology came with the last poll."""

    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = [MESH_AVAILABLE, MESH_UNAVAILABLE]

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_MESH_STATUS)

    @property
    def native_value(self) -> str:
        return MESH_AVAILABLE if self.coordinator.data.mesh else MESH_UNAVAILABLE


class FritzNetworkDhcpPool(_BoxSensor):
    """How much of the DHCP range of the box is in use: the devices online with an address in it."""

    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_state_class = SensorStateClass.MEASUREMENT
    _attr_native_unit_of_measurement = PERCENTAGE
    _attr_suggested_display_precision = 0

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator, KEY_DHCP_POOL)

    @property
    def available(self) -> bool:
        return super().available and self.coordinator.data.dhcp_pool is not None

    def _hosts_in_range(self) -> list[tuple[int, Host]]:
        """The devices of the box with an address in the range, with the address as a number."""
        first, last = self.coordinator.data.dhcp_pool
        found = []
        for host in self.coordinator.all_hosts.values():
            if not host.ip:
                continue
            try:
                number = int(ipaddress.IPv4Address(host.ip))
            except ipaddress.AddressValueError:
                continue
            if first <= number <= last:
                found.append((number, host))
        return found

    @property
    def native_value(self) -> float | None:
        if (pool := self.coordinator.data.dhcp_pool) is None:
            return None
        used = sum(host.active for _, host in self._hosts_in_range())
        return round(100 * used / (pool[1] - pool[0] + 1), 1)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        if (pool := self.coordinator.data.dhcp_pool) is None:
            return None
        size = pool[1] - pool[0] + 1
        in_range = self._hosts_in_range()
        taken = {number for number, _ in in_range}
        used = sum(host.active for _, host in in_range)
        first_free = next((n for n in range(pool[0], pool[1] + 1) if n not in taken), None)
        reservations = self.coordinator.ip_reservations
        network = self.coordinator.network or {}
        return {
            "first_address": str(ipaddress.IPv4Address(pool[0])),
            "last_address": str(ipaddress.IPv4Address(pool[1])),
            "addresses_in_range": size,
            "addresses_in_use": used,
            # known to the box but offline: the box may still keep the address for them
            "addresses_offline": len(in_range) - used,
            "addresses_free": size - len(in_range),
            "first_free_address": (
                str(ipaddress.IPv4Address(first_free)) if first_free is not None else None
            ),
            # only of the devices the box has been asked about so far
            "fixed_addresses_known": sum(
                1 for _, host in in_range if reservations.get(host.mac, (0, None))[1] is True
            ),
            "subnet_mask": network.get("mask"),
            "gateway": network.get("gateway"),
            "reserved_addresses": network.get("reserved") or [],
        }


def _vpn_since(connection: VpnConnection) -> datetime | None:
    return dt_util.utc_from_timestamp(connection.since) if connection.since else None


@dataclass(frozen=True, kw_only=True)
class VpnSensorDescription(SensorEntityDescription):
    """A value of a WireGuard connection."""

    value: Callable[[VpnConnection], str | datetime | None]


VPN_SENSORS: tuple[VpnSensorDescription, ...] = (
    VpnSensorDescription(
        key=KEY_VPN_SINCE,
        translation_key=KEY_VPN_SINCE,
        device_class=SensorDeviceClass.TIMESTAMP,
        value=_vpn_since,
    ),
    VpnSensorDescription(
        key=KEY_VPN_UID,
        translation_key=KEY_VPN_UID,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        value=lambda connection: connection.uid,
    ),
)


class FritzNetworkVpnSensor(CoordinatorEntity[FritzNetworkCoordinator], SensorEntity):
    """A value of a WireGuard connection of the box, found again by its name."""

    _attr_has_entity_name = True
    entity_description: VpnSensorDescription

    def __init__(
        self,
        coordinator: FritzNetworkCoordinator,
        connection: VpnConnection,
        description: VpnSensorDescription,
    ) -> None:
        super().__init__(coordinator)
        self.entity_description = description
        self._key = connection.key
        self._attr_unique_id = f"{coordinator.serial}_{description.key}_{connection.key}"
        self._attr_translation_placeholders = {"name": connection.name}
        self._attr_device_info = vpn_device_info(coordinator)

    @property
    def connection(self) -> VpnConnection | None:
        return self.coordinator.vpn_by_key(self._key)

    @property
    def available(self) -> bool:
        return super().available and self.connection is not None

    @property
    def native_value(self) -> str | datetime | None:
        connection = self.connection
        return self.entity_description.value(connection) if connection else None


class FritzNetworkRingLastSave(FritzNetworkRingEntity, SensorEntity):
    """When something was last saved from the ring buffer, and what."""

    _attr_device_class = SensorDeviceClass.TIMESTAMP
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _attr_entity_registry_enabled_default = True

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, "sensor", KEY_RING_LAST_SAVE, repeater)

    @property
    def native_value(self) -> datetime | None:
        saved = self._manager.last_save
        return dt_util.parse_datetime(str(saved.get("time"))) if saved else None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        saved = self._manager.last_save or {}
        return {key: saved.get(key) for key in ("file", "cause", "trigger", "bytes", "packets")}


# WANFiber / GPON values from the FRITZ!Box TR-064 service.
GPON_SENSORS = {
    "rx_power": ("Optische Empfangsleistung (RX)", "mdi:arrow-down-bold-circle-outline", "dBm"),
    "tx_power": ("Optische Sendeleistung (TX)", "mdi:arrow-up-bold-circle-outline", "dBm"),
    "rx_power_min": ("RX-Grenzwert Minimum", "mdi:arrow-down-bold", "dBm"),
    "rx_power_max": ("RX-Grenzwert Maximum", "mdi:arrow-up-bold", "dBm"),
    "tx_power_min": ("TX-Grenzwert Minimum", "mdi:arrow-down-bold", "dBm"),
    "tx_power_max": ("TX-Grenzwert Maximum", "mdi:arrow-up-bold", "dBm"),
    "fiber_mode": ("Glasfasermodus", "mdi:fiber-optic", None),
    "sfp_temperature": ("Glasfaser-Lasertemperatur", "mdi:thermometer", "°C"),
    "sfp_connection_status": ("Glasfaser-SFP-Verbindungsstatus", "mdi:lan-connect", None),
    "sfp_voltage": ("SFP-Versorgungsspannung", "mdi:flash", "V"),
    "sfp_tx_bias_current": ("SFP-Sendestrom", "mdi:current-dc", "mA"),
    "sfp_connector": ("SFP-Steckverbinder", "mdi:ethernet", None),
    "module_manufacturer": ("SFP-Hersteller", "mdi:factory", None),
    "module_type": ("SFP-Typ", "mdi:ethernet", None),
    "module_serial_number": ("SFP-Seriennummer", "mdi:identifier", None),
    "tx_wavelength": ("Wellenlänge Senderichtung (TX)", "mdi:waveform", "nm"),
    "rx_wavelength": ("Wellenlänge Empfangsrichtung (RX)", "mdi:waveform", "nm"),
    "gpon_serial": ("GPON-Seriennummer", "mdi:identifier", None),
    "onu_id": ("ONU-ID", "mdi:identifier", None),
    "uni_type": ("UNI-Typ", "mdi:ethernet", None),
    "gem_port_count": ("GEM-Port-Anzahl", "mdi:lan", "ports"),
    "pon_id": ("PON-ID", "mdi:identifier", None),
    "ploam_status": ("PLOAM-Status", "mdi:lan-check", None),
    "equalization_delay": ("GPON Equalization Delay", "mdi:timer-outline", "Bits"),
    "gem_ports_upstream": ("GEM-Ports Upstream", "mdi:lan", "ports"),
    "gem_ports_downstream": ("GEM-Ports Downstream", "mdi:lan", "ports"),
    "omci_packets_upstream": ("OMCI-Pakete Upstream", "mdi:counter", "packets"),
    "omci_packets_downstream": ("OMCI-Pakete Downstream", "mdi:counter", "packets"),
    "fec_upstream": ("FEC Upstream", "mdi:check-network-outline", None),
    "fec_downstream": ("FEC Downstream", "mdi:check-network-outline", None),
    "pon_encryption_upstream": ("PON-Verschlüsselung Upstream", "mdi:lock", None),
    "pon_encryption_downstream": ("PON-Verschlüsselung Downstream", "mdi:lock", None),
    "bytes_sent": ("Glasfaser Bytes gesendet", "mdi:upload", "B"),
    "bytes_received": ("Glasfaser Bytes empfangen", "mdi:download", "B"),
    "packets_sent": ("Glasfaser Pakete gesendet", "mdi:upload-network", "packets"),
    "packets_received": ("Glasfaser Pakete empfangen", "mdi:download-network", "packets"),
    "packet_errors_sent": ("Glasfaser Paketfehler gesendet", "mdi:alert-circle-outline", "packets"),
    "packet_errors_received": (
        "Glasfaser Paketfehler empfangen",
        "mdi:alert-circle-outline",
        "packets",
    ),
    "packets_multicast": ("Glasfaser Multicast-Pakete", "mdi:lan", "packets"),
    "connection_rate_down": ("Glasfaser Verbindungsrate Download", "mdi:download", "Gbit/s"),
    "connection_rate_up": ("Glasfaser Verbindungsrate Upload", "mdi:upload", "Gbit/s"),
    "traffic_download_bps": (
        "Aktueller Glasfaser Download-Durchsatz",
        "mdi:download-network",
        "Mbit/s",
    ),
    "traffic_upload_bps": ("Aktueller Glasfaser Upload-Durchsatz", "mdi:upload-network", "Mbit/s"),
    "best_train_state": ("Glasfaser Trainingsstatus", "mdi:check-network-outline", None),
    "resyncs": ("Glasfaser Resynchronisierungen", "mdi:sync-alert", "resyncs"),
    "minutes_in_showtime": ("Glasfaser Showtime-Dauer", "mdi:timer-outline", "min"),
    "utilization_total_download_pct": (
        "Glasfaser-Gesamtauslastung Download",
        "mdi:chart-line",
        "%",
    ),
    "utilization_total_upload_pct": ("Glasfaser-Gesamtauslastung Upload", "mdi:chart-line", "%"),
    "utilization_own_download_pct": ("Eigener Glasfaser-Anteil Download", "mdi:chart-line", "%"),
    "utilization_own_upload_pct": ("Eigener Glasfaser-Anteil Upload", "mdi:chart-line", "%"),
    "utilization_own_theoretical_max_upload_pct": (
        "Eigener Anteil theoretisches Maximum Upload",
        "mdi:chart-line",
        "%",
    ),
}


class GponSensor(CoordinatorEntity, SensorEntity):
    """One optional GPON/SFP value from the WANFiber service."""

    _attr_has_entity_name = True

    def __init__(self, coordinator, entry, key: str, description: tuple) -> None:
        super().__init__(coordinator)
        self.key = key
        self._attr_name, self._attr_icon, unit = description
        self._attr_unique_id = f"{entry.entry_id}_gpon_{key}"
        self._attr_native_unit_of_measurement = unit
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, entry.runtime_data.serial)},
            name=entry.title,
            manufacturer="AVM",
        )

    @property
    def available(self) -> bool:
        return (
            super().available
            and isinstance(self.coordinator.data, dict)
            and self.key in self.coordinator.data
        )

    @property
    def native_value(self):
        data = self.coordinator.data or {}
        item = data.get(self.key)
        if not isinstance(item, dict):
            return None
        value = item.get("value")
        if value is None:
            return None
        if self.key in {
            "connection_rate_down",
            "connection_rate_up",
            "traffic_download_bps",
            "traffic_upload_bps",
        }:
            return value / 1_000_000
        return value

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        data = self.coordinator.data or {}
        item = data.get(self.key, {})
        attributes = {"tr064_field": item.get("source") if isinstance(item, dict) else None}
        if self.key.startswith("utilization_") and isinstance(item, dict):
            history = item.get("history")
            if isinstance(history, list):
                attributes["history"] = history[-200:]
            for key in ("sample_interval_ms", "last_sample_time"):
                if item.get(key) is not None:
                    attributes[key] = item[key]
        return attributes
