"""Data models and parsers for the FRITZ!Box host list and mesh topology."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass, field, replace
import ipaddress
import json
import re
from typing import Any
from xml.etree import ElementTree as ET

from homeassistant.helpers.device_registry import format_mac

# Second hex digit 2, 6, A or E: the locally administered bit is set, which
# is how clients announce a randomized ("private") MAC address.
_PRIVATE_MAC_DIGITS = "26ae"

_MAC_RE = re.compile(r"([0-9a-f]{2}:){5}[0-9a-f]{2}")


def mac_id(mac: str) -> str:
    """MAC without separators, as used in entity ids."""
    return format_mac(mac).replace(":", "")


_CLIENT_UID_MAC = re.compile(r"[0-9a-f]{2}(?::[0-9a-f]{2}){5}")


def client_uid(serial: str, mac: str, key: str | None = None) -> str:
    """The unique id of an entity of a device: the box first, so two boxes never meet in one id.

    The tracker has no key; its id is the box and the MAC.
    """
    return f"{serial}_{mac}" if key is None else f"{serial}_{mac}_{key}"


def split_client_uid(unique_id: str, serial: str) -> tuple[str, str | None] | None:
    """(MAC, key) of the unique id of an entity of a device of that box; None for anything else."""
    prefix = f"{serial}_"
    if not unique_id.startswith(prefix):
        return None
    rest = unique_id[len(prefix) :]
    if not _CLIENT_UID_MAC.fullmatch(rest[:17]) or rest[17:18] not in ("", "_"):
        return None
    return rest[:17], (rest[18:] or None)


def legacy_client_uid(unique_id: str) -> tuple[str, str | None] | None:
    """(MAC, key) of a unique id from before they carried the box: "<mac>" or "<mac>_<key>"."""
    if not _CLIENT_UID_MAC.fullmatch(unique_id[:17]) or unique_id[17:18] not in ("", "_"):
        return None
    return unique_id[:17], (unique_id[18:] or None)


def _mac(value: Any) -> str | None:
    """The MAC in the usual format, or None where it is not a valid MAC address."""
    if not isinstance(value, str):
        return None
    mac = format_mac(value.strip())
    return mac if _MAC_RE.fullmatch(mac) else None


def _dicts(value: Any) -> list[dict[str, Any]]:
    """The dict items of a list; anything else the box sends in its place is empty."""
    return [i for i in value if isinstance(i, dict)] if isinstance(value, list) else []


def is_private_mac(mac: str) -> bool:
    """Return True for a randomized, locally administered MAC address."""
    digits = mac_id(mac)
    return len(digits) == 12 and digits[1] in _PRIVATE_MAC_DIGITS


@dataclass
class Host:
    """One entry of the FRITZ!Box host list."""

    mac: str
    name: str
    ip: str | None
    active: bool
    interface_type: str | None
    port: str | None
    speed: int | None
    guest: bool
    vpn: bool
    wan_access: bool | None
    priority: bool
    model: str | None
    hostname: str | None
    friendly_name: str | None
    mac_list: list[str] = field(default_factory=list)
    device_class: str | None = None
    filter_profile: str | None = None
    name_writeable: bool | None = None

    @property
    def is_ethernet(self) -> bool:
        return self.interface_type == "Ethernet"


@dataclass
class ClientLink:
    """The upstream connection of a client in the mesh."""

    ap_uid: str
    ap_mac: str | None
    ap_name: str | None
    link_type: str
    signal_dbm: int | None = None
    rate_download: float | None = None
    rate_upload: float | None = None
    ssid: str | None = None
    band: str | None = None
    max_rate_download: float | None = None
    max_rate_upload: float | None = None
    # a multi-link device connected on more than one band; the link here is one of them
    multi_band: bool = False


@dataclass
class Radio:
    """One Wi-Fi radio (band) of an access point, as the box measures it."""

    channel: int | None = None
    utilization: int | None = None
    noise_dbm: int | None = None
    ssid: str | None = None
    channel_width: str | None = None
    security: str | None = None
    # whether the radio also carries the guest network
    guest: bool = False


@dataclass
class MeshNode:
    """A mesh participant (the box itself or a repeater)."""

    uid: str
    mac: str
    name: str
    model: str | None
    firmware: str | None
    role: str
    macs: frozenset[str] = frozenset()
    meshd_version: str | None = None
    radios: dict[str, Radio] = field(default_factory=dict)


@dataclass
class MeshTopology:
    """Mesh nodes and the upstream link of every known client."""

    nodes: dict[str, MeshNode] = field(default_factory=dict)
    links: dict[str, ClientLink] = field(default_factory=dict)
    # how each repeater reaches the box, by the MAC of its node: the link to the node before it on
    # the way from the box, found over all its MAC addresses and through other repeaters
    uplinks: dict[str, ClientLink] = field(default_factory=dict)
    # bytes counted per device to and from the internet: mac -> (received, sent)
    traffic: dict[str, tuple[int, int]] = field(default_factory=dict)
    # what the box lists for the devices that are no mesh node, as it lists it, and the names of
    # the fields of the data; for the diagnostics, where a device is not found by its MAC address
    clients: list[dict[str, Any]] = field(default_factory=list)
    fields: dict[str, list[str]] = field(default_factory=dict)
    # the same for the mesh nodes: their interfaces with all their links, by the MAC of the node
    node_details: dict[str, list[dict[str, Any]]] = field(default_factory=dict)

    @property
    def master(self) -> MeshNode | None:
        return next((n for n in self.nodes.values() if n.role == "master"), None)

    @property
    def master_version(self) -> str | None:
        """The firmware of the box as FRITZ!OS names it ("8.25"), from the mesh, which is current.

        The mesh gives "259.08.25": the product number, then the version.
        """
        node = self.master
        parts = (node.firmware or "").split(".") if node else []
        if len(parts) >= 3 and parts[-2].isdigit() and parts[-1].isdigit():
            return f"{int(parts[-2])}.{parts[-1]}"
        return None

    def node_by_mac(self, mac: str) -> MeshNode | None:
        """The node with this MAC, which stays when the box renews the node's uid."""
        return next((n for n in self.nodes.values() if n.mac == mac), None)

    def uplink_of(self, node: MeshNode) -> ClientLink | None:
        """How a repeater reaches the mesh; None for the box and where the mesh names no link.

        The way from the box comes first. Else a link the box names for any MAC of the node,
        one to the box before others, never one that leads back to the node itself.
        """
        if node.role == "master":
            return None
        if (uplink := self.uplinks.get(node.mac)) is not None:
            return uplink
        master = self.master
        found = [
            link
            for mac in sorted(node.macs, key=lambda m: m != node.mac)
            if (link := self.links.get(mac)) is not None and link.ap_mac not in node.macs
        ]
        found.sort(key=lambda link: master is None or link.ap_uid != master.uid)
        return found[0] if found else None

    def node_of(self, host: Host) -> MeshNode | None:
        """The mesh node (box or repeater) this host entry belongs to, if any."""
        wanted = {host.mac, *host.mac_list}
        return next((n for n in self.nodes.values() if wanted & n.macs), None)


