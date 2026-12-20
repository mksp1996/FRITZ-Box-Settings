"""GPON and SFP telemetry read from the FRITZ!Box WANFiber TR-064 service."""

from __future__ import annotations

import asyncio
import logging
from datetime import timedelta
from urllib.parse import urljoin
from xml.etree import ElementTree as ET

import aiohttp
from homeassistant.const import CONF_HOST, CONF_PASSWORD, CONF_PORT, CONF_USERNAME
from homeassistant.core import HomeAssistant
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)
SOAP_ENV = "http://schemas.xmlsoap.org/soap/envelope/"
DEFAULT_TR064_PORT = 49000
POLL_SECONDS = 60

FIELD_MAP = {
    "NewOpticalSignalLevel": "rx_power",
    "NewTransmitOpticalLevel": "tx_power",
    "NewLowerOpticalThreshold": "rx_power_min",
    "NewUpperOpticalThreshold": "rx_power_max",
    "NewLowerTransmitPowerThreshold": "tx_power_min",
    "NewUpperTransmitPowerThreshold": "tx_power_max",
    "NewFiberMode": "fiber_mode",
    "NewSFPVendor": "module_manufacturer",
    "NewSFPType": "module_type",
    "NewSFPTYPE": "module_type",
    "NewSFPSerialNumber": "module_serial_number",
    "NewTXWaveLength": "tx_wavelength",
    "NewTXWavelength": "tx_wavelength",
    "NewRXWaveLength": "rx_wavelength",
    "NewRXWavelength": "rx_wavelength",
    "NewGPONSerial": "gpon_serial",
    "NewONUId": "onu_id",
    "NewUNIType": "uni_type",
    "NewGEMPortCount": "gem_port_count",
    "NewPONID": "pon_id",
    "NewPONId": "pon_id",
    "NewPLOAMStatus": "ploam_status",
    "NewEqualizationDelay": "equalization_delay",
    "NewGEMPortsUpstream": "gem_ports_upstream",
    "NewGEMPortsDownstream": "gem_ports_downstream",
    "NewOMCIPacketsUpstream": "omci_packets_upstream",
    "NewOMCIPacketsDownstream": "omci_packets_downstream",
    "NewFECUpstream": "fec_upstream",
    "NewFECDownstream": "fec_downstream",
    "NewPONEncryptionUpstream": "pon_encryption_upstream",
    "NewPONEncryptionDownstream": "pon_encryption_downstream",
    "NewBytesSent": "bytes_sent",
    "NewBytesReceived": "bytes_received",
    "NewPacketsSent": "packets_sent",
    "NewPacketsReceived": "packets_received",
    "NewPacketErrorsSent": "packet_errors_sent",
    "NewPacketErrorsReceived": "packet_errors_received",
    "NewPacketsMulticast": "packets_multicast",
    "NewConnectionRateDown": "connection_rate_down",
    "NewConnectionRateUp": "connection_rate_up",
    "NewBestTrainState": "best_train_state",
    "NewResyncs": "resyncs",
    "NewMinutesInShowtime": "minutes_in_showtime",
}


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


class GponCoordinator(DataUpdateCoordinator[dict]):
    """Poll WANFiber separately so missing GPON support cannot break the main integration."""

    def __init__(self, hass: HomeAssistant, entry) -> None:
        self.host = entry.data[CONF_HOST]
        self.username = entry.data[CONF_USERNAME]
        self.password = entry.data[CONF_PASSWORD]
        self.use_tls = entry.data.get("use_tls", False)
        self.verify_tls = entry.data.get("verify_tls", False)
        self.port = entry.data.get(CONF_PORT) or (49443 if self.use_tls else DEFAULT_TR064_PORT)
        self.base_url = f"{'https' if self.use_tls else 'http'}://{self.host}:{self.port}/"
        self._service_type: str | None = None
        self._control_url: str | None = None
        self._timeout = aiohttp.ClientTimeout(total=15)
        super().__init__(
            hass,
            _LOGGER,
            name=f"{DOMAIN} GPON",
            update_interval=timedelta(seconds=POLL_SECONDS),
        )

    async def _session(self):
        kwargs = {"timeout": self._timeout}
        if self.use_tls and not self.verify_tls:
            kwargs["connector"] = aiohttp.TCPConnector(ssl=False)
        try:
            kwargs["middlewares"] = [aiohttp.DigestAuthMiddleware(self.username, self.password)]
            return aiohttp.ClientSession(**kwargs)
        except (AttributeError, TypeError):
            kwargs.pop("middlewares", None)
            kwargs["auth"] = aiohttp.BasicAuth(self.username, self.password)
            return aiohttp.ClientSession(**kwargs)

    async def _discover(self, session: aiohttp.ClientSession) -> None:
        async with session.get(urljoin(self.base_url, "tr64desc.xml")) as response:
            response.raise_for_status()
            root = ET.fromstring(await response.text())
        for service in root.iter():
            if _local(service.tag) != "service":
                continue
            fields = {_local(child.tag): (child.text or "").strip() for child in service}
            service_type = fields.get("serviceType", "")
            control = fields.get("controlURL")
            if "X_AVM-DE_WANFiber" in service_type and control:
                self._service_type = service_type
                self._control_url = urljoin(self.base_url, control)
                return
        raise UpdateFailed("Der TR-064-Dienst X_AVM-DE_WANFiber wurde nicht gefunden.")

    async def _soap(self, session: aiohttp.ClientSession, action: str) -> dict[str, str]:
        if not self._control_url or not self._service_type:
            await self._discover(session)
        body = (
            f'<?xml version="1.0" encoding="utf-8"?>'
            f'<s:Envelope xmlns:s="{SOAP_ENV}" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">'
            f'<s:Body><u:{action} xmlns:u="{self._service_type}"/></s:Body></s:Envelope>'
        )
        headers = {
            "Content-Type": 'text/xml; charset="utf-8"',
            "SOAPAction": f'"{self._service_type}#{action}"',
        }
        async with session.post(self._control_url, data=body.encode(), headers=headers) as response:
            if response.status >= 400:
                raise UpdateFailed(f"WANFiber {action}: HTTP {response.status}")
            text = await response.text()
        root = ET.fromstring(text)
        return {
            _local(node.tag): (node.text or "").strip()
            for node in root.iter()
            if not list(node) and node.text
        }

    async def _async_update_data(self) -> dict:
        raw: dict[str, str] = {}
        async with await self._session() as session:
            for action in ("GetInfo", "GetInfoGPON", "GetStatistics"):
                try:
                    raw.update(await self._soap(session, action))
                except (aiohttp.ClientError, asyncio.TimeoutError, ET.ParseError, UpdateFailed) as err:
                    _LOGGER.debug("GPON %s ist nicht verfügbar: %s", action, err)
        data = {}
        for field, raw_value in raw.items():
            key = FIELD_MAP.get(field)
            if not key:
                continue
            try:
                value = float(raw_value) if any(c in raw_value for c in ".eE") else int(raw_value)
            except (TypeError, ValueError):
                value = raw_value
            if key in {"rx_power", "tx_power"}:
                value = None if value == 0 else float(value) / 1000
            elif key in {"rx_power_min", "rx_power_max", "tx_power_min", "tx_power_max"}:
                value = float(value) / 1000
            data[key] = {"value": value, "source": field}
        if not data:
            raise UpdateFailed("Die FRITZ!Box hat keine WANFiber-/GPON-Werte geliefert.")
        return data
