/* The radio check of the Wi-Fi page (in short on the connection test): every access point with its radios, how busy they are and who hangs on them. */

import { BUSY_UTILIZATION, escapeHtml, isWeak, noteHtml } from "./shared.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";
import { UPLINK_WEAK_DBM } from "./panel-hints.js";

// a radio this busy slows every device on it down
export const VERY_BUSY_UTILIZATION = 85;

const SECURITY = { WPA2PSK: "WPA2", WPA3SAE: "WPA3", WPA2_WPA3_MIXED: "WPA2/WPA3", WPAPSK: "WPA", OPEN: "open", NONE: "open" };

/** The encryption as people say it ("WPA2PSK" is "WPA2"); what the box names but we do not know stays as it is. */
export function securityLabel(raw) {
  if (typeof raw !== "string" || !raw || raw === "UNDEFINED") return "";
  return SECURITY[raw] ?? raw;
}

/** "ok", "warn" or "bad" for the load of a radio; "ok" where the box tells no load. */
export function utilizationLevel(percent) {
  if (typeof percent !== "number") return "ok";
  if (percent >= VERY_BUSY_UTILIZATION) return "bad";
  return percent >= BUSY_UTILIZATION ? "warn" : "ok";
}

/**
 * The access points with their radios: how busy, how noisy, how many devices and how many of them
 * on a weak link. `issues` counts what stands out: a busy radio, devices on a weak link, a weak
 * uplink of a repeater.
 */
export function radioCheck(data) {
  const clients = (data?.clients ?? []).filter((c) => c.online);
  const nodes = (data?.nodes ?? []).map((node) => {
    const here = clients.filter((c) => c.ap_mac === node.mac);
    const radios = Object.entries(node.radios ?? {}).map(([band, radio]) => {
      const on = here.filter((c) => c.link_type === "wlan" && c.band === band);
      return {
        band,
        channel: radio.channel ?? null,
        utilization: radio.utilization ?? null,
        noise: radio.noise_dbm ?? null,
        width: radio.channel_width ?? null,
        ssid: radio.ssid ?? null,
        security: securityLabel(radio.security),
        guest: radio.guest === true,
        devices: on.length,
        weak: on.filter((c) => isWeak(c)).length,
        level: utilizationLevel(radio.utilization),
      };
    });
    const uplink = node.uplink ?? null;
    const uplinkWeak = uplink?.type === "wlan" && typeof uplink.signal_dbm === "number" && uplink.signal_dbm <= UPLINK_WEAK_DBM;
    return { mac: node.mac, name: node.name, role: node.role, firmware: node.firmware ?? null, meshVersion: node.mesh_version ?? null, uplink, uplinkWeak, radios, wired: here.filter((c) => c.link_type === "lan").length };
  });
  // what stands out, one entry each, so the card can say what it is and where
  const lost = (data?.lost_repeaters ?? []).map((repeater) => ({ kind: "lost", node: repeater.name }));
  const findings = [...lost, ...nodes.flatMap((n) => [
    ...(n.uplinkWeak ? [{ kind: "uplink", node: n.name, dbm: n.uplink.signal_dbm }] : []),
    ...n.radios.flatMap((r) => [
      ...(r.level !== "ok" ? [{ kind: "busy", node: n.name, band: r.band, percent: r.utilization }] : []),
      ...(r.weak > 0 ? [{ kind: "weak", node: n.name, band: r.band, n: r.weak }] : []),
    ]),
  ])];
  return { nodes, issues: findings.length, findings };
}

function uplinkText(node, t, language) {
  const r = t.diag.radio;
  if (node.role === "master") return r.master;
  const uplink = node.uplink;
  if (!uplink) return r.noUplink;
  if (uplink.type !== "wlan") return r.cable;
  const band = t.bandGroups[uplink.band] ?? uplink.band ?? "";
  const dbm = typeof uplink.signal_dbm === "number" ? `, ${uplink.signal_dbm} dBm` : "";
  return fill(r.wifi, { band, dbm });
}