@dataclass(frozen=True)
class DslInfo:
    """The DSL line as the box reports it; attenuation and noise margin in dB."""

    modulation: str | None
    profile: str | None
    rate_down: int | None
    rate_up: int | None
    max_rate_down: int | None
    max_rate_up: int | None
    noise_margin_down: float | None
    noise_margin_up: float | None
    attenuation_down: float | None
    attenuation_up: float | None
    fec_errors: int | None
    crc_errors: int | None
    # the signal to noise over the frequency, as many values as SPECTRUM_BUCKETS; 0 = not used
    spectrum_down: tuple[int, ...] = ()
    spectrum_up: tuple[int, ...] = ()


@dataclass(frozen=True)
class DynDnsInfo:
    """The dynamic DNS entry of the box and its MyFRITZ name; the password is never read."""

    enabled: bool | None
    provider: str | None
    domain: str | None
    # what the box says about the last update of each address family, as it writes it
    status_ipv4: str | None
    status_ipv6: str | None
    myfritz_enabled: bool | None
    myfritz_name: str | None


def parse_dyndns(ddns: dict[str, Any], myfritz: dict[str, Any]) -> DynDnsInfo | None:
    """The DynDNS entry from GetDDNSInfo and the MyFRITZ state; None where the box says neither."""
    if not ddns and not myfritz:
        return None

    def flag(value: Any) -> bool | None:
        return None if value is None else bool(value)

    return DynDnsInfo(
        enabled=flag(ddns.get("NewEnabled")),
        provider=_address(ddns.get("NewProviderName")),
        domain=_address(ddns.get("NewDomain")),
        status_ipv4=_address(ddns.get("NewStatusIPv4")),
        status_ipv6=_address(ddns.get("NewStatusIPv6")),
        myfritz_enabled=flag(myfritz.get("NewEnabled")),
        myfritz_name=_address(myfritz.get("NewDynDNSName")),
    )


@dataclass(frozen=True)
class InternetInfo:
    """The connection of the box to the internet; rates in kbit/s, bytes counted since boot."""

    connected: bool | None
    uptime: int | None
    last_error: str | None
    access_type: str | None
    rate_down: int | None
    rate_up: int | None
    external_ipv4: str | None
    external_ipv6: str | None
    ipv6_prefix: str | None
    ipv6_prefix_length: int | None
    dns: tuple[str, ...]
    bytes_sent: int | None
    bytes_received: int | None
    dsl: DslInfo | None
    # whether the cable of the line is plugged in and has a signal (the physical link)
    linked: bool | None = None
    dyndns: DynDnsInfo | None = None
    # the layer 1 maximum of the link as the box reports it, whatever the connection (kbit/s)
    link_rate_down: int | None = None
    link_rate_up: int | None = None


@dataclass(frozen=True)
class FirmwareInfo:
    """Whether the box offers a newer firmware than the one it runs."""

    update_available: bool
    version: str | None
    info_url: str | None


def parse_firmware(result: dict[str, Any]) -> FirmwareInfo | None:
    """The firmware offer from UserInterface1/GetInfo; None where the box gives no answer."""
    if not result or result.get("NewUpgradeAvailable") is None:
        return None
    return FirmwareInfo(
        update_available=bool(result["NewUpgradeAvailable"]),
        version=_address(result.get("NewX_AVM-DE_Version")),
        info_url=_address(result.get("NewX_AVM-DE_InfoURL")),
    )


@dataclass(frozen=True)
class VpnConnection:
    """One WireGuard connection of the box: a device that dials in or a link to another site."""

    uid: str
    name: str
    # "device" for a single device, "site" for a link between two networks
    kind: str
    active: bool
    connected: bool
    # when the tunnel came up (unix seconds); None while it is down
    since: int | None
    remote_net: str | None
    # the public address of the other side, known for a connected link between two sites
    remote_endpoint: str | None
    editable: bool
    # what the entities are known by: the name, with the identifier added where two share a name.
    # The identifier alone is the place in the list of the box and moves when one is deleted.
    key: str = ""


VPN_KINDS = {"wireguard_simple": "device", "wireguard_lan_lan": "site"}


def _port(value: Any) -> int | None:
    try:
        number = int(value)
    except (TypeError, ValueError):
        return None
    return number if 0 < number < 65536 else None


