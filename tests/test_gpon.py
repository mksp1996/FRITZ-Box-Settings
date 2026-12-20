"""Tests for the optional FRITZ!Box WANFiber / GPON data mapping."""

from custom_components.fritz_box_settings.gpon_coordinator import (
    FIELD_MAP,
    _local,
    _percent,
)


def test_wanfiber_field_map_contains_optical_and_gpon_values():
    assert FIELD_MAP["NewOpticalSignalLevel"] == "rx_power"
    assert FIELD_MAP["NewTransmitOpticalLevel"] == "tx_power"
    assert FIELD_MAP["NewGPONSerial"] == "gpon_serial"
    assert FIELD_MAP["NewONUId"] == "onu_id"
    assert FIELD_MAP["NewResyncs"] == "resyncs"


def test_local_removes_xml_namespace():
    assert _local("{urn:avm}NewFiberMode") == "NewFiberMode"


def test_percent_normalizes_fritz_os_hundredths():
    assert _percent(1.3) == 1.3
    assert _percent(130) == 1.3
