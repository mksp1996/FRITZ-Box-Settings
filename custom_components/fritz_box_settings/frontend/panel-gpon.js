/* GPON and fiber telemetry page of the existing FRITZ-Box-Settings dashboard. */

import { escapeHtml, loadingCard } from "./shared.js";

const GROUPS = [
  {
    title: "Optische Signalwerte",
    keys: ["rx_power", "tx_power", "rx_power_min", "rx_power_max", "tx_power_min", "tx_power_max"],
  },
  {
    title: "SFP / Glasfasermodul",
    keys: ["module_manufacturer", "module_type", "module_serial_number", "fiber_mode", "sfp_temperature", "sfp_connection_status", "sfp_voltage", "sfp_tx_bias_current", "sfp_connector"],
  },
  {
    title: "GPON-Verbindung",
    keys: ["gpon_serial", "onu_id", "pon_id", "ploam_status", "best_train_state", "uni_type"],
  },
  {
    title: "GPON-Parameter",
    keys: [
      "tx_wavelength", "rx_wavelength", "gem_port_count", "gem_ports_upstream",
      "gem_ports_downstream", "equalization_delay", "pon_encryption_upstream",
      "pon_encryption_downstream", "fec_upstream", "fec_downstream",
    ],
  },
  {
    title: "Glasfaser-Auslastung",
    keys: ["utilization_total_download_pct", "utilization_total_upload_pct", "utilization_own_download_pct", "utilization_own_upload_pct", "utilization_own_theoretical_max_upload_pct"],
  },
  {
    title: "Datenverkehr und Stabilität",
    keys: [
      "connection_rate_down", "connection_rate_up", "traffic_download_bps", "traffic_upload_bps", "bytes_received", "bytes_sent",
      "packets_received", "packets_sent", "packets_multicast", "omci_packets_upstream", "omci_packets_downstream", "packet_errors_received",
      "packet_errors_sent", "resyncs", "minutes_in_showtime",
    ],
  },
];

const LABELS = {
  rx_power: "Optische Empfangsleistung (RX)",
  tx_power: "Optische Sendeleistung (TX)",
  rx_power_min: "RX-Grenzwert Minimum",
  rx_power_max: "RX-Grenzwert Maximum",
  tx_power_min: "TX-Grenzwert Minimum",
  tx_power_max: "TX-Grenzwert Maximum",
  module_manufacturer: "SFP-Hersteller",
  module_type: "SFP-Typ",
  module_serial_number: "SFP-Seriennummer",
  fiber_mode: "Glasfasermodus",
  sfp_temperature: "SFP-Lasertemperatur",
  sfp_connection_status: "SFP-Verbindungsstatus",
  sfp_voltage: "SFP-Versorgungsspannung",
  sfp_tx_bias_current: "SFP-Sendestrom",
  sfp_connector: "SFP-Steckverbinder",
  utilization_total_download_pct: "Gesamtauslastung Download",
  utilization_total_upload_pct: "Gesamtauslastung Upload",
  utilization_own_download_pct: "Eigener Anteil Download",
  utilization_own_upload_pct: "Eigener Anteil Upload",
  utilization_own_theoretical_max_upload_pct: "Eigener Anteil theoretisches Maximum Upload",
  gpon_serial: "GPON-Seriennummer",
  onu_id: "ONU-ID",
  pon_id: "PON-ID",
  ploam_status: "PLOAM-Status",
  best_train_state: "Trainingsstatus",
  uni_type: "UNI-Typ",
  tx_wavelength: "Wellenlänge Senderichtung (TX)",
  rx_wavelength: "Wellenlänge Empfangsrichtung (RX)",
  gem_port_count: "GEM-Port-Anzahl",
  gem_ports_upstream: "GEM-Ports Upstream",
  gem_ports_downstream: "GEM-Ports Downstream",
  equalization_delay: "GPON Equalization Delay",
  pon_encryption_upstream: "PON-Verschlüsselung Upstream",
  pon_encryption_downstream: "PON-Verschlüsselung Downstream",
  fec_upstream: "FEC Upstream",
  fec_downstream: "FEC Downstream",
  connection_rate_down: "Verbindungsrate Download",
  connection_rate_up: "Verbindungsrate Upload",
  bytes_received: "Bytes empfangen",
  bytes_sent: "Bytes gesendet",
  packets_received: "Pakete empfangen",
  packets_sent: "Pakete gesendet",
  packets_multicast: "Multicast-Pakete",
  omci_packets_upstream: "OMCI-Pakete Upstream",
  omci_packets_downstream: "OMCI-Pakete Downstream",
  packet_errors_received: "Paketfehler empfangen",
  packet_errors_sent: "Paketfehler gesendet",
  resyncs: "Resynchronisierungen",
  minutes_in_showtime: "Showtime-Dauer",
};

const EN = {
  "Optische Signalwerte": "Optical signal levels",
  "SFP / Glasfasermodul": "SFP / fiber module",
  "Glasfaser-Auslastung": "Fiber utilization",
  "GPON-Verbindung": "GPON connection",
  "GPON-Parameter": "GPON parameters",
  "Datenverkehr und Stabilität": "Traffic and stability",
  "Nicht verfügbar": "Unavailable",
  "Noch keine GPON-Sensoren gefunden.": "No GPON sensors found yet.",
  "Die FRITZ!Box stellt den WANFiber-Dienst nicht bereit oder liefert noch keine Werte.": "The FRITZ!Box does not expose the WANFiber service or has not returned values yet.",
  "Werte werden geladen …": "Loading values …",
};

