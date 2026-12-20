"""GPON and SFP telemetry read from the FRITZ!Box WANFiber service."""

from __future__ import annotations

import asyncio
import hashlib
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


def _percent(value) -> float:
    """Normalize percent values from FRITZ!OS, including hundredths of a percent."""
    number = float(value)
    if not 0 <= number <= 10000:
        raise ValueError(f"Ungültiger Prozentwert: {number}")
    if number > 100:
        number /= 100
    return round(number, 6)


class GponCoordinator(DataUpdateCoordinator[dict]):
    """Poll WANFiber separately so missing GPON support cannot break the main integration."""

    def __init__(self, hass: HomeAssistant, entry) -> None:
        self.host = entry.data[CONF_HOST]
        self.username = entry.data[CONF_USERNAME]
        self.password = entry.data[CONF_PASSWORD]
        self.use_tls = entry.data.get("use_tls", False)
        self.verify_tls = entry.data.get("verify_tls", False)
        self.port = entry.data.get(CONF_PORT) or (
            49443 if self.use_tls else DEFAULT_TR064_PORT
        )
        scheme = "https" if self.use_tls else "http"
        self.base_url = f"{scheme}://{self.host}:{self.port}/"
        self.web_base_url = f"{scheme}://{self.host}/"
        self._service_type: str | None = None
        self._control_url: str | None = None
        self._timeout = aiohttp.ClientTimeout(total=15)
        self._previous_counters = None
        self._previous_time = None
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
            kwargs["middlewares"] = [
                aiohttp.DigestAuthMiddleware(self.username, self.password)
            ]
            return aiohttp.ClientSession(**kwargs)
        except (AttributeError, TypeError):
            kwargs.pop("middlewares", None)
            kwargs["auth"] = aiohttp.BasicAuth(self.username, self.password)
            return aiohttp.ClientSession(**kwargs)

    async def _get_web_sid(self, session: aiohttp.ClientSession) -> str:
        """Log in to FRITZ!OS and return a temporary session ID."""
        login_url = urljoin(self.web_base_url, "login_sid.lua?version=2")
        async with session.get(login_url) as response:
            response.raise_for_status()
            root = ET.fromstring(await response.text())
        values = {
            _local(node.tag): (node.text or "").strip()
            for node in root.iter()
            if not list(node)
        }
        challenge = values.get("Challenge", "")
        sid = values.get("SID", "")
        if sid and sid != "0000000000000000":
            return sid
        if not challenge:
            raise UpdateFailed("FRITZ!Box-Weblogin lieferte keine Challenge.")
        if challenge.startswith("2$"):
            parts = challenge.split("$")
            if len(parts) != 5:
                raise UpdateFailed("Unbekanntes Format der FRITZ!Box-Login-Challenge.")
            iterations1, salt1 = int(parts[1]), bytes.fromhex(parts[2])
            iterations2, salt2 = int(parts[3]), bytes.fromhex(parts[4])
            hash1 = hashlib.pbkdf2_hmac(
                "sha256", self.password.encode("utf-8"), salt1, iterations1
            )
            hash2 = hashlib.pbkdf2_hmac("sha256", hash1, salt2, iterations2)
            response_value = parts[4] + "$" + hash2.hex()
        else:
            digest = hashlib.md5(
                (challenge + "-" + self.password).encode("utf-16le"),
                usedforsecurity=False,
            ).hexdigest()
            response_value = challenge + "-" + digest
        payload = {"username": self.username, "response": response_value}
        async with session.post(login_url, data=payload) as response:
            response.raise_for_status()
            root = ET.fromstring(await response.text())
        values = {
            _local(node.tag): (node.text or "").strip()
            for node in root.iter()
            if not list(node)
        }
        sid = values.get("SID", "")
        if not sid or sid == "0000000000000000":
            raise UpdateFailed("FRITZ!Box-Webanmeldung fehlgeschlagen.")
        return sid

    async def _discover(self, session: aiohttp.ClientSession) -> None:
        async with session.get(urljoin(self.base_url, "tr64desc.xml")) as response:
            response.raise_for_status()
            root = ET.fromstring(await response.text())
        for service in root.iter():
            if _local(service.tag) != "service":
                continue
            fields = {
                _local(child.tag): (child.text or "").strip()
                for child in service
            }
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
            '<?xml version="1.0" encoding="utf-8"?>'
            f'<s:Envelope xmlns:s="{SOAP_ENV}" '
            's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">'
            f'<s:Body><u:{action} xmlns:u="{self._service_type}"/>'
            "</s:Body></s:Envelope>"
        )
        headers = {
            "Content-Type": 'text/xml; charset="utf-8"',
            "SOAPAction": '"' + self._service_type + "#" + action + '"',
        }
        async with session.post(
            self._control_url, data=body.encode(), headers=headers
        ) as response:
            if response.status >= 400:
                raise UpdateFailed(f"WANFiber {action}: HTTP {response.status}")
            text = await response.text()
        root = ET.fromstring(text)
        return {
            _local(node.tag): (node.text or "").strip()
            for node in root.iter()
            if not list(node) and node.text
        }

    async def _fetch_fiber_stats(self, session: aiohttp.ClientSession) -> dict:
        sid = await self._get_web_sid(session)
        url = urljoin(self.web_base_url, "data.lua")
        payload = {"sid": sid, "page": "fiberStats", "xhrId": "all", "xhr": "1"}
        async with session.post(url, data=payload) as response:
            response.raise_for_status()
            reply = await response.json(content_type=None)
        series = reply.get("data", {}) if isinstance(reply, dict) else {}
        result = {}
        for series_key, key in (("opt_ds", "rx_power"), ("opt_us", "tx_power")):
            rows = series.get(series_key, []) if isinstance(series, dict) else []
            if not rows or not isinstance(rows[0], list) or len(rows[0]) < 3:
                continue
            try:
                value = float(rows[0][2]) / 10
            except (TypeError, ValueError):
                continue
            result[key] = {
                "value": value,
                "source": "data.lua fiberStats " + series_key,
            }
        return result

    async def _fetch_sfp_data(self, session: aiohttp.ClientSession) -> dict:
        sid = await self._get_web_sid(session)
        url = urljoin(self.web_base_url, "data.lua")
        payload = {"sid": sid, "page": "fiberFiber", "xhrId": "all", "xhr": "1"}
        async with session.post(url, data=payload) as response:
            response.raise_for_status()
            reply = await response.json(content_type=None)
        fiber = reply.get("data", {}) if isinstance(reply, dict) else {}
        result = {}
        if "isConnected" in fiber:
            result["sfp_connection_status"] = {
                "value": "Verbunden" if fiber["isConnected"] else "Getrennt",
                "source": "data.lua fiberFiber isConnected",
            }
        properties = {
            "Interne Temperatur": ("sfp_temperature", "°C"),
            "Interne Versorgungsspannung": ("sfp_voltage", "V"),
            "Sendestrom": ("sfp_tx_bias_current", "mA"),
            "Sendeleistung": ("tx_power", "dBm"),
            "Empfangsleistung": ("rx_power", "dBm"),
            "Wellenlänge Gesendet": ("tx_wavelength", "nm"),
            "Wellenlänge Empfangen": ("rx_wavelength", "nm"),
            "Steckverbinder": ("sfp_connector", None),
            "SFP-Modul": ("module_type", None),
        }
        for prop in fiber.get("sfpProperties", []):
            if not isinstance(prop, dict) or prop.get("title") not in properties:
                continue
            key, unit = properties[prop["title"]]
            raw = prop.get("val")
            if raw is None:
                continue
            if unit:
                try:
                    value = float(str(raw).replace(unit, "").replace(",", ".").strip())
                except ValueError:
                    continue
            else:
                value = str(raw).strip()
            result[key] = {
                "value": value,
                "source": "data.lua fiberFiber sfpProperties",
            }
        negotiated = {
            "UNI Interface": "uni_type",
            "PON-ID": "pon_id",
            "ONU ID": "onu_id",
            "PON-Seriennummer": "gpon_serial",
            "PLOAM Status": "ploam_status",
        }
        for prop in fiber.get("negotiatedValues", []):
            if not isinstance(prop, dict):
                continue
            title = prop.get("title")
            raw = prop.get("val")
            key = negotiated.get(title)
            if key and raw is not None and not isinstance(raw, dict):
                result[key] = {
                    "value": str(raw).strip(),
                    "source": "data.lua fiberFiber negotiatedValues",
                }
            directional = {
                "GEM Ports": "gem_ports",
                "OMCI Pakete": "omci_packets",
                "Multicast Pakete": "multicast_packets",
                "Unicast Pakete": "unicast_packets",
            }
            if title in directional and isinstance(raw, dict):
                for direction, suffix in (("us", "upstream"), ("ds", "downstream")):
                    value = raw.get(direction)
                    if value not in (None, ""):
                        try:
                            value = int(value)
                        except (TypeError, ValueError):
                            value = str(value).strip()
                        result[directional[title] + "_" + suffix] = {
                            "value": value,
                            "source": "data.lua fiberFiber negotiatedValues",
                        }
            if title in {"FEC", "PON-Verschlüsselung"} and isinstance(raw, dict):
                prefix = "fec" if title == "FEC" else "pon_encryption"
                for direction, suffix in (("us", "upstream"), ("ds", "downstream")):
                    value = raw.get(direction)
                    if value not in (None, ""):
                        result[prefix + "_" + suffix] = {
                            "value": str(value).strip(),
                            "source": "data.lua fiberFiber negotiatedValues",
                        }
        return result

    async def _fetch_utilization(self, session: aiohttp.ClientSession) -> dict:
        sid = await self._get_web_sid(session)
        url = urljoin(self.web_base_url, "api/v0/monitor/segment/0")
        headers = {
            "Authorization": "AVM-SID " + sid,
            "Accept": "application/json",
        }
        async with session.get(url, headers=headers) as response:
            response.raise_for_status()
            payload = await response.json(content_type=None)
        result = {}
        series = payload.get("data", []) if isinstance(payload, dict) else []
        for item in series:
            if not isinstance(item, dict) or item.get("mediaType") != "fiber":
                continue
            prefix = {
                "own": "utilization_own",
                "own_theoretical_max": "utilization_own_theoretical_max",
                "total": "utilization_total",
            }.get(item.get("type"))
            if not prefix:
                continue
            for direction, suffix in (("downstream", "download"), ("upstream", "upload")):
                values = item.get(direction)
                if not isinstance(values, list):
                    continue
                valid = []
                for value in values:
                    if value is None:
                        continue
                    try:
                        valid.append(_percent(value))
                    except (TypeError, ValueError):
                        continue
                if valid:
                    key = prefix + "_" + suffix + "_pct"
                    result[key] = {
                        "value": valid[-1],
                        "source": "fiber monitor " + str(item.get("type")) + "." + direction,
                        "history": valid[-200:],
                        "sample_interval_ms": payload.get("sampleInterval"),
                        "last_sample_time": payload.get("lastSampleTime"),
                    }
        return result

    async def _async_update_data(self) -> dict:
        raw: dict[str, str] = {}
        async with await self._session() as session:
            for action in ("GetInfo", "GetInfoGPON", "GetStatistics"):
                try:
                    raw.update(await self._soap(session, action))
                except (
                    aiohttp.ClientError,
                    asyncio.TimeoutError,
                    ET.ParseError,
                    UpdateFailed,
                ) as err:
                    _LOGGER.debug("GPON %s ist nicht verfügbar: %s", action, err)
            data = {}
            for field, raw_value in raw.items():
                key = FIELD_MAP.get(field)
                if not key:
                    continue
                try:
                    value = (
                        float(raw_value)
                        if any(char in raw_value for char in ".eE")
                        else int(raw_value)
                    )
                except (TypeError, ValueError):
                    value = raw_value
                if key in {"rx_power", "tx_power"}:
                    value = None if value == 0 else float(value) / 1000
                elif key in {"rx_power_min", "rx_power_max", "tx_power_min", "tx_power_max"}:
                    value = float(value) / 1000
                data[key] = {"value": value, "source": field}

            if any(data.get(key, {}).get("value") is None for key in ("rx_power", "tx_power")):
                try:
                    optical = await self._fetch_fiber_stats(session)
                    for key, item in optical.items():
                        if data.get(key, {}).get("value") is None:
                            data[key] = item
                except (
                    aiohttp.ClientError,
                    asyncio.TimeoutError,
                    ET.ParseError,
                    ValueError,
                    UpdateFailed,
                ) as err:
                    _LOGGER.debug("Optische Pegel über FRITZ!OS nicht verfügbar: %s", err)
            try:
                data.update(await self._fetch_sfp_data(session))
            except (
                aiohttp.ClientError,
                asyncio.TimeoutError,
                ET.ParseError,
                ValueError,
                UpdateFailed,
            ) as err:
                _LOGGER.debug("SFP-/GPON-Details über FRITZ!OS nicht verfügbar: %s", err)
            try:
                data.update(await self._fetch_utilization(session))
            except (aiohttp.ClientError, asyncio.TimeoutError, ValueError, UpdateFailed) as err:
                _LOGGER.debug("Glasfaser-Auslastung über FRITZ!OS nicht verfügbar: %s", err)

        sent = data.get("bytes_sent", {}).get("value")
        received = data.get("bytes_received", {}).get("value")
        if sent is not None and received is not None:
            now = asyncio.get_running_loop().time()
            if self._previous_counters is not None and self._previous_time is not None:
                elapsed = max(now - self._previous_time, 0.001)
                old_sent, old_received = self._previous_counters
                data["traffic_upload_bps"] = {
                    "value": round(max(int(sent) - int(old_sent), 0) * 8 / elapsed),
                    "source": "byte-counter delta",
                }
                data["traffic_download_bps"] = {
                    "value": round(max(int(received) - int(old_received), 0) * 8 / elapsed),
                    "source": "byte-counter delta",
                }
            self._previous_counters = (int(sent), int(received))
            self._previous_time = now

        if not data:
            raise UpdateFailed("Die FRITZ!Box hat keine WANFiber-/GPON-Werte geliefert.")
        return data
