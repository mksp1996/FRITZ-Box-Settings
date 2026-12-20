"""The FRITZ!Box network integration: the devices of the home network, by MAC address."""

from __future__ import annotations

from datetime import timedelta
from functools import partial
import logging
from pathlib import Path
import shutil

from fritzconnection.core.exceptions import (
    FritzAuthorizationError,
    FritzConnectionException,
    FritzSecurityError,
)
from homeassistant.const import (
    CONF_HOST,
    CONF_PASSWORD,
    CONF_PORT,
    CONF_USERNAME,
    Platform,
)
from homeassistant.core import HassJob, HomeAssistant, callback
from homeassistant.exceptions import ConfigEntryAuthFailed, ConfigEntryNotReady
from homeassistant.helpers import (
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC, DeviceEntry
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_call_later, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.helpers.typing import ConfigType

from .addresses import AddressNotes
from .api import FritzNetworkClient
from .capture import (
    DIR_NAME,
    KEY_CAPTURES,
    OLD_RING_OPTIONS,
    CaptureDownloadView,
    CaptureManager,
    async_move_ring_options,
    async_resume_ring,
    async_setup_ring,
)
from .connection_check import box_port
from .const import (
    CONF_ENABLE_GPON,
    CONF_HIDDEN_MACS,
    CONF_REPEATER_LOGINS,
    CONF_STALE_REPAIR,
    CONF_USE_TLS,
    CONF_VERIFY_TLS,
    DEFAULT_STALE_REPAIR,
    DOMAIN,
    KEY_RING_BUFFER,
    KEY_RING_SAVE,
    options_reload_signal,
    vpn_identifier,
)
from .coordinator import FritzNetworkConfigEntry, FritzNetworkCoordinator
from .gpon_coordinator import GponCoordinator
from .history import DeviceHistory
from .latency import LatencyMonitor
from .models import client_uid, legacy_client_uid
from .panel import async_drop_panel, async_ensure_panel, async_serve_frontend
from .repairs import (
    async_remove_internet_issues,
    async_remove_mesh_issue,
    async_remove_stale_issue,
    async_remove_upnp_issue,
    async_update_internet_issues,
    async_update_mesh_issue,
    async_update_stale_issue,
    async_update_upnp_issue,
)
from .repeater import RepeaterCoordinator, async_remove_repeater_issues, repeater_macs
from .services import async_register as async_register_services
from .utilization import UtilizationMonitor
from .vendor import async_load as async_load_vendors
from .websocket_api import async_register as async_register_websocket

_LOGGER = logging.getLogger(__name__)

PLATFORMS: list[Platform] = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.DEVICE_TRACKER,
    Platform.IMAGE,
    Platform.NUMBER,
    Platform.SELECT,
    Platform.SENSOR,
    Platform.SWITCH,
    Platform.TEXT,
    Platform.UPDATE,
]

ISSUE_MISSING_RIGHTS = "missing_rights"

