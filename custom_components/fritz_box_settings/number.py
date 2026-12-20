"""How long a ring buffer holds and how much."""

from __future__ import annotations

from homeassistant.components.number import NumberDeviceClass, NumberEntity, NumberMode
from homeassistant.const import UnitOfInformation, UnitOfTime
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .capture import RING_MAX_MB, RING_MAX_MINUTES, RING_MIN_MINUTES
from .const import KEY_RING_MINUTES, KEY_RING_SIZE
from .coordinator import FritzNetworkConfigEntry
from .entity import FritzNetworkRingEntity, async_ring_sources, ring_refusal
from .repeater import RepeaterCoordinator

PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    for key, entity in (
        (KEY_RING_MINUTES, FritzNetworkRingMinutes),
        (KEY_RING_SIZE, FritzNetworkRingSize),
    ):
        async_add_entities(
            entity(hass, entry, source) for source in async_ring_sources(hass, entry, "number", key)
        )


class _RingNumber(FritzNetworkRingEntity, NumberEntity):
    """A number of the settings of a ring buffer; it counts from the next start."""

    _attr_mode = NumberMode.BOX
    _attr_native_step = 1
    _setting: str

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        key: str,
        repeater: RepeaterCoordinator | None,
    ) -> None:
        super().__init__(hass, entry, "number", key, repeater)
        self._enable_on_box()

    @property
    def native_value(self) -> int:
        return self._manager.ring_config[self._setting]

    async def async_set_native_value(self, value: float) -> None:
        try:
            self._manager.async_configure(**{self._setting: int(value)})
        except ValueError as err:
            raise ring_refusal(err) from err


class FritzNetworkRingMinutes(_RingNumber):
    _setting = "minutes"
    _attr_device_class = NumberDeviceClass.DURATION
    _attr_native_unit_of_measurement = UnitOfTime.MINUTES
    _attr_native_min_value = RING_MIN_MINUTES
    _attr_native_max_value = RING_MAX_MINUTES

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, KEY_RING_MINUTES, repeater)


class FritzNetworkRingSize(_RingNumber):
    _setting = "mb"
    _attr_device_class = NumberDeviceClass.DATA_SIZE
    _attr_native_unit_of_measurement = UnitOfInformation.MEGABYTES
    _attr_native_min_value = 1
    _attr_native_max_value = RING_MAX_MB

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, KEY_RING_SIZE, repeater)
