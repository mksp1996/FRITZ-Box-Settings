"""The packet filter of a ring buffer."""

from __future__ import annotations

from homeassistant.components.text import TextEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import KEY_RING_FILTER
from .coordinator import FritzNetworkConfigEntry
from .entity import FritzNetworkRingEntity, async_ring_sources, ring_refusal
from .repeater import RepeaterCoordinator

PARALLEL_UPDATES = 0
# the longest text a state of Home Assistant holds; the panel allows longer filters
MAX_STATE = 255


async def async_setup_entry(
    hass: HomeAssistant,
    entry: FritzNetworkConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    async_add_entities(
        FritzNetworkRingFilter(hass, entry, source)
        for source in async_ring_sources(hass, entry, "text", KEY_RING_FILTER)
    )


class FritzNetworkRingFilter(FritzNetworkRingEntity, TextEntity):
    """The packet filter the box applies to the ring buffer; it counts from the next start.

    A longer filter set in the panel cannot be shown here and is left as it is.
    """

    _attr_native_max = MAX_STATE

    def __init__(
        self,
        hass: HomeAssistant,
        entry: FritzNetworkConfigEntry,
        repeater: RepeaterCoordinator | None = None,
    ) -> None:
        super().__init__(hass, entry, "text", KEY_RING_FILTER, repeater)
        self._enable_on_box()

    @property
    def native_value(self) -> str | None:
        text = self._manager.ring_config["filter"]
        return text if len(text) <= MAX_STATE else None

    @property
    def extra_state_attributes(self) -> dict[str, bool]:
        return {"too_long": len(self._manager.ring_config["filter"]) > MAX_STATE}

    async def async_set_value(self, value: str) -> None:
        try:
            self._manager.async_configure(filter=value)
        except ValueError as err:
            raise ring_refusal(err) from err