def parse_port_rules(page: Any) -> list[dict[str, Any]] | None:
    """The port forwardings set in the box, from the page "portoverview" of the web interface.

    TR-064 lists only what devices opened by UPnP: on a box with forwardings set by hand its list
    is empty. The page lists the devices, each with its rules. Per rule: the name of the
    application, protocol, the port at the device (``port``/``endport``) and the port from outside
    (``fwport``/``fwendport``; read as the forwarded one, the boxes seen so far use the same number
    for both), whether it is switched on, and ``accesstype`` ("ipv4" or "ipv6"). An IPv6 rule is a
    release of the firewall for the address of the device. None where the page is not the one
    expected, an empty list where no rule is set.
    """
    if not isinstance(page, dict) or page.get("pid") != "portoverview":
        return None
    data = page.get("data")
    devices = data.get("devices") if isinstance(data, dict) else None
    if not isinstance(devices, list):
        return None
    entries: list[dict[str, Any]] = []
    for device in _dicts(devices):
        for rule in _dicts(device.get("rules")):
            if rule.get("type") not in (None, "port"):
                continue
            family = "ipv6" if rule.get("accesstype") == "ipv6" else "ipv4"
            if family == "ipv6":
                addresses = [a.get("adr") for a in _dicts(rule.get("adrlist")) if a.get("adr")]
                client = addresses[0] if addresses else device.get("interfaceId")
            else:
                client = device.get("localIpv4")
            internal, external = _port(rule.get("port")), _port(rule.get("fwport"))
            internal_end, external_end = _port(rule.get("endport")), _port(rule.get("fwendport"))
            entries.append(
                {
                    "uid": rule.get("UID") or None,
                    "description": str(rule.get("app") or "").strip() or None,
                    "protocol": str(rule.get("protocol") or "").upper() or None,
                    "external_port": external,
                    "external_port_end": external_end if external_end != external else None,
                    "internal_port": internal,
                    "internal_port_end": internal_end if internal_end != internal else None,
                    "client": client or None,
                    "family": family,
                    "enabled": bool(rule.get("activated")),
                    "lease": 0,
                    "source": "manual",
                    "mac": _mac(device.get("mac")),
                }
            )
    return entries


def parse_vpn(page: dict[str, Any] | None) -> list[VpnConnection] | None:
    """The WireGuard connections from the VPN page of the web interface.

    Only the connection list is read. The same answer carries the private key and the pre-shared
    keys of the box in ``wg_device_config``; they are never taken from it. None where the box has
    no such page (an older firmware), an empty list where it has no connection.
    """
    try:
        connections = page["data"]["init"]["boxConnections"]
    except (KeyError, TypeError):
        return None
    if not isinstance(connections, dict):
        return None
    found: list[VpnConnection] = []
    for entry in connections.values():
        if not isinstance(entry, dict):
            continue
        kind = VPN_KINDS.get(str(entry.get("type")))
        uid = str(entry.get("uid") or "")
        if kind is None or not uid:
            continue
        connected = bool(entry.get("connected"))
        try:
            since = int(entry.get("connectedSince") or 0) or None
        except (TypeError, ValueError):
            since = None
        found.append(
            VpnConnection(
                uid=uid,
                name=str(entry.get("name") or uid),
                kind=kind,
                active=bool(entry.get("active")),
                connected=connected,
                since=since if connected else None,
                remote_net=_address(entry.get("remoteNet")),
                remote_endpoint=_address(entry.get("remoteIp")) if connected else None,
                editable=bool(entry.get("editable")),
            )
        )
    names = Counter(c.name for c in found)
    found = [replace(c, key=c.name if names[c.name] == 1 else f"{c.name}#{c.uid}") for c in found]
    found.sort(key=lambda c: (c.kind != "site", c.name.lower()))
    return found


@dataclass(frozen=True)
class WifiNetwork:
    """A Wi-Fi network of the box that is no guest network, as one band of it is switched."""

    enabled: bool
    ssid: str | None
    bssid: str | None
    standard: str | None


@dataclass(frozen=True)
class PortRule:
    """A port forwarding of the box as the connection service lists it, to switch it on or off."""

    key: str
    description: str | None
    protocol: str
    external_port: int
    internal_port: int
    internal_client: str
    remote_host: str
    lease: int
    enabled: bool


def port_rule_key(protocol: str, external_port: int, remote_host: str = "") -> str:
    """The name of a forwarding: protocol and external port, with the remote host if it has one."""
    base = f"{protocol.lower()}_{external_port}"
    return base if remote_host in ("", "0.0.0.0") else f"{base}_{remote_host.replace('.', '_')}"


@dataclass
class NetworkData:
    """Result of one poll."""

    hosts: dict[str, Host]
    mesh: MeshTopology | None
    internet: InternetInfo | None = None
    # whether the guest Wi-Fi is on; None where the box has none
    guest_wifi: bool | None = None
    # the other Wi-Fi networks by band ("2_4ghz", "5ghz", "6ghz"); None where they are not read
    # (no right to change settings) or not yet
    wifi: dict[str, WifiNetwork] | None = None
    # the port forwardings by key, read while a switch for one is on; None where not read
    port_rules: dict[str, PortRule] | None = None
    firmware: FirmwareInfo | None = None
    # the WireGuard connections; None where the box does not tell them
    vpn: list[VpnConnection] | None = None
    # first and last address of the range the DHCP server hands out, as numbers
    dhcp_pool: tuple[int, int] | None = None
    # the static routes of the box as ``FritzNetworkClient.get_routes`` lists them; None where
    # they are not read (no right to change settings) or the box does not tell them
    routes: list[dict[str, Any]] | None = None


def _text(item: ET.Element, tag: str) -> str | None:
    value = item.findtext(tag)
    return value.strip() if value and value.strip() else None


def _flag(item: ET.Element, tag: str) -> bool:
    return _text(item, tag) == "1"


def _writeable(value: str | None) -> bool | None:
    return None if value is None else value == "1"


def parse_hosts(xml: str | bytes) -> list[Host]:
    """Parse the XML behind ``X_AVM-DE_GetHostListPath``."""
    if isinstance(xml, str):
        xml = xml.encode("utf-8")
    hosts: list[Host] = []
    for item in ET.fromstring(xml).findall("Item"):
        mac = _mac(_text(item, "MACAddress"))
        if not mac:
            continue
        hostname = _text(item, "HostName")
        friendly = _text(item, "X_AVM-DE_FriendlyName")
        wan = _text(item, "X_AVM-DE_WANAccess")
        speed = _text(item, "X_AVM-DE_Speed")
        hosts.append(
            Host(
                mac=mac,
                name=friendly or hostname or f"fritz_{mac_id(mac)}",
                ip=_text(item, "IPAddress"),
                active=_flag(item, "Active"),
                interface_type=_text(item, "InterfaceType"),
                port=_text(item, "X_AVM-DE_Port"),
                speed=int(speed) if speed and speed.isdigit() else None,
                guest=_flag(item, "X_AVM-DE_Guest"),
                vpn=_flag(item, "X_AVM-DE_VPN"),
                wan_access=None if wan is None else wan == "granted",
                priority=_flag(item, "X_AVM-DE_Priority"),
                model=_text(item, "X_AVM-DE_Model"),
                hostname=hostname,
                friendly_name=friendly,
                mac_list=[
                    m
                    for m in map(_mac, (_text(item, "X_AVM-DE_MACAddressList") or mac).split(","))
                    if m
                ]
                or [mac],
                device_class=_text(item, "X_AVM-DE_DeviceClass"),
                filter_profile=_text(item, "X_AVM-DE_FilterProfileID"),
                name_writeable=_writeable(_text(item, "X_AVM-DE_FriendlyNameIsWriteable")),
            )
        )
    return hosts


