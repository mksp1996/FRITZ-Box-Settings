"""The names of capture interfaces, as the panel names them (frontend/panel-capture.js)."""

from __future__ import annotations

import re
from typing import Any

# the usual order of the boxes, used until the band detection has measured it
USUAL_BANDS = {"1-vap0": "2_4ghz", "1-vap1": "5ghz"}
BANDS = {
    "de": {"2_4ghz": "2,4 GHz", "5ghz": "5 GHz", "6ghz": "6 GHz"},
    "en": {"2_4ghz": "2.4 GHz", "5ghz": "5 GHz", "6ghz": "6 GHz"},
}
NAMES = {
    "de": {
        "repeater_lan": "Netzwerk des Repeaters",
        "lan": "Gesamtes Heimnetz",
        "eth": "LAN-Anschluss {n}",
        "ap_usual": "WLAN {band} (angenommen)",
        "ap": "WLAN-Zugangspunkt {n}",
        "ap_band": "WLAN {band}",
        "guest": "Gastnetz",
        "guest_band": "Gastnetz {band}",
        "wg": "WireGuard-Verbindung {n}",
        "routing_all": "Routing, gesamter Verkehr",
        "routing": "Routing: {name}",
    },
    "en": {
        "repeater_lan": "Network of the repeater",
        "lan": "Whole home network",
        "eth": "LAN port {n}",
        "ap_usual": "Wi-Fi {band} (assumed)",
        "ap": "Wi-Fi access point {n}",
        "ap_band": "Wi-Fi {band}",
        "guest": "Guest network",
        "guest_band": "Guest network {band}",
        "wg": "WireGuard connection {n}",
        "routing_all": "Routing, all traffic",
        "routing": "Routing: {name}",
    },
}


def interface_name(item: dict[str, Any], band: str | None, language: str) -> str:
    """A plain name made from the id, the box's own name where the id says nothing."""
    lang = "de" if language.lower().startswith("de") else "en"
    names = NAMES[lang]
    ident = item["id"]
    label = item.get("label") or ident
    known = band or item.get("band")
    usual = None if known else USUAL_BANDS.get(ident)
    shown = BANDS[lang].get(known or usual or "", known or usual or "")
    if item.get("repeater") and ident == "1-lan":
        return names["repeater_lan"]
    if ident == "1-lan":
        return names["lan"]
    if re.fullmatch(r"1-ath\d+", ident):
        return names["ap_band"].format(band=shown) if shown else label
    if match := re.fullmatch(r"1-eth(\d+)", ident):
        return names["eth"].format(n=int(match[1]) + 1)
    if match := re.fullmatch(r"1-vap(\d+)", ident):
        if not shown:
            return names["ap"].format(n=int(match[1]) + 1)
        return names["ap_usual" if usual else "ap_band"].format(band=shown)
    if match := re.fullmatch(r"1-guest(\d?)", ident):
        band_of = {"4": "2_4ghz", "5": "5ghz"}.get(match[1])
        return names["guest_band"].format(band=BANDS[lang][band_of]) if band_of else names["guest"]
    if match := re.fullmatch(r"1-wg(\d+)", ident):
        return names["wg"].format(n=match[1])
    if ident == "3-0":
        return names["routing_all"]
    if re.fullmatch(r"3-\d+", ident):
        return names["routing"].format(name=label)
    return label
