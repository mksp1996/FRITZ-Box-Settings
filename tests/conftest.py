"""Fixtures: a fake FRITZ!Box client fed with the anonymised captures."""

from __future__ import annotations

from pathlib import Path
import struct
from unittest.mock import patch

from fritzconnection.core.exceptions import FritzActionError
import pytest
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.fritz_box_settings.const import DOMAIN
from custom_components.fritz_box_settings.models import (
    PortRule,
    WifiNetwork,
    parse_hosts,
    parse_mesh,
)

FIXTURES = Path(__file__).parent / "fixtures"

# Fake MACs of the capture: 03 WLAN online, 04 LAN online, 0b LAN online,
# 01 offline, 0d guest offline, 05 the box itself.
WLAN = "02:00:00:00:00:03"
LAN = "02:00:00:00:00:04"
OFFLINE = "02:00:00:00:00:01"
BOX = "02:00:00:00:00:05"
REPEATER = "02:00:00:00:00:0e"


# what a VDSL box answers, shortened and with documentation addresses
INTERNET_FAST = {
    "GetStatusInfo": {
        "NewConnectionStatus": "Connected",
        "NewLastConnectionError": "ERROR_NONE",
        "NewUptime": 65439,
    },
    "GetTotalBytesSent": {"NewTotalBytesSent": 1_000_000},
    "GetTotalBytesReceived": {"NewTotalBytesReceived": 5_000_000},
}
INTERNET_SLOW = {
    "GetCommonLinkProperties": {
        "NewLayer1DownstreamMaxBitRate": 55_020_000,
        "NewLayer1UpstreamMaxBitRate": 11_000_000,
        "NewPhysicalLinkStatus": "Up",
        "NewWANAccessType": "DSL",
    },
    "GetExternalIPAddress": {"NewExternalIPAddress": "203.0.113.7"},
    "X_AVM_DE_GetExternalIPv6Address": {"NewExternalIPv6Address": "2001:db8::1"},
    "X_AVM_DE_GetIPv6Prefix": {"NewIPv6Prefix": "2001:db8:1::", "NewPrefixLength": 56},
    "X_AVM_DE_GetDNSServer": {
        "NewIPv4DNSServer1": "198.51.100.1",
        "NewIPv4DNSServer2": "198.51.100.2",
    },
    "X_AVM_DE_GetIPv6DNSServer": {"NewIPv6DNSServer1": "2001:db8::53"},
    "X_AVM-DE_GetDSLInfo": {
        "NewLinkStatus": "Up",
        "NewModulationType": "VDSL",
        "NewCurrentProfile": "17a",
        "NewDownstreamCurrRate": 56316,
        "NewUpstreamCurrRate": 11260,
        "NewDownstreamMaxRate": 96347,
        "NewUpstreamMaxRate": 34957,
        "NewDownstreamNoiseMargin": 170,
        "NewUpstreamNoiseMargin": 220,
        "NewDownstreamAttenuation": 70,
        "NewUpstreamAttenuation": 70,
        "NewFECErrors": 96,
        "NewCRCErrors": 0,
    },
}