# the cables to other devices that make an entry without a mesh role a switch
SWITCH_CABLES = 3

# how the host list of the box names the link of a device
HOST_LINKS = {"Ethernet": "lan", "802.11": "wlan"}


def _ap_side(
    node_1: dict[str, Any], if_1: dict[str, Any], node_2: dict[str, Any], if_2: dict[str, Any]
) -> int | None:
    """Return 1 or 2 for the side of a link that is the access point, else None."""
    for index, interface in ((1, if_1), (2, if_2)):
        if interface.get("opmode") in ("AP", "AP_GUEST"):
            return index
    meshed = [i for i, n in ((1, node_1), (2, node_2)) if n.get("is_meshed")]
    if len(meshed) == 1:
        return meshed[0]
    if len(meshed) == 2:
        for index, node in ((1, node_1), (2, node_2)):
            if node.get("mesh_role") == "master":
                return index
    return None


def _rcpi(value: Any) -> int | None:
    """Signal in dBm; the box reports 255 where it does not know."""
    return value if isinstance(value, int) and value < 0 else None


def _mbit(kbit: Any) -> float | None:
    return round(kbit / 1000, 1) if isinstance(kbit, int | float) and kbit > 0 else None


def _band(interface: dict[str, Any]) -> str | None:
    freq = (interface.get("current_channel_info") or {}).get("primary_freq")
    if not isinstance(freq, int) or freq <= 0:
        return None
    return "2_4ghz" if freq < 3_000_000 else "5ghz" if freq < 5_925_000 else "6ghz"


def _int(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) else None