STALE_CHECK_INTERVAL = timedelta(hours=1)
STALE_FIRST_CHECK_SECONDS = 60

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Register what is shared by all entries: the topology command and card."""
    async_register_websocket(hass)
    async_register_services(hass)
    await async_serve_frontend(hass)
    if getattr(hass, "http", None) is not None:
        hass.http.register_view(CaptureDownloadView())
    return True


async def async_migrate_entry(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> bool:
    """Bring an entry of an earlier version up to date.

    1.3: the ring buffer settings leave the options for the storage of the captures. Where they
    cannot be kept there, the options stay as they are and the entry is not set up.
    """
    if entry.version > 1:
        return False  # made by a later version with another layout
    if entry.minor_version < 3:
        options = dict(entry.options)
        old = {key: options.pop(key) for key in OLD_RING_OPTIONS if key in options}
        if old and not await async_move_ring_options(hass, entry.entry_id, old):
            _LOGGER.error(
                "The ring buffer settings of %s could not be stored; they stay in the options",
                entry.title,
            )
            return False
        hass.config_entries.async_update_entry(entry, options=options, minor_version=3)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> bool:
    """Set up FRITZ!Box network from a config entry."""
    client = FritzNetworkClient(
        host=entry.data[CONF_HOST],
        port=entry.data.get(CONF_PORT),
        username=entry.data[CONF_USERNAME],
        password=entry.data[CONF_PASSWORD],
        use_tls=entry.data.get(CONF_USE_TLS, False),
        verify_tls=entry.data.get(CONF_VERIFY_TLS, False),
    )

    def _connect() -> tuple[str | None, bool]:
        client.connect()
        return client.serial_number, client.can_write()

    try:
        serial, can_write = await hass.async_add_executor_job(_connect)
    except (FritzAuthorizationError, FritzSecurityError) as err:
        raise ConfigEntryAuthFailed(str(err)) from err
    except (FritzConnectionException, OSError) as err:
        raise ConfigEntryNotReady(
            f"Connection to the FRITZ!Box {entry.data[CONF_HOST]} failed: {err}"
        ) from err

    serial = serial or entry.unique_id or entry.data[CONF_HOST]
    _update_rights_issue(hass, entry, can_write)

    box = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, serial)},
        name=entry.title,
        manufacturer="AVM",
        model=client.model_name,
        sw_version=client.system_version,
        serial_number=serial,
        configuration_url=f"http://{entry.data[CONF_HOST]}",
    )

    # the list comes from disk and costs nothing; the panel shows vendors whatever the option says
    await async_load_vendors()

    history = await DeviceHistory.async_load(hass, entry.entry_id)
    coordinator = FritzNetworkCoordinator(hass, entry, client, serial, can_write, box.id, history)
    await coordinator.async_load_nodes()
    await coordinator.async_config_entry_first_refresh()
    coordinator.addresses = await AddressNotes.async_load(hass, entry.entry_id)
    coordinator.latency = await LatencyMonitor.async_load(
        hass, entry.entry_id, entry.data[CONF_HOST], box_port(entry.data)
    )
    coordinator.utilization_history = await UtilizationMonitor.async_load(
        hass, entry.entry_id, client
    )
    entry.runtime_data = coordinator

    # GPON telemetry is opt-in: many FRITZ!Box models do not expose WANFiber,
    # and probing it during every setup would create needless network traffic.
    if entry.options.get(CONF_ENABLE_GPON, False):
        gpon_coordinator = GponCoordinator(hass, entry)
        coordinator.gpon = gpon_coordinator
        try:
            await gpon_coordinator.async_refresh()
        except Exception:  # noqa: BLE001
            _LOGGER.warning(
                "GPON-Telemetrie konnte beim Start nicht gelesen werden.", exc_info=True
            )
    captures = await CaptureManager.async_load(hass, entry.entry_id, client)
    hass.data.setdefault(KEY_CAPTURES, {})[entry.entry_id] = captures
    entry.async_on_unload(captures.async_flush)
    entry.async_on_unload(partial(_drop_capture, hass, entry))

    async def _on_shutdown() -> None:
        # Home Assistant does not unload the entries when it stops: end a capture that still
        # reads from the box, or its executor thread is still running at shutdown. A shutdown job
        # runs before the background tasks are cancelled, so a ring buffer can be saved whole
        await _drop_capture(hass, entry, "shutdown")

    entry.async_on_unload(
        hass.async_add_shutdown_job(HassJob(_on_shutdown, f"{DOMAIN}_end_captures"))
    )

    def host_info(mac: str) -> tuple[tuple[str, ...], str | None]:
        host = coordinator.all_hosts.get(mac)
        return ((host.ip,) if host and host.ip else ()), host.name if host else None

    captures.host_info = host_info
    async_setup_ring(hass, entry, captures)
    entry.async_on_unload(history.async_flush)
    entry.async_on_unload(coordinator.addresses.async_flush)
    entry.async_on_unload(coordinator.latency.async_flush)
    entry.async_on_unload(coordinator.utilization_history.async_flush)
    entry.async_on_unload(entry.add_update_listener(_async_update_listener))
    entry.async_on_unload(
        coordinator.async_add_listener(lambda: async_update_internet_issues(hass, entry))
    )
    entry.async_on_unload(lambda: async_remove_internet_issues(hass, entry))
    entry.async_on_unload(
        coordinator.async_add_listener(lambda: async_update_mesh_issue(hass, entry))
    )
    entry.async_on_unload(lambda: async_remove_mesh_issue(hass, entry))
    entry.async_on_unload(
        coordinator.async_add_listener(lambda: async_update_upnp_issue(hass, entry))
    )
    entry.async_on_unload(lambda: async_remove_upnp_issue(hass, entry))
    captures.forget_other_repeaters(set(repeater_macs(entry)))
    _async_forget_repeater_logins(hass, entry)
    coordinator.logins_snapshot = dict(entry.data.get(CONF_REPEATER_LOGINS, {}))
    async_remove_repeater_issues(hass, entry.entry_id, repeater_macs(entry) if can_write else ())
    if can_write:
        # the repeaters the user chose to control: each asks its own repeater, slowly, on its own
        for mac in repeater_macs(entry):
            repeater = RepeaterCoordinator(hass, entry, coordinator, mac)
            coordinator.repeaters[mac] = repeater
            recorder = captures.add_repeater(
                mac,
                partial(getattr, repeater, "client"),
                partial(getattr, repeater, "device_name"),
                partial(getattr, repeater, "login_refused"),
            )
            repeater.on_login_change = recorder.login_changed
            captures.pending.add(mac)
    await _async_migrate_client_unique_ids(hass, entry, serial)
    _async_enable_ring_entities(hass, entry, serial)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_ensure_panel(hass)
    for repeater in coordinator.repeaters.values():
        entry.async_create_background_task(
            hass,
            _async_first_repeater_poll(hass, entry, captures, repeater),
            f"fritz_box_settings_repeater_{repeater.mac}",
        )
    # the first poll left out what the web interface of the box tells; read it now, not 30 s later
    entry.async_create_task(hass, coordinator.async_refresh(), "fritz_box_settings_second_poll")
    _setup_stale_check(hass, entry)
    return True


@callback
def _async_forget_repeater_logins(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> None:
    """Drop the stored logins of repeaters that are not controlled from here any more."""
    logins = entry.data.get(CONF_REPEATER_LOGINS, {})
    kept = {mac: login for mac, login in logins.items() if mac in repeater_macs(entry)}
    if kept != logins:
        data = {**entry.data, CONF_REPEATER_LOGINS: kept}
        hass.config_entries.async_update_entry(entry, data=data)


@callback
def _async_enable_ring_entities(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry, serial: str
) -> None:
    """Enable the switch and the button of the ring buffer of the box where earlier versions
    created them disabled. What the user disabled stays disabled."""
    registry = er.async_get(hass)
    wanted = {f"{serial}_{KEY_RING_BUFFER}", f"{serial}_{KEY_RING_SAVE}"}
    for item in er.async_entries_for_config_entry(registry, entry.entry_id):
        if item.unique_id in wanted and item.disabled_by is er.RegistryEntryDisabler.INTEGRATION:
            registry.async_update_entity(item.entity_id, disabled_by=None)


async def _async_migrate_client_unique_ids(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry, serial: str
) -> None:
    """Give the entities of devices the box in their unique id.

    They were "<mac>" and "<mac>_<key>", so a device that two boxes know could be set up for one
    box only. Entities of the box itself start with its serial number and stay as they are.
    """

    @callback
    def _renamed(registry_entry: er.RegistryEntry) -> dict[str, str] | None:
        if (parts := legacy_client_uid(registry_entry.unique_id)) is None:
            return None
        mac, key = parts
        new = client_uid(serial, mac, key)
        if er.async_get(hass).async_get_entity_id(registry_entry.domain, DOMAIN, new):
            return None  # already there: leave the old one for the user to remove
        return {"new_unique_id": new}

    await er.async_migrate_entries(hass, entry.entry_id, _renamed)


async def _async_first_repeater_poll(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    captures: CaptureManager,
    repeater: RepeaterCoordinator,
) -> None:
    """Ask a repeater for the first time; its ring buffer comes up then, when it can log in."""
    await repeater.async_refresh()
    if hass.data.get(KEY_CAPTURES, {}).get(entry.entry_id) is captures:  # not unloaded
        async_resume_ring(captures.repeaters[repeater.mac])
        captures.repeater_ring_settled(repeater.mac)


async def _drop_capture(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry, cause: str = "unload"
) -> None:
    """End a capture that still runs when the box is unloaded or Home Assistant stops.

    The ring buffers are saved first, unless the options say to drop them.
    """
    if manager := hass.data.get(KEY_CAPTURES, {}).pop(entry.entry_id, None):
        manager.stop()
        for repeater in manager.repeaters.values():
            repeater.stop()
        if manager.save_on_end:
            await manager.async_stop_rings(cause)
        else:
            for member in manager.family:
                member.ring_stop()


def _setup_stale_check(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> None:
    """Look for long-offline devices now and then, if the option is on.

    The first look comes a minute after the start: the times they were last online
    are restored by the sensors, which are only there once the platforms are set up.
    """
    if not entry.options.get(CONF_STALE_REPAIR, DEFAULT_STALE_REPAIR):
        async_remove_stale_issue(hass, entry)
        return

    async def _check(now: object = None) -> None:
        await async_update_stale_issue(hass, entry)

    entry.async_on_unload(async_track_time_interval(hass, _check, STALE_CHECK_INTERVAL))
    entry.async_on_unload(async_call_later(hass, STALE_FIRST_CHECK_SECONDS, _check))


def _update_rights_issue(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry, can_write: bool
) -> None:
    issue_id = f"{ISSUE_MISSING_RIGHTS}_{entry.entry_id}"
    if can_write:
        ir.async_delete_issue(hass, DOMAIN, issue_id)
        return
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key=ISSUE_MISSING_RIGHTS,
        translation_placeholders={"user": entry.data[CONF_USERNAME]},
    )


async def _async_update_listener(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> None:
    """Reload the entry when its options or the logins of its repeaters change.

    Deleting a device by hand only adds it to the hidden list. That needs no
    reload, and a reload racing with the removal in the device registry would
    make the removal fail.
    """
    coordinator = entry.runtime_data
    old, new = coordinator.options_snapshot, dict(entry.options)
    old_hidden, new_hidden = set(old.get(CONF_HIDDEN_MACS, [])), set(new.get(CONF_HIDDEN_MACS, []))
    old.pop(CONF_HIDDEN_MACS, None)
    new_without_hidden = {k: v for k, v in new.items() if k != CONF_HIDDEN_MACS}
    same_logins = coordinator.logins_snapshot == entry.data.get(CONF_REPEATER_LOGINS, {})
    if old == new_without_hidden and old_hidden <= new_hidden and same_logins:
        coordinator.options_snapshot = new
        return
    await hass.config_entries.async_reload(entry.entry_id)


async def async_unload_entry(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> bool:
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded:
        # the panel is told: its subscription belongs to the coordinator that goes,
        # whatever the reason (options, reload by hand, reauth, reconfigure)
        async_dispatcher_send(hass, options_reload_signal(entry.entry_id))
    if unloaded and not any(
        e.entry_id != entry.entry_id for e in hass.config_entries.async_loaded_entries(DOMAIN)
    ):
        async_drop_panel(hass)
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: FritzNetworkConfigEntry) -> None:
    """Delete what the integration kept for the box: histories, address notes and captures."""
    async_remove_repeater_issues(hass, entry.entry_id)
    for name in (
        "history",
        "latency",
        "utilization",
        "addresses",
        "capture",
        "core_migration",
        "mesh",
    ):
        await Store(hass, 1, f"{DOMAIN}.{name}.{entry.entry_id}").async_remove()
    captures = Path(hass.config.path(DIR_NAME)) / entry.entry_id
    await hass.async_add_executor_job(shutil.rmtree, captures, True)


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: FritzNetworkConfigEntry, device_entry: DeviceEntry
) -> bool:
    """Allow deleting a client device by hand.

    Refused for the box and for devices that are online right now: they would
    be back with the next poll. A removed device is put on the hidden list, the
    box keeps offline devices forever and would bring it back otherwise.
    """
    coordinator = entry.runtime_data
    if (DOMAIN, coordinator.serial) in device_entry.identifiers:
        return False
    if (DOMAIN, vpn_identifier(coordinator.serial)) in device_entry.identifiers:
        # the WireGuard device goes with its connections: while the box lists one it would be back
        return not coordinator.data.vpn
    mesh = coordinator.data.mesh
    if mesh and any((DOMAIN, n.mac) in device_entry.identifiers for n in mesh.nodes.values()):
        return False
    mac = next((m for kind, m in device_entry.connections if kind == CONNECTION_NETWORK_MAC), None)
    if mac is None:
        return True
    host = coordinator.all_hosts.get(mac)
    if host is not None and host.active:
        return False
    hidden = list(entry.options.get(CONF_HIDDEN_MACS, []))
    if mac not in hidden:
        hidden.append(mac)
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_HIDDEN_MACS: hidden}
        )
    return True