class FakeClient:
    model_name = "FRITZ!Box 7590 AX"
    system_version = "8.25"
    serial_number = "SERIAL1"
    # how long the box has run, as the setup read it; read_uptime asks again
    uptime: int | None = 3 * 3600
    # the CPU temperature the web interface tells (None: the box has no sensor)
    cpu_temperature: int | None = 72
    cpu_error = False
    # the CPU load and the RAM use the energy monitor page tells (None: the box has none)
    utilization: dict[str, int] | None = {"cpu": 12, "ram": 37}
    # the picture of the guest QR code (not a real PNG: the entity passes the bytes on)
    qr = b"\x89PNG-1"

    def __init__(self) -> None:
        self.hosts = parse_hosts((FIXTURES / "hosts.xml").read_text())
        self.mesh = parse_mesh((FIXTURES / "mesh.json").read_text())
        self.writable = True
        self.repeater = False
        self.auto_wol: dict[str, bool] = {}
        self.profiles = {"filtprof1": "Standard", "filtprof2": "Kids"}
        self.calls: list[tuple] = []
        self.internet_reads: list[bool] = []
        self.fail_actions = False
        self.guest_wifi: bool | None = False
        # the other Wi-Fi networks by band, as the box tells them
        self.wifi = {
            "2_4ghz": WifiNetwork(True, "Home", "02:00:00:00:00:a1", "ax"),
            "5ghz": WifiNetwork(True, "Home", "02:00:00:00:00:a2", "ax"),
        }
        self.wifi_reads = 0
        # the port forwardings by key, as the connection service lists them
        self.port_rules = {
            "udp_51820": PortRule(
                "udp_51820", "Wireguard", "UDP", 51820, 51820, "192.0.2.10", "0.0.0.0", 0, False
            ),
            "tcp_5027": PortRule(
                "tcp_5027", "Traccar", "TCP", 5027, 5027, "192.0.2.20", "0.0.0.0", 0, True
            ),
        }
        self.port_reads = 0
        # whether the box passes status information over UPnP (None: it does not say)
        self.upnp: bool | None = True
        self.upnp_reads = 0
        self.ports: list[dict] = []
        self.port_forwardings: list[dict] | None = []
        self.routes: list[dict] = []
        self.routes_ignore = False
        self.routes_new_enabled = False  # as the real box: a new route starts switched off
        self.firmware: dict = {"NewUpgradeAvailable": False}
        self.vpn: dict | None = None
        self.vpn_ignores = False
        self.reservation_result = "saved"
        self.network: dict | None = {
            "mask": "255.255.255.0",
            "gateway": "192.168.178.1",
            "dhcp": True,
            "pool_from": "192.168.178.20",
            "pool_to": "192.168.178.200",
            "reserved": [],
        }
        self.internet_fast: dict = {key: dict(value) for key, value in INTERNET_FAST.items()}
        self.internet_slow: dict = {key: dict(value) for key, value in INTERNET_SLOW.items()}

    def connect(self) -> None:
        return None

    def can_write(self) -> bool:
        return self.writable

    def is_mesh_repeater(self) -> bool:
        return self.repeater

    def get_hosts(self):
        return list(self.hosts)

    def get_internet(self, details: bool):
        self.internet_reads.append(details)
        return self.internet_fast, self.internet_slow if details else {}

    def get_vpn(self) -> dict | None:
        return self.vpn

    def set_vpn(self, uid: str, enabled: bool) -> None:
        self.calls.append(("vpn", uid, enabled))
        if self.fail_actions:
            raise FritzActionError("refused")
        if self.vpn_ignores:
            return
        for entry in self.vpn["data"]["init"]["boxConnections"].values():
            if entry["uid"] == uid:
                entry["active"] = enabled

    def get_network(self) -> dict | None:
        return self.network

    def set_address_range(self, first: str, last: str) -> None:
        self.calls.append(("pool", first, last))
        if self.fail_actions:
            raise FritzActionError("refused")
        self.network = {**self.network, "pool_from": first, "pool_to": last}

    def set_box_reservation(self, mac: str, expected_ip: str, ip: str, fixed: bool) -> str:
        self.calls.append(("reservation", mac, expected_ip, ip, fixed))
        return self.reservation_result

    def get_ip_reservations(self, macs: list[str], max_age: float = 600, limit=None) -> dict:
        return {mac: {"fixed": mac == BOX, "editable": True} for mac in macs}

    def capture(self, interface, path, seconds, max_bytes, stop, progress, sink=None) -> str:
        self.calls.append(("capture", interface, seconds))
        if self.fail_actions:
            raise ValueError("the box sent no data")
        if sink is not None:
            # a stream that goes on until it is stopped: the header, then packets in odd pieces
            stream = b"\xd4\xc3\xb2\xa1\x02\x00\x04\x00" + b"\0" * 8 + b"\xff\xff\0\0\x01\0\0\0"
            for n in range(3):
                frame = bytes([n]) * 60
                stream += struct.pack("<IIII", 100 + n, 0, 60, 60) + frame
            sink(stream[:30])
            sink(stream[30:])
            stop.wait(10)
            return "stopped"
        path.write_bytes(
            b"\xd4\xc3\xb2\xa1\x02\x00\x04\x00" + b"\0" * 8 + b"\xff\xff\0\0\x01\0\0\0"
        )
        progress(24)
        return "time"

    def get_device_log(self, group=None) -> list[dict]:
        events = [
            {
                "id": "1",
                "group": "net",
                "date": "04.11.26",
                "time": "10:00:01",
                "msg": "Internet connection established",
            },
            {
                "id": "2",
                "group": "wlan",
                "date": "04.11.26",
                "time": "09:00:00",
                "msg": "WLAN device logged in",
            },
        ]
        return [e for e in events if group in (None, e["group"])]

    def get_capture_interfaces(self) -> list[dict]:
        return [
            {"id": "2-1", "label": "1. Internetverbindung"},
            {"id": "1-lan", "label": "lan"},
            {"id": "1-traceDH0", "label": "traceDH0"},
            {"id": "1-vap0", "label": "vap0"},
            {"id": "3-17", "label": "Schnittstelle 0 ('internet')"},
            {"id": "4-128", "label": "unbekannt"},
        ]

    def get_port_mappings(self) -> list[dict]:
        return [dict(p) for p in self.ports]

    def get_port_forwardings(self) -> list[dict] | None:
        return None if self.port_forwardings is None else [dict(p) for p in self.port_forwardings]

    def get_routes(self) -> list[dict]:
        return [dict(r) for r in self.routes]

    def set_route_enabled(self, route: dict, enabled: bool) -> None:
        self.calls.append(("route", route["destination"], route["mask"], enabled))
        if self.fail_actions:
            raise FritzActionError("refused")
        if self.routes_ignore:
            return
        for entry in self.routes:
            if (entry["destination"], entry["mask"], entry["source"]) == (
                route["destination"],
                route["mask"],
                route["source"],
            ):
                entry["enabled"] = enabled

    def add_route(self, network, gateway, metric, interface="LanHostConfigManagement1") -> None:
        self.calls.append(("route-add", str(network), str(gateway), metric, interface))
        if self.fail_actions:
            raise FritzActionError("refused")
        if self.routes_ignore:
            return
        self.routes.append(
            {
                "network": str(network),
                "destination": str(network.network_address),
                "mask": str(network.netmask),
                "source": "0.0.0.0",
                "source_mask": "0.0.0.0",
                "gateway": str(gateway),
                "interface": interface,
                "metric": metric,
                "enabled": self.routes_new_enabled,
            }
        )

    def delete_route(self, route: dict) -> None:
        self.calls.append(("route-delete", route["network"]))
        if self.fail_actions:
            raise FritzActionError("refused")
        if self.routes_ignore:
            return
        self.routes = [r for r in self.routes if r["network"] != route["network"]]

    def get_firmware(self) -> dict:
        return dict(self.firmware)

    def get_wifi_networks(self) -> dict:
        self.wifi_reads += 1
        return dict(self.wifi)

    def set_wifi_enabled(self, key: str, enabled: bool) -> None:
        self.calls.append(("wifi", key, enabled))
        if self.fail_actions:
            raise FritzActionError("refused")
        # the box shows it with a delay, like the guest network: the next read says the old value

    def get_guest_wifi_secret(self) -> dict | None:
        self.calls.append(("guest_secret",))
        if self.guest_wifi is None:
            return None
        return {"ssid": "Gast", "security": "WPA", "password": "geheim 123"}

    def get_guest_wifi_info(self) -> dict | None:
        if self.guest_wifi is None:
            return None
        return {"enabled": self.guest_wifi, "ssid": "Gast"}

    def get_guest_wifi_qr(self) -> bytes | None:
        self.calls.append(("guest_qr",))
        if self.fail_actions:
            raise FritzActionError("refused")
        return None if self.guest_wifi is None else self.qr

    def set_guest_wifi_password(self, password: str | None = None, length: int = 12) -> str:
        self.calls.append(("guest_password", password, length))
        if self.fail_actions:
            raise FritzActionError("refused")
        return password or "x" * length

    def get_guest_wifi(self) -> bool | None:
        return self.guest_wifi

    def set_guest_wifi(self, enabled: bool) -> None:
        self.calls.append(("guest_wifi", enabled))
        if self.fail_actions:
            raise FritzActionError("refused")
        # the box shows it with a delay: the next read still says the old value
        self.guest_wifi_next = enabled

    def reconnect(self) -> None:
        self.calls.append(("reconnect",))
        if self.fail_actions:
            raise FritzActionError("refused")

    def get_port_rules(self) -> dict:
        self.port_reads += 1
        return dict(self.port_rules)

    def set_port_rule_enabled(self, key: str, enabled: bool) -> None:
        self.calls.append(("port", key, enabled))
        if self.fail_actions:
            raise FritzActionError("refused")
        # the box shows it with a delay: the next read still says the old value

    def get_upnp_enabled(self) -> bool | None:
        self.upnp_reads += 1
        return self.upnp

    def service_names(self) -> list[str]:
        return ["DeviceInfo1", "WLANConfiguration1"]

    def get_cpu_temperature(self) -> int | None:
        self.calls.append(("cpu_temperature",))
        if self.cpu_error:
            raise OSError("no answer")
        return self.cpu_temperature

    def get_utilization_history(self) -> dict[str, list[int | None]] | None:
        self.calls.append(("utilization_history",))
        if self.cpu_error:
            raise OSError("no answer")
        if self.utilization is None:
            return None
        return {
            "cpu": [10, 20, self.utilization["cpu"]],
            "temp": [70, 71, self.cpu_temperature or 72],
            "ram": [30, self.utilization["ram"]],
        }

    def get_utilization(self) -> dict[str, int] | None:
        self.calls.append(("utilization",))
        if self.cpu_error:
            raise OSError("no answer")
        return self.utilization

    def read_uptime(self) -> int | None:
        self.calls.append(("read_uptime",))
        return self.uptime

    def install_firmware(self) -> None:
        self.calls.append(("install_firmware",))
        if self.fail_actions:
            raise FritzActionError("refused")

    def reboot(self) -> None:
        self.calls.append(("reboot",))
        if self.fail_actions:
            raise FritzActionError("refused")

    def get_host_ip(self, mac: str) -> str | None:
        return next((h.ip for h in self.hosts if h.mac == mac), None)

    def get_mesh(self):
        return self.mesh

    def set_internet_access(self, ip: str, allowed: bool) -> None:
        self.calls.append(("internet", ip, allowed))

    def wake_on_lan(self, mac: str) -> None:
        self.calls.append(("wol", mac))

    def get_auto_wol(self, mac: str) -> bool:
        return self.auto_wol.get(mac, False)

    def set_auto_wol(self, mac: str, enabled: bool) -> None:
        self.auto_wol[mac] = enabled
        self.calls.append(("auto_wol", mac, enabled))

    def set_priority(self, ip: str, enabled: bool) -> None:
        self.calls.append(("priority", ip, enabled))

    def set_friendly_name(self, mac: str, name: str) -> None:
        self.calls.append(("name", mac, name))

    def get_filter_profiles(self) -> dict[str, str]:
        return dict(self.profiles)

    def set_filter_profile(self, ip: str, profile_id: str) -> None:
        self.calls.append(("profile", ip, profile_id))


@pytest.fixture(autouse=True)
def _enable_custom_integrations(enable_custom_integrations):
    return


@pytest.fixture
def fake_client():
    client = FakeClient()
    with (
        patch("custom_components.fritz_box_settings.FritzNetworkClient", return_value=client),
        patch(
            "custom_components.fritz_box_settings.config_flow.FritzNetworkClient",
            return_value=client,
        ),
    ):
        yield client


@pytest.fixture
def entry(hass) -> MockConfigEntry:
    config_entry = MockConfigEntry(
        domain=DOMAIN,
        unique_id="SERIAL1",
        title="FRITZ!Box 7590 AX",
        data={"host": "192.168.178.1", "username": "user", "password": "secret"},
    )
    config_entry.add_to_hass(hass)
    return config_entry