def _text_or_none(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None


def _radios(node: dict[str, Any]) -> dict[str, Radio]:
    """The radios a node offers its own network on, by band.

    The guest network is a second interface on the same radio and says the same.
    """
    radios: dict[str, Radio] = {}
    interfaces = [i for i in _dicts(node.get("node_interfaces")) if i.get("type") == "WLAN"]
    for interface in interfaces:
        band = _band(interface)
        if interface.get("opmode") != "AP" or band is None:
            continue
        info = interface.get("current_channel_info") or {}
        radios.setdefault(
            band,
            Radio(
                channel=_int(interface.get("current_channel")),
                utilization=_int(interface.get("channel_utilization")),
                noise_dbm=_int(interface.get("anpi")),
                ssid=_text_or_none(interface.get("ssid")),
                channel_width=_text_or_none(info.get("channel_width")),
                security=_text_or_none(interface.get("security")),
            ),
        )
    for interface in interfaces:
        if interface.get("opmode") == "AP_GUEST" and (radio := radios.get(_band(interface) or "")):
            radio.guest = True
    return radios


def _wan_bytes(node: dict[str, Any]) -> tuple[int, int] | None:
    """The internet traffic the box counted for a node: (received, sent) in bytes."""
    metrics = node.get("metrics")
    counters = metrics.get("wan_counters") if isinstance(metrics, dict) else None
    counted = counters.get("bytes") if isinstance(counters, dict) else None
    if not isinstance(counted, dict):
        return None
    received, sent = counted.get("rx"), counted.get("tx")
    if isinstance(received, int) and isinstance(sent, int) and received >= 0 and sent >= 0:
        return received, sent
    return None


def _mesh_clients(
    nodes: dict[str, dict[str, Any]], interfaces: dict[str, dict[str, Any]]
) -> tuple[list[dict[str, Any]], dict[str, list[str]]]:
    """The devices of the mesh data, the mesh nodes marked, with all their links in any state,
    and the names of the fields of nodes, interfaces and links (names only, no values)."""
    links: dict[str, dict[str, Any]] = {
        link["uid"]: link
        for interface in interfaces.values()
        for link in _dicts(interface.get("node_links"))
        if isinstance(link.get("uid"), str)
    }
    fields = {
        kind: sorted({key for item in items.values() for key in item})
        for kind, items in (("node", nodes), ("interface", interfaces), ("link", links))
    }

    def ends(link: dict[str, Any], uid: str) -> list[dict[str, Any]]:
        """The links of an interface as seen from it: what stands on the other side."""
        found = []
        for mine, other in (("1", "2"), ("2", "1")):
            if link.get(f"node_interface_{mine}_uid") != uid:
                continue
            peer = nodes.get(link.get(f"node_{other}_uid")) or {}
            peer_interface = interfaces.get(link.get(f"node_interface_{other}_uid")) or {}
            found.append(
                {
                    "type": _text_or_none(link.get("type")),
                    "state": _text_or_none(link.get("state")),
                    "peer_role": _text_or_none(peer.get("mesh_role")),
                    "peer_meshed": bool(peer.get("is_meshed")),
                    "peer_opmode": _text_or_none(peer_interface.get("opmode")),
                    "peer_band": _band(peer_interface),
                }
            )
        return found

    described = [
        {
            "meshed": bool(node.get("is_meshed")),
            "mac": _mac(node.get("device_mac_address")),
            "traffic_counted": _wan_bytes(node) is not None,
            "interfaces": [
                {
                    "type": _text_or_none(interface.get("type")),
                    "opmode": _text_or_none(interface.get("opmode")),
                    "mac": _mac(interface.get("mac_address")),
                    "links": [
                        end for link in links.values() for end in ends(link, interface.get("uid"))
                    ],
                }
                for interface in _dicts(node.get("node_interfaces"))
                if isinstance(interface.get("uid"), str)
            ],
        }
        for node in nodes.values()
    ]
    return described, fields


def _mlo_addresses(nodes: dict[str, dict[str, Any]]) -> dict[str, str]:
    """The address of each Wi-Fi 7 multi-link (MLO) device, by the uid of its entry.

    The host list knows such a device by this address, while the mesh may list it under the
    address of one of its links. It stands on the interface with the mode "STATION_MLD".
    Mesh nodes keep their own address.
    """
    found: dict[str, str] = {}
    for uid, node in nodes.items():
        if node.get("is_meshed"):
            continue
        for interface in _dicts(node.get("node_interfaces")):
            if interface.get("opmode") == "STATION_MLD" and (
                mac := _mac(interface.get("mac_address"))
            ):
                found[uid] = mac
                break
    return found


def _link_rank(link: ClientLink) -> tuple[float, int]:
    """Which link of a multi-link device stands for it: the fastest one it can have, then the
    higher band. Both stay the same from poll to poll, unlike the current rate."""
    bands = ("2_4ghz", "5ghz", "6ghz")
    return (
        link.max_rate_download or 0,
        bands.index(link.band) if link.band in bands else -1,
    )


def _client_link(
    link: dict[str, Any], ap: dict[str, Any], ap_interface: dict[str, Any], side: int
) -> ClientLink:
    """A link as seen from its client end; ``side`` is 1 or 2, the end of the access point."""
    wlan = link.get("type") == "WLAN"
    return ClientLink(
        ap_uid=ap["uid"],
        ap_mac=_mac(ap.get("device_mac_address")),
        ap_name=ap.get("device_friendly_name") or ap.get("device_name"),
        link_type=link.get("type", "unknown"),
        # rx/tx are as seen by the node of the link they belong to;
        # the signal and the rates are given from the client's side
        signal_dbm=_rcpi(link.get("rx_rcpi" if side == 1 else "tx_rcpi")),
        rate_download=_mbit(link.get("cur_data_rate_tx" if side == 1 else "cur_data_rate_rx")),
        rate_upload=_mbit(link.get("cur_data_rate_rx" if side == 1 else "cur_data_rate_tx")),
        max_rate_download=_mbit(link.get("max_data_rate_tx" if side == 1 else "max_data_rate_rx")),
        max_rate_upload=_mbit(link.get("max_data_rate_rx" if side == 1 else "max_data_rate_tx")),
        ssid=ap_interface.get("ssid") if wlan else None,
        band=_band(ap_interface) if wlan else None,
    )


def _uplinks(
    topology: MeshTopology,
    nodes_by_uid: dict[str, dict[str, Any]],
    interfaces: dict[str, dict[str, Any]],
) -> tuple[dict[str, ClientLink], dict[str, ClientLink], dict[str, ClientLink]]:
    """How each repeater reaches the box, and what hangs behind a switch.

    Returns the links of the repeaters, of the switches and of the devices behind them, each by
    MAC. A switch is an entry that is no mesh node and has cables to three or more others; what
    hangs on it belongs to the box or repeater the switch hangs on, over the cable. Two cables
    are not enough: a computer with two network cards, or with a link the box has not dropped
    yet, has them too. A repeater with a Wi-Fi link of its own is never led through a switch.

    The box may list a repeater a second time as a plain device under another of its MAC
    addresses (that of its LAN, for one); such an entry counts as the repeater. A repeater
    behind another one is reached through it. Where a node has a cable and a Wi-Fi link to the
    node before it, the cable counts, as it is the one the repeater uses.
    """
    master = topology.master
    if master is None:
        return {}, {}, {}
    # every uid of the data that stands for a mesh node, the node's own and its second entries
    owner: dict[str, str] = {uid: uid for uid in topology.nodes}
    for uid, raw in nodes_by_uid.items():
        if uid in owner:
            continue
        macs = {_mac(raw.get("device_mac_address"))} | {
            _mac(i.get("mac_address")) for i in _dicts(raw.get("node_interfaces"))
        }
        macs.discard(None)
        node = next((n for n in topology.nodes.values() if macs & n.macs), None)
        if node is not None:
            owner[uid] = node.uid
    # the connected links, each way: uid -> [(other uid, link, its own side)]; only cables
    # lead to what is no mesh node
    edges: dict[str, list[tuple[str, dict[str, Any], int]]] = {}
    seen: set[str] = set()
    for raw in nodes_by_uid.values():
        for interface in _dicts(raw.get("node_interfaces")):
            for link in _dicts(interface.get("node_links")):
                link_uid = link.get("uid")
                if not isinstance(link_uid, str) or link_uid in seen:
                    continue
                seen.add(link_uid)
                if link.get("state") != "CONNECTED":
                    continue
                ends = (link.get("node_1_uid"), link.get("node_2_uid"))
                if not all(end in nodes_by_uid for end in ends):
                    continue
                one, two = (owner.get(end, end) for end in ends)
                between_nodes = one in topology.nodes and two in topology.nodes
                if one == two or not (between_nodes or link.get("type") == "LAN"):
                    continue
                edges.setdefault(one, []).append((two, link, 1))
                edges.setdefault(two, []).append((one, link, 2))
    switches = {
        uid
        for uid, found in edges.items()
        if uid not in topology.nodes and len({other for other, _, _ in found}) >= SWITCH_CABLES
    }
    # the repeaters that are a Wi-Fi client of another node
    wireless = {
        uid
        for uid in topology.nodes
        for _, link, side in edges.get(uid, [])
        if link.get("type") == "WLAN"
        and interfaces.get(link.get(f"node_interface_{side}_uid"), {}).get("opmode")
        in ("REPEATER", "STATION")
    }
    uplinks: dict[str, ClientLink] = {}
    of_switches: dict[str, ClientLink] = {}
    behind: dict[str, ClientLink] = {}
    reached = {master.uid}
    queue = [master.uid]
    while queue:
        parent = queue.pop(0)
        # all links to each node not reached yet, directly or through switches
        children: dict[str, list[ClientLink]] = {}
        here = [parent]  # the node and the switches on it, growing while they are walked
        for at in here:
            for other, link, side in sorted(
                edges.get(at, []), key=lambda e: e[1].get("type") != "LAN"
            ):
                if other in reached or (
                    at == parent and other not in topology.nodes and other not in switches
                ):
                    continue
                if at != parent and other in wireless:
                    continue
                interface = interfaces.get(link.get(f"node_interface_{side}_uid")) or {}
                found = _client_link(link, {**nodes_by_uid[parent], "uid": parent}, interface, side)
                if other in topology.nodes:
                    children.setdefault(other, []).append(found)
                    continue
                reached.add(other)
                if other in switches:
                    here.append(other)
                if mac := _mac(nodes_by_uid[other].get("device_mac_address")):
                    (of_switches if other in switches else behind)[mac] = found
        for child, links in children.items():
            reached.add(child)
            queue.append(child)
            best = max(links, key=lambda found: (found.link_type == "LAN", *_link_rank(found)))
            bands = {found.band for found in links if found.link_type == "WLAN"}
            uplinks[topology.nodes[child].mac] = replace(
                best, multi_band=best.link_type == "WLAN" and len(bands) > 1
            )
    return uplinks, of_switches, behind


def parse_mesh(raw: str | bytes) -> MeshTopology:
    """Parse the JSON behind ``X_AVM-DE_GetMeshListPath``."""
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError("The mesh topology is not a JSON object")
    nodes_by_uid: dict[str, dict[str, Any]] = {
        n["uid"]: n for n in _dicts(data.get("nodes")) if isinstance(n.get("uid"), str)
    }
    interfaces: dict[str, dict[str, Any]] = {
        i["uid"]: i
        for n in nodes_by_uid.values()
        for i in _dicts(n.get("node_interfaces"))
        if isinstance(i.get("uid"), str)
    }

    topology = MeshTopology()
    mlo = _mlo_addresses(nodes_by_uid)
    described, topology.fields = _mesh_clients(nodes_by_uid, interfaces)
    topology.clients = [
        {k: v for k, v in entry.items() if k != "meshed"}
        for entry in described
        if not entry["meshed"]
    ]
    topology.node_details = {
        entry["mac"]: entry["interfaces"] for entry in described if entry["meshed"] and entry["mac"]
    }
    for uid, node in nodes_by_uid.items():
        node_mac = _mac(node.get("device_mac_address"))
        if node_mac and (counted := _wan_bytes(node)) is not None:
            topology.traffic[mlo.get(uid, node_mac)] = counted
        if node.get("is_meshed") and node_mac:
            topology.nodes[uid] = MeshNode(
                uid=uid,
                mac=node_mac,
                name=node.get("device_friendly_name") or node.get("device_name") or uid,
                model=node.get("device_model"),
                firmware=node.get("device_firmware_version"),
                role=node.get("mesh_role") or "unknown",
                macs=frozenset(
                    m
                    for m in (
                        node_mac,
                        *(_mac(i.get("mac_address")) for i in _dicts(node.get("node_interfaces"))),
                    )
                    if m
                ),
                radios=_radios(node),
                meshd_version=_text_or_none(node.get("meshd_version")),
            )

    seen_links: set[str] = set()
    # the connected links of each Wi-Fi 7 multi-link device, by its address
    multi: dict[str, list[ClientLink]] = {}
    for node in nodes_by_uid.values():
        for interface in _dicts(node.get("node_interfaces")):
            for link in _dicts(interface.get("node_links")):
                link_uid = link.get("uid")
                if not isinstance(link_uid, str) or link_uid in seen_links:
                    continue
                if link.get("state") != "CONNECTED":
                    continue
                seen_links.add(link_uid)
                node_1 = nodes_by_uid.get(link.get("node_1_uid"))
                node_2 = nodes_by_uid.get(link.get("node_2_uid"))
                if_1 = interfaces.get(link.get("node_interface_1_uid"))
                if_2 = interfaces.get(link.get("node_interface_2_uid"))
                if not (node_1 and node_2 and if_1 and if_2):
                    continue
                side = _ap_side(node_1, if_1, node_2, if_2)
                if side is None:
                    continue
                ap, client = (node_1, node_2) if side == 1 else (node_2, node_1)
                client_mac = _mac(client.get("device_mac_address"))
                if not client_mac:
                    continue
                found = _client_link(link, ap, if_1 if side == 1 else if_2, side)
                if (mld_mac := mlo.get(client["uid"])) is None:
                    topology.links[client_mac] = found
                else:
                    multi.setdefault(mld_mac, []).append(found)
    for mac, links in multi.items():
        best = max(links, key=_link_rank)
        topology.links[mac] = replace(best, multi_band=len({link.band for link in links}) > 1)
    topology.uplinks, of_switches, behind = _uplinks(topology, nodes_by_uid, interfaces)
    # a switch has several links, the one towards the box counts; a device behind it has none yet
    topology.links.update(of_switches)
    for mac, link in behind.items():
        topology.links.setdefault(mac, link)
    # a repeater with two links to the same node: the client entry says the same as its uplink
    for mac, uplink in topology.uplinks.items():
        if (found := topology.links.get(mac)) is not None and found.ap_uid == uplink.ap_uid:
            topology.links[mac] = uplink
    return topology


def parse_network(result: dict[str, Any]) -> dict[str, Any] | None:
    """The home network from LANHostConfigManagement1/GetInfo: mask, gateway, DHCP range, reserved.

    None where the box gives no mask. Addresses are plain strings; the list of reserved addresses
    is cut at commas and spaces.
    """
    mask = _address(result.get("NewSubnetMask"))
    if not mask:
        return None

    def split(value: Any) -> list[str]:
        return [part for part in re.split(r"[,\s]+", str(value or "")) if part]

    routers = split(result.get("NewIPRouters"))
    return {
        "mask": mask,
        "gateway": routers[0] if routers else None,
        "dhcp": bool(result.get("NewDHCPServerEnable")),
        "pool_from": _address(result.get("NewMinAddress")),
        "pool_to": _address(result.get("NewMaxAddress")),
        "reserved": split(result.get("NewReservedAddresses")),
    }


def dhcp_pool_of(network: dict[str, Any] | None) -> tuple[int, int] | None:
    """The DHCP range of ``parse_network`` as two numbers; None if the server is off."""
    if not network or not network.get("dhcp"):
        return None
    try:
        first = int(ipaddress.IPv4Address(network["pool_from"]))
        last = int(ipaddress.IPv4Address(network["pool_to"]))
    except (ipaddress.AddressValueError, TypeError):
        return None
    return (first, last) if first <= last else None


def check_address_range(network: dict[str, Any], first: str, last: str) -> str | None:
    """Why a new DHCP range does not fit the network of the box; None when it does.

    The codes: "invalid" (not addresses), "order" (first above last), "outside" (not in the
    network), "edge" (network or broadcast address), "gateway" (the box would be in the range).
    """
    try:
        net = ipaddress.ip_network(f"{network['gateway']}/{network['mask']}", strict=False)
        low, high = ipaddress.IPv4Address(first), ipaddress.IPv4Address(last)
        box = ipaddress.IPv4Address(network["gateway"])
    except (KeyError, ValueError, TypeError):
        return "invalid"
    if low > high:
        return "order"
    if low not in net or high not in net:
        return "outside"
    if low == net.network_address or high == net.broadcast_address:
        return "edge"
    if low <= box <= high:
        return "gateway"
    return None


def check_fixed_address(network: dict[str, Any], address: str) -> str | None:
    """Why an address cannot be given to a device of this network; None when it can.

    The codes: "invalid" (not an address), "outside" (not in the network), "edge" (network or
    broadcast address), "gateway" (the address of the box).
    """
    try:
        net = ipaddress.ip_network(f"{network['gateway']}/{network['mask']}", strict=False)
        wanted = ipaddress.IPv4Address(address)
        box = ipaddress.IPv4Address(network["gateway"])
    except (KeyError, ValueError, TypeError):
        return "invalid"
    if wanted not in net:
        return "outside"
    if wanted in (net.network_address, net.broadcast_address):
        return "edge"
    if wanted == box:
        return "gateway"
    return None


def parse_ip_form(form: Any) -> dict[str, Any] | None:
    """What the edit form of a device (data.lua, page edit_device) says about its IPv4 address.

    {"fixed": the box always gives the device the same address, "editable": the form lets it be
    changed}; None where the form does not say.
    """
    try:
        ipv4 = form["data"]["vars"]["dev"]["ipv4"]
        fixed = ipv4["dhcp"]["alwaysSameIp"]
    except (KeyError, TypeError):
        return None
    if not isinstance(fixed, bool):
        return None
    return {"fixed": fixed, "editable": ipv4.get("editable") is True}


def parse_reservation_list(data: Any) -> dict[str, bool]:
    """The answer of query.lua for the reservations of all devices, as {MAC: fixed}.

    A device without a clear answer is left out: a value other than 0 or 1, or several rows of one
    MAC that disagree.
    """
    rows = data.get("network") if isinstance(data, dict) else None
    if not isinstance(rows, list):
        return {}
    values: dict[str, set[str]] = {}
    for row in rows:
        if not isinstance(row, dict) or not row.get("mac"):
            continue
        values.setdefault(format_mac(str(row["mac"])), set()).add(str(row.get("static_dhcp")))
    return {mac: told == {"1"} for mac, told in values.items() if told in ({"0"}, {"1"})}


# The built-in profiles come without a name; the box derives it from the type.
_FILTER_PROFILE_TYPES = {"standard": "Standard", "guest": "Guest", "unrestricted": "Unrestricted"}


def parse_filter_profiles(xml: str | None) -> dict[str, str]:
    """Parse ``NewFilterProfileList`` into {profile id: name}.

    The layout of the list is read loosely: an element with a child whose tag ends
    in "id" is a profile, the first child with "name" in its tag is its name. Without
    a name the type of a built-in profile stands in for it, else the id.
    """
    if not xml:
        return {}
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return {}
    profiles: dict[str, str] = {}
    for element in root.iter():
        fields = {c.tag.lower(): (c.text or "").strip() for c in element if len(c) == 0}
        profile_id = next((v for k, v in fields.items() if k.endswith("id") and v), None)
        if profile_id is None:
            continue
        name = next((v for k, v in fields.items() if "name" in k and v), None)
        if name is None:
            kind = next((v for k, v in fields.items() if k.endswith("type")), "")
            name = _FILTER_PROFILE_TYPES.get(kind.lower(), profile_id)
        profiles[profile_id] = name
    return profiles


def parse_rights(xml: str | None) -> dict[str, str]:
    """Parse ``NewX_AVM-DE_CurrentUserRights`` into {path: access}."""
    if not xml:
        return {}
    root = ET.fromstring(xml)
    paths = [p.text or "" for p in root.findall("path")]
    access = [a.text or "" for a in root.findall("access")]
    return dict(zip(paths, access, strict=False))


def _number(value: Any) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _tenth(value: Any) -> float | None:
    """A value the box gives in tenths (dB)."""
    number = _number(value)
    return None if number is None else number / 10


def _address(value: Any) -> str | None:
    return value.strip() if isinstance(value, str) and value.strip() else None


# the box gives a value per group of tones, several hundred of them; the panel draws this many
SPECTRUM_BUCKETS = 256


def spectrum(value: Any, buckets: int = SPECTRUM_BUCKETS) -> tuple[int, ...]:
    """The comma separated values per tone group as ``buckets`` averages, 0 for an unused bucket.

    The box writes 0 for a tone group the line does not use (the gaps between the bands of VDSL),
    so those do not count into an average. Without a usable list the result is empty.
    """
    if not isinstance(value, str):
        return ()
    tones = [number for part in value.split(",") if (number := _number(part)) is not None]
    if not tones or not any(tones):
        return ()
    size = len(tones) / buckets
    result = []
    for bucket in range(buckets):
        used = [
            t
            for t in tones[
                int(bucket * size) : max(int((bucket + 1) * size), int(bucket * size) + 1)
            ]
            if t > 0
        ]
        result.append(round(sum(used) / len(used)) if used else 0)
    return tuple(result)


def _dsl(result: dict[str, Any]) -> DslInfo | None:
    if not result or result.get("NewLinkStatus") != "Up":
        return None
    return DslInfo(
        modulation=_address(result.get("NewModulationType")),
        profile=_address(result.get("NewCurrentProfile")),
        rate_down=_number(result.get("NewDownstreamCurrRate")),
        rate_up=_number(result.get("NewUpstreamCurrRate")),
        max_rate_down=_number(result.get("NewDownstreamMaxRate")),
        max_rate_up=_number(result.get("NewUpstreamMaxRate")),
        noise_margin_down=_tenth(result.get("NewDownstreamNoiseMargin")),
        noise_margin_up=_tenth(result.get("NewUpstreamNoiseMargin")),
        attenuation_down=_tenth(result.get("NewDownstreamAttenuation")),
        attenuation_up=_tenth(result.get("NewUpstreamAttenuation")),
        fec_errors=_number(result.get("NewFECErrors")),
        crc_errors=_number(result.get("NewCRCErrors")),
        spectrum_down=spectrum(result.get("NewSNRpsds")),
        spectrum_up=spectrum(result.get("NewSNRpsus")),
    )


def _counter(fast: dict[str, dict[str, Any]], direction: str) -> int | None:
    """The byte counter of a direction: the 64 bit one of the add-on info, else the plain ones."""
    addon = fast.get("GetAddonInfos", {})
    plain = fast.get(f"GetTotalBytes{direction}", {})
    for value in (
        addon.get(f"NewX_AVM_DE_TotalBytes{direction}64"),
        addon.get(f"NewTotalBytes{direction}"),
        plain.get(f"NewTotalBytes{direction}"),
    ):
        if (number := _number(value)) is not None:
            return number
    return None


def parse_internet(
    fast: dict[str, dict[str, Any]], slow: dict[str, dict[str, Any]]
) -> InternetInfo | None:
    """The internet connection from the results of the actions, by action name.

    ``fast`` is read at every poll (status and byte counters), ``slow`` now and then (addresses,
    link rates, DSL line). An action the box refused is missing; None where there is no status.
    """
    status = fast.get("GetStatusInfo")
    if status is None:
        return None
    ipv6 = slow.get("X_AVM_DE_GetExternalIPv6Address", {})
    prefix = slow.get("X_AVM_DE_GetIPv6Prefix", {})
    link = slow.get("GetCommonLinkProperties", {})
    dns = [
        server
        for result in (
            slow.get("X_AVM_DE_GetDNSServer", {}),
            slow.get("X_AVM_DE_GetIPv6DNSServer", {}),
        )
        for key, value in sorted(result.items())
        if key.startswith(("NewIPv4DNSServer", "NewIPv6DNSServer")) and (server := _address(value))
    ]
    dsl = _dsl(slow.get("X_AVM-DE_GetDSLInfo", {}))
    # the line rate is what the link really syncs at; the layer 1 maximum is in bit/s
    rate_down = dsl.rate_down if dsl else None
    rate_up = dsl.rate_up if dsl else None
    if rate_down is None and (bits := _number(link.get("NewLayer1DownstreamMaxBitRate"))):
        rate_down = bits // 1000
    if rate_up is None and (bits := _number(link.get("NewLayer1UpstreamMaxBitRate"))):
        rate_up = bits // 1000
    layer1_down = _number(link.get("NewLayer1DownstreamMaxBitRate"))
    layer1_up = _number(link.get("NewLayer1UpstreamMaxBitRate"))
    return InternetInfo(
        connected=None
        if status.get("NewConnectionStatus") is None
        else status["NewConnectionStatus"] == "Connected",
        uptime=_number(status.get("NewUptime")),
        last_error=_address(status.get("NewLastConnectionError")),
        access_type=_address(link.get("NewWANAccessType")),
        rate_down=rate_down,
        rate_up=rate_up,
        external_ipv4=_address(slow.get("GetExternalIPAddress", {}).get("NewExternalIPAddress")),
        external_ipv6=_address(ipv6.get("NewExternalIPv6Address")),
        ipv6_prefix=_address(prefix.get("NewIPv6Prefix")),
        ipv6_prefix_length=_number(prefix.get("NewPrefixLength")),
        dns=tuple(dns),
        bytes_sent=_counter(fast, "Sent"),
        bytes_received=_counter(fast, "Received"),
        dsl=dsl,
        linked={"Up": True, "Down": False, "NoCarrier": False}.get(
            link.get("NewPhysicalLinkStatus")
        ),
        dyndns=parse_dyndns(slow.get("GetDDNSInfo", {}), slow.get("GetInfo", {})),
        link_rate_down=None if layer1_down is None else layer1_down // 1000,
        link_rate_up=None if layer1_up is None else layer1_up // 1000,
    )


def parse_device_log(xml_text: str, limit: int = 300) -> list[dict[str, Any]]:
    """The event log of the box as {id, group, date, time, msg}, newest first, at most ``limit``."""
    root = ET.fromstring(xml_text)
    events = []
    for node in root.iter("Event"):
        events.append(
            {
                "id": node.findtext("id") or "",
                "group": node.findtext("group") or "",
                "date": node.findtext("date") or "",
                "time": node.findtext("time") or "",
                "msg": (node.findtext("msg") or "").strip(),
            }
        )
        if len(events) >= limit:
            break
    return events


def parse_capture_interfaces(html: str) -> list[dict[str, str]]:
    """The interfaces the capture page of the box offers: [{"id": "1-lan", "label": "lan"}, ...].

    Every row with a start button is one; its text (without the buttons) is the name the box gives.
    """
    found: dict[str, str] = {}
    for row in re.findall(r"(?is)<tr[^>]*>(?:(?!</tr>).)*?name=.start.(?:(?!</tr>).)*?</tr>", html):
        match = re.search(r"(?i)<button[^>]*name=.start.[^>]*value=.(\d-[0-9A-Za-z_]+)", row)
        if match is None:
            continue
        text = re.sub(r"(?is)<button.*?</button>", " ", row)
        label = re.sub(r"\s+", " ", re.sub(r"(?s)<[^>]+>", " ", text)).strip()
        found.setdefault(match.group(1), label or match.group(1))
    return [{"id": key, "label": label} for key, label in found.items()]