const EN_LABELS = {
  rx_power: "Optical receive power (RX)",
  tx_power: "Optical transmit power (TX)",
  rx_power_min: "RX minimum threshold",
  rx_power_max: "RX maximum threshold",
  tx_power_min: "TX minimum threshold",
  tx_power_max: "TX maximum threshold",
  module_manufacturer: "SFP vendor",
  module_type: "SFP type",
  module_serial_number: "SFP serial number",
  fiber_mode: "Fiber mode",
  sfp_temperature: "SFP temperature",
  sfp_connection_status: "SFP connection status",
  sfp_voltage: "SFP supply voltage",
  sfp_tx_bias_current: "SFP transmit bias current",
  sfp_connector: "SFP connector",
  utilization_total_download_pct: "Total utilization download",
  utilization_total_upload_pct: "Total utilization upload",
  utilization_own_download_pct: "Own utilization download",
  utilization_own_upload_pct: "Own utilization upload",
  utilization_own_theoretical_max_upload_pct: "Own theoretical maximum upload",
  gpon_serial: "GPON serial number",
  onu_id: "ONU ID",
  pon_id: "PON ID",
  ploam_status: "PLOAM status",
  best_train_state: "Training status",
  uni_type: "UNI type",
  tx_wavelength: "Transmit wavelength (TX)",
  rx_wavelength: "Receive wavelength (RX)",
  gem_port_count: "GEM port count",
  gem_ports_upstream: "GEM ports upstream",
  gem_ports_downstream: "GEM ports downstream",
  equalization_delay: "GPON equalization delay",
  pon_encryption_upstream: "PON encryption upstream",
  pon_encryption_downstream: "PON encryption downstream",
  fec_upstream: "FEC upstream",
  fec_downstream: "FEC downstream",
  connection_rate_down: "Connection rate download",
  connection_rate_up: "Connection rate upload",
  bytes_received: "Bytes received",
  bytes_sent: "Bytes sent",
  packets_received: "Packets received",
  packets_sent: "Packets sent",
  packets_multicast: "Multicast packets",
  omci_packets_upstream: "OMCI packets upstream",
  omci_packets_downstream: "OMCI packets downstream",
  packet_errors_received: "Packet errors received",
  packet_errors_sent: "Packet errors sent",
  resyncs: "Resynchronizations",
  minutes_in_showtime: "Showtime duration",
};

function displayValue(state, language) {
  if (!state || ["unknown", "unavailable"].includes(state.state)) {
    return language === "de" ? "Nicht verfügbar" : "Unavailable";
  }
  const value = Number(state.state);
  const text = state.state.trim() !== "" && Number.isFinite(value)
    ? new Intl.NumberFormat(language === "de" ? "de-DE" : undefined, { maximumFractionDigits: 3 }).format(value)
    : state.state;
  return [text, state.attributes?.unit_of_measurement].filter(Boolean).join(" ");
}

function section(group, entities, hass, language) {
  const title = language === "de" ? group.title : (EN[group.title] ?? group.title);
  const rows = group.keys.map((key) => {
    const entity = entities.find((item) => item.key === key);
    if (!entity) return "";
    const state = hass?.states?.[entity.entity_id];
    const label = language === "de" ? (LABELS[key] ?? key) : (EN_LABELS[key] ?? LABELS[key] ?? key);
    return `<div class="row"><span>${escapeHtml(label)}</span><b>${escapeHtml(displayValue(state, language))}</b></div>`;
  }).join("");
  return rows ? `<section class="card sec"><h2>${escapeHtml(title)}</h2>${rows}</section>` : "";
}

export function renderGponPage(entities, hass, options = {}) {
  const language = (options.language ?? "en").toLowerCase().startsWith("de") ? "de" : "en";
  const title = language === "de" ? "GPON / Glasfaser" : "GPON / Fiber";
  const note = language === "de"
    ? "Die verfügbaren Messwerte deiner FRITZ!Box-Glasfaserverbindung."
    : "Available telemetry from your FRITZ!Box fiber connection.";
  if (options.loading && !entities.length) return `<h1 id="dtitle" class="sr">${escapeHtml(title)}</h1>${loadingCard({ loading: language === "de" ? "Werte werden geladen …" : EN["Werte werden geladen …"] })}`;
  if (!entities.length) {
    const message = language === "de" ? "Noch keine GPON-Sensoren gefunden." : EN["Noch keine GPON-Sensoren gefunden."];
    const detail = language === "de"
      ? "Die FRITZ!Box stellt den WANFiber-Dienst nicht bereit oder liefert noch keine Werte."
      : EN["Die FRITZ!Box stellt den WANFiber-Dienst nicht bereit oder liefert noch keine Werte."];
    return `<h1 id="dtitle" class="sr">${escapeHtml(title)}</h1><section class="card sec"><h2>${escapeHtml(message)}</h2><p class="hint">${escapeHtml(detail)}</p></section>`;
  }
  const cards = GROUPS.map((group) => section(group, entities, hass, language)).filter(Boolean).join("");
  return `<div class="phead"><h1 id="dtitle" tabindex="-1" class="sr">${escapeHtml(title)}</h1><p class="hint">${escapeHtml(note)}</p></div><div class="gpon-grid">${cards}</div>`;
}
