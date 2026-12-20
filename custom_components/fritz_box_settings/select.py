"""Access profile of a client device, and the interface of a ring buffer."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from homeassistant.components.select import SelectEntity
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.event import async_track_time_interval

from .const import DOMAIN, KEY_ACCESS_PROFILE, KEY_RING_INTERFACE
from .coordinator import ACTION_ERRORS, FritzNetworkConfigEntry, FritzNetworkCoordinator
from .entity import (
    FritzNetworkClientEntity,
    FritzNetworkRingEntity,
    async_remove_node_client_entities,
    async_ring_sources,
    async_setup_client_entities,
    is_mesh_node,
    ring_refusal,
)
from .interface_names import interface_name
from .models import Host
from .repeater import RepeaterCoordinator

PARALLEL_UPDATES = 0
# how often the interfaces of what records are read anew for the choice
RING_INTERFACES_EVERY = timedelta(minutes=10)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    async_add_entities(
        FritzNetworkRingInterface(hass, entry, source)
        for source in async_ring_sources(hass, entry, "select", KEY_RING_INTERFACE)
    )
    coordinator = entry.runtime_data
    if not coordinator.can_write or not coordinator.filter_profiles:
        return
    async_remove_node_client_entities(hass, entry, "select", (KEY_ACCESS_PROFILE,))
    async_setup_client_entities(
        entry,
        async_add_entities,
        # the box and the repeaters are no clients: a profile would not mean anything for them
        lambda coordinator, host: (
            []
            if is_mesh_node(coordinator, host)
            else [FritzNetworkAccessProfile(coordinator, host)]
        ),
    )


class FritzNetworkAccessProfile(FritzNetworkClientEntity, SelectEntity):
    """The access profile of the box the device is in, for example "Kids"."""

    _attr_translation_key = KEY_ACCESS_PROFILE
    _attr_entity_registry_enabled_default = False

    def __init__(self, coordinator: FritzNetworkCoordinator, host: Host) -> None:
        super().__init__(coordinator, host, "select", KEY_ACCESS_PROFILE)

    def _names(self) -> dict[str, str]:
        """Profile id -> name shown; a name two profiles share gets the id added."""
        profiles = self.coordinator.filter_profiles
        counts = list(profiles.values())
        return {
            pid: f"{name} ({pid})" if counts.count(name) > 1 else name
            for pid, name in profiles.items()
        }

    @property
    def available(self) -> bool:
        # The box sets the profile by IPv4 address, like the internet access.
        return super().available and bool(self.host and self.host.ip)

    @property
    def options(self) -> list[str]:
        return list(self._names().values())

    @property
    def current_option(self) -> str | None:
        host = self.host
        return self._names().get(host.filter_profile) if host and host.filter_profile else None

    async def async_select_option(self, option: str) -> None:
        host = self.host
        if host is None or not host.ip:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="no_ipv4_address")
        profile_id = next((p for p, name in self._names().items() if name == option), None)
        if profile_id is None:
            raise HomeAssistantError(translation_domain=DOMAIN, translation_key="unknown_profile")
        try:
            await self.coordinator.async_set_filter_profile(host, profile_id)
        except ACTION_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err


class FritzNetworkRingInterface(FritzNetworkRingEntity, SelectEntity):
    """The interface the ring buffer records on: its name and the id the box has for it."""

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, "select", KEY_RING_INTERFACE, repeater)
        self._enable_on_box()
        self._found: list[dict[str, Any]] = []

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            async_track_time_interval(self.hass, self._async_read, RING_INTERFACES_EVERY)
        )
        # not waited for: a slow box must not hold the setup up
        self.hass.async_create_task(self._async_read(), eager_start=False)

    async def _async_read(self, _now: datetime | None = None) -> None:
        self._found = await self.hass.async_add_executor_job(self._manager.interfaces)
        if self.hass is not None and self.platform is not None:
            self._write()

    @callback
    def _write(self) -> None:
        self.async_write_ha_state()

    def _choices(self) -> dict[str, str]:
        """Shown name -> id, in the order of the box; the chosen one is always among them."""
        found = list(self._found)
        current = self._manager.ring_config["interface"]
        if current not in (item["id"] for item in found):
            found.append({"id": current, "label": current})
        language = self.hass.config.language
        choices = {}
        for item in found:
            name = interface_name(item, self._manager.bands.get(item["id"]), language)
            choices[item["id"] if name == item["id"] else f"{name} ({item['id']})"] = item["id"]
        return choices

    @property
    def options(self) -> list[str]:
        return list(self._choices())

    @property
    def current_option(self) -> str | None:
        current = self._manager.ring_config["interface"]
        return next((name for name, ident in self._choices().items() if ident == current), None)

    @property
    def extra_state_attributes(self) -> dict[str, str]:
        return {"interface": self._manager.ring_config["interface"]}

    async def async_select_option(self, option: str) -> None:
        try:
            self._manager.async_configure(interface=self._choices()[option])
        except ValueError as err:
            raise ring_refusal(err) from err
