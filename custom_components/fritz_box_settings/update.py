"""The firmware of the box: whether a newer one is on offer."""

from __future__ import annotations

from typing import Any

from homeassistant.components.update import UpdateEntity, UpdateEntityFeature
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.update_coordinator import CoordinatorEntity, UpdateFailed

from .const import DOMAIN, KEY_FIRMWARE
from .coordinator import ACTION_ERRORS, FritzNetworkConfigEntry, FritzNetworkCoordinator
from .entity import FritzNetworkRepeaterEntity
from .repeater import RepeaterCoordinator

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """The entity, once the box has answered about its firmware (some models never do)."""
    coordinator = entry.runtime_data
    added = False

    @callback
    def _add() -> None:
        nonlocal added
        if added or coordinator.data.firmware is None:
            return
        added = True
        async_add_entities([FritzNetworkFirmware(coordinator)])

    _add()
    entry.async_on_unload(coordinator.async_add_listener(_add))
    async_add_entities(
        FritzNetworkRepeaterFirmware(repeater) for repeater in coordinator.repeaters.values()
    )


class FritzNetworkFirmware(CoordinatorEntity[FritzNetworkCoordinator], UpdateEntity):
    """Shows a new firmware and, with the right to change settings, lets the box install it."""

    _attr_has_entity_name = True
    _attr_translation_key = KEY_FIRMWARE

    def __init__(self, coordinator: FritzNetworkCoordinator) -> None:
        super().__init__(coordinator)
        self._attr_unique_id = f"{coordinator.serial}_{KEY_FIRMWARE}"
        self.entity_id = f"update.fritz_network_{KEY_FIRMWARE}"
        self._attr_device_info = DeviceInfo(identifiers={(DOMAIN, coordinator.serial)})
        if coordinator.can_write:
            self._attr_supported_features = UpdateEntityFeature.INSTALL

    @property
    def installed_version(self) -> str | None:
        return self.coordinator.installed_firmware

    @property
    def latest_version(self) -> str | None:
        firmware = self.coordinator.data.firmware
        if firmware is not None and firmware.update_available and firmware.version:
            return firmware.version
        return self.installed_version

    @property
    def release_url(self) -> str | None:
        firmware = self.coordinator.data.firmware
        return firmware.info_url if firmware and firmware.update_available else None

    async def async_install(self, version: str | None, backup: bool, **kwargs: Any) -> None:
        """Start the installation; the box restarts, so the next polls fail for a few minutes."""
        try:
            await self.coordinator.async_install_firmware()
        except ACTION_ERRORS as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err


class FritzNetworkRepeaterFirmware(FritzNetworkRepeaterEntity, UpdateEntity):
    """The firmware of a repeater controlled from here: the offer, and the install button."""

    _attr_translation_key = KEY_FIRMWARE
    _attr_supported_features = UpdateEntityFeature.INSTALL

    def __init__(self, coordinator: RepeaterCoordinator) -> None:
        super().__init__(coordinator, "update", KEY_FIRMWARE)

    @property
    def installed_version(self) -> str | None:
        node = self.coordinator.node
        return node.firmware if node else None

    @property
    def latest_version(self) -> str | None:
        data = self.coordinator.data
        firmware = data.firmware if data else None
        if firmware is not None and firmware.update_available and firmware.version:
            return firmware.version
        return self.installed_version

    @property
    def release_url(self) -> str | None:
        data = self.coordinator.data
        firmware = data.firmware if data else None
        return firmware.info_url if firmware and firmware.update_available else None

    async def async_install(self, version: str | None, backup: bool, **kwargs: Any) -> None:
        try:
            await self.coordinator.async_install_firmware()
        except (*ACTION_ERRORS, UpdateFailed) as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="action_failed",
                translation_placeholders={"error": str(err)},
            ) from err