function radioLine(radio, t) {
  const r = t.diag.radio;
  const parts = [
    radio.ssid ?? "",
    radio.channel !== null ? fill(r.channel, { n: radio.channel }) : "",
    radio.width ? radio.width : "",
    radio.security,
    radio.noise !== null ? fill(r.noise, { dbm: radio.noise }) : "",
    fill(r.devices, { n: radio.devices }),
    radio.weak ? fill(r.weak, { n: radio.weak }) : "",
    radio.guest ? r.guest : "",
  ].filter(Boolean);
  const load = radio.utilization === null ? "–" : `${radio.utilization} %`;
  const width = Math.max(0, Math.min(100, radio.utilization ?? 0));
  return `<li class="radiorow ${radio.level}"><div class="rtop"><b>${escapeHtml(t.bandGroups[radio.band] ?? radio.band)}</b><span class="rpct" title="${escapeHtml(r.loadTitle)}">${escapeHtml(load)}</span></div>
    <span class="meter" role="progressbar" aria-label="${escapeHtml(r.loadTitle)}" aria-valuemin="0" aria-valuemax="100"${radio.utilization === null ? "" : ` aria-valuenow="${width}"`}><i class="${radio.level}" style="width:${width}%"></i></span>
    <small>${escapeHtml(parts.join(" · "))}</small></li>`;
}

/** What one finding of the radio check says, "Repeater, 5 GHz: the radio is 78 % busy …". */
export function radioFindingText(f, t) {
  const band = t.bandGroups[f.band] ?? f.band ?? "";
  const findings = t.diag.radio.findings;
  return fill((f.n === 1 && findings[`${f.kind}One`]) || findings[f.kind], { node: f.node, band, percent: f.percent, dbm: f.dbm, n: f.n });
}

/** The card; nothing where the box tells no access points. */
export function renderRadio(data, ctx) {
  const { t, language } = ctx;
  const r = t.diag.radio;
  const check = radioCheck(data);
  if (!check.nodes.length) return "";
  const blocks = check.nodes
    .map((node) => {
      const wired = [node.firmware ? fill(r.firmware, { v: node.firmware }) : "", node.meshVersion ? fill(r.mesh, { v: node.meshVersion }) : "", node.wired ? fill(r.wired, { n: node.wired }) : ""].filter(Boolean).join(" · ");
      const lines = node.radios.length ? `<ul class="radios">${node.radios.map((radio) => radioLine(radio, t)).join("")}</ul>` : `<p class="hint">${escapeHtml(r.noRadio)}</p>`;
      return `<div class="apblock"><div class="aphead"><b>${escapeHtml(node.name)}</b>
        <span class="chip ${node.uplinkWeak ? "warn" : ""}">${escapeHtml(uplinkText(node, t, language))}</span>${wired ? `<small>${escapeHtml(wired)}</small>` : ""}</div>${lines}</div>`;
    })
    .join("");
  const finding = (f) => radioFindingText(f, t);
  const verdict = check.issues
    ? `<p class="hintline warn"><span aria-hidden="true">${ic("alert")}</span><span>${escapeHtml(fill(r.issues, { n: check.issues }))}</span></p>
      <ul class="ports">${check.findings.map((f) => `<li><span class="pdesc">${escapeHtml(finding(f))}</span></li>`).join("")}</ul>`
    : `<p class="hintline info"><span aria-hidden="true">${ic("check")}</span><span>${escapeHtml(r.ok)}</span></p>`;
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(r.title)}</span></div>
    ${verdict}${blocks}
    ${noteHtml(t.diag.note, r.hint)}</section>`;
}

/** The verdict of the radio check in one line, with the way to the Wi-Fi page where the details are; nothing without access points. */
export function renderRadioVerdict(data, ctx) {
  const { t } = ctx;
  const r = t.diag.radio;
  const check = radioCheck(data);
  if (!check.nodes.length) return "";
  const line = check.issues
    ? `<p class="hintline warn"><span aria-hidden="true">${ic("alert")}</span><span>${escapeHtml(fill(r.issuesShort, { n: check.issues }))}</span></p>`
    : `<p class="hintline info"><span aria-hidden="true">${ic("check")}</span><span>${escapeHtml(r.ok)}</span></p>`;
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(r.title)}</span></div>${line}
    <p class="hint"><button class="tlink" data-tab="wlan" data-k="radio-wlan">${escapeHtml(t.toWlan)} ›</button></p></section>`;
}
