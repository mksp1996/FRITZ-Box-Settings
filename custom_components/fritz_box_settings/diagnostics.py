"""Diagnostics for the FRITZ!Box network integration."""

from __future__ import annotations

from dataclasses import asdict, replace
from typing import Any

from homeassistant.components.diagnostics import async_redact_data
from homeassistant.const import CONF_HOST, CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant

from .capture import KEY_CAPTURES
from .const import CONF_REPEATER_LOGINS
from .coordinator import FritzNetworkConfigEntry
from .models import Host, MeshTopology, is_private_mac
from .vendor import vendor_of

TO_REDACT_ENTRY = {CONF_HOST, CONF_USERNAME, CONF_PASSWORD, CONF_REPEATER_LOGINS}
# the addresses of the connection and the servers behind it say who and where the user is
TO_REDACT_INTERNET = {"external_ipv4", "external_ipv6", "ipv6_prefix", "dns", "dyndns"}
TO_REDACT_HOST = {"mac", "name", "ip", "hostname", "friendly_name", "mac_list", "model"}


def _ring_buffers(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> dict[str, Any] | None:
    """The state of the ring buffers, without addresses, file names, filters and error texts."""
    box = hass.data.get(KEY_CAPTURES, {}).get(entry.entry_id)
    if box is None:
        return None
    sources = {}
    for number, manager in enumerate(box.family):
        ring = manager.ring
        problem = manager.ring_problem
        sources["box" if manager.source is None else f"repeater_{number}"] = {
            "active": ring is not None,
            "minutes": ring.minutes if ring else None,
            "max_mb": ring.max_bytes // 1048576 if ring else None,
            "filtered": bool(ring and ring.bpf),
            "configured": {k: manager.ring_config[k] for k in ("interface", "minutes", "mb")},
            "problem": problem[0] if problem else None,
            "last_save_cause": (manager.last_save or {}).get("cause"),
        }
    return {
        "sources": sources,
        "trigger": bool(box.ring_trigger["entity"]),
        "failed_captures": [f.get("cause") for f in box.failures],
    }


def _mesh_report(mesh: MeshTopology, hosts: list[Host]) -> dict[str, Any]:
    """The devices of the mesh data beside the host list, without a MAC address or a name.

    Each address becomes a label that is the same wherever it stands, with the place of the host
    entry it belongs to (in "hosts" of this file) and the vendor, so that a report shows why a
    device is not assigned to its access point.
    """
    by_mac = {host.mac: (index, "mac") for index, host in enumerate(hosts)}
    for index, host in enumerate(hosts):
        for mac in host.mac_list:
            by_mac.setdefault(mac.lower(), (index, "mac_list"))
    labels: dict[str, str] = {}

    def address(mac: str | None) -> dict[str, Any] | None:
        if mac is None:
            return None
        index, found_in = by_mac.get(mac, (None, None))
        return {
            "id": labels.setdefault(mac, f"mac-{len(labels) + 1}"),
            "host": index,
            "found_in": found_in,
            "private": is_private_mac(mac),
            "vendor": vendor_of(mac),
        }

    def interfaces(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        return [{**i, "mac": address(i["mac"])} for i in items]

    # the box and the repeaters: how each reaches the box, and all their links, to see why a
    # repeater has no known link
    nodes = []
    for node in mesh.nodes.values():
        uplink = mesh.uplink_of(node)
        nodes.append(
            {
                "role": node.role,
                "model": node.model,
                "firmware": node.firmware,
                "mac": address(node.mac),
                "uplink": None
                if uplink is None
                else {
                    "type": uplink.link_type,
                    "to_master": mesh.master is not None and uplink.ap_uid == mesh.master.uid,
                    "found_by_way": node.mac in mesh.uplinks,
                },
                "interfaces": interfaces(mesh.node_details.get(node.mac, [])),
            }
        )
    clients = [
        {
            **client,
            "mac": address(client["mac"]),
            # a multi-link device is filed under the address of its "STATION_MLD" interface
            "assigned": any(
                mac in mesh.links
                for mac in (
                    client["mac"],
                    *(i["mac"] for i in client["interfaces"] if i["opmode"] == "STATION_MLD"),
                )
            ),
            "interfaces": interfaces(client["interfaces"]),
        }
        for client in mesh.clients
    ]
    return {"nodes": nodes, "clients": clients}


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry
) -> dict[str, Any]:
    coordinator = entry.runtime_data
    mesh = coordinator.data.mesh
    return {
        "entry": async_redact_data(dict(entry.data), TO_REDACT_ENTRY),
        "options": {
            k: v
            for k, v in entry.options.items()
            if k not in ("hidden_macs", "filter_devices", "repeaters")
        },
        "ring_buffer": _ring_buffers(hass, entry),
        "can_write": coordinator.can_write,
        "poll": {
            "interval_seconds": coordinator.update_interval.total_seconds()
            if coordinator.update_interval
            else None,
            "last_fetch_seconds": coordinator.last_fetch_seconds,
            "slowest_fetch_seconds": coordinator.slowest_fetch_seconds,
        },
        "internet": _internet(coordinator),
        "guest_wifi": coordinator.data.guest_wifi,
        # what this box offers and what the integration found of it, for a report of a model
        # that behaves differently; nothing here is read from the box for the download
        "box": {
            "services": _services(coordinator),
            "upnp_enabled": coordinator.upnp_enabled,
            "cpu_temperature_supported": coordinator.cpu_supported,
            "utilization_supported": coordinator.util_supported,
            "uptime_known": coordinator.box_boot is not None,
            "wifi_networks": sorted(coordinator.data.wifi or ()),
            # the repeaters controlled from here, without their addresses
            "repeaters": [
                {
                    "answered": repeater.last_update_success,
                    "login_refused": repeater.login_refused,
                    "own_login": repeater.mac in entry.data.get(CONF_REPEATER_LOGINS, {}),
                    "cpu_temperature_supported": repeater.cpu_supported,
                    "wifi_networks": sorted(repeater.data.wifi) if repeater.data else [],
                }
                for repeater in coordinator.repeaters.values()
            ],
        },
        "firmware": asdict(firmware) if (firmware := coordinator.data.firmware) else None,
        "host_count": len(coordinator.all_hosts),
        "selected_count": len(coordinator.data.hosts),
        "hosts": [
            async_redact_data(asdict(h), TO_REDACT_HOST) for h in coordinator.all_hosts.values()
        ],
        "mesh": None
        if mesh is None
        else {
            "linked_clients": len(mesh.links),
            "fields": mesh.fields,
            **_mesh_report(mesh, list(coordinator.all_hosts.values())),
        },
    }


def _services(coordinator: Any) -> list[str]:
    try:
        return coordinator.client.service_names()
    except Exception:  # noqa: BLE001 - a diagnostic must not fail for a service list
        return []


def _internet(coordinator: Any) -> dict[str, Any] | None:
    """The connection and what happened to it, without the addresses and the line spectrum."""
    info = coordinator.data.internet
    if info is None:
        return None
    dsl = replace(info.dsl, spectrum_down=(), spectrum_up=()) if info.dsl else None
    return {
        **async_redact_data(asdict(replace(info, dsl=dsl)), TO_REDACT_INTERNET),
        "throughput_kbit": coordinator.internet_rate,
        "samples": len(coordinator.internet_samples),
        "events": [e["kind"] for e in coordinator.internet_events],
        "low_margin_since": (
            coordinator.internet_low_margin_since.isoformat()
            if coordinator.internet_low_margin_since
            else None
        ),
    }
