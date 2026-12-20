/* The packet capture of the internet page: choose an interface and a time, record, download the pcap. */

import { errorCard, escapeHtml, loadingCard, formatBytes, hintNote, noteHtml } from "./shared.js";
import { renderDevicePick } from "./panel-devpick.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";

/** The form of the ring buffer of the box (`source` "") or of a repeater, with its settings as Home Assistant keeps them. */
export function ringDefaults(capture, source = "") {
  const chosen = captureSource(capture, source);
  const c = (chosen.source ? chosen.ring_config : capture?.ring_config) ?? {};
  const l = capture?.limits ?? {};
  return {
    source: chosen.source,
    interface: c.interface ?? (chosen.source ? defaultInterface(chosen.interfaces) : "1-lan"),
    minutes: c.minutes ?? l.ring_minutes ?? 5,
    mb: c.mb ?? l.ring_mb ?? 100,
    mac: c.device ?? "",
    bpf: c.filter ?? "",
  };
}

/** The form of the trigger that saves the ring buffers. */
export function triggerDefaults(capture) {
  const t = capture?.ring_trigger ?? {};
  return { entity: t.entity ?? "", state: t.state ?? "", after: t.after ?? 30 };
}

/** Whether the numbers of the ring buffer form are ones that can be kept. */
export function ringValid(form, limits) {
  const within = (value, min, max) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
  return within(form.minutes, limits?.ring_min_minutes ?? 1, limits?.ring_max_minutes ?? 30) && within(form.mb, 1, limits?.ring_max_mb ?? 500) && !(filterAllowed(form.interface) && checkBpfShape(form.bpf));
}

/** The settings of a ring buffer as a command takes them. `mac` is "" for all devices. */
export function ringCommand(form, mac) {
  return { interface: form.interface, minutes: Number(form.minutes), mb: Number(form.mb), mac: mac ?? "", bpf: filterToSend(form), ...(form.source ? { source: form.source } : {}) };
}

export const CAPTURE_FORMS_KEY = "fritzbox_network_capture_forms";

/**
 * The settings of a capture chosen last in this browser, over the defaults (those of the ring
 * buffers are kept by Home Assistant). `interfaces` are the ones the box offers and `macs` the known devices (null = not known yet);
 * what is no longer there falls back to the default. A device already chosen (a link, the palette) stays.
 * `repeaters` are those that can record; the interface of a capture is one of the source chosen.
 */
export function rememberedForms(storage, forms, interfaces, macs, repeaters = []) {
  let saved = {};
  try {
    saved = JSON.parse(storage?.getItem(CAPTURE_FORMS_KEY) ?? "{}") ?? {};
  } catch {
    saved = {};
  }
  const merge = (form, kept, fields, offered = interfaces) => {
    const out = { ...form };
    if (!kept || typeof kept !== "object") return out;
    for (const field of fields) {
      if (field === "mac") {
        if (!form.mac && typeof kept.mac === "string" && (!macs || macs.includes(kept.mac))) out.mac = kept.mac;
      } else if (field === "interface") {
        if (typeof kept.interface === "string" && offered.some((i) => i.id === kept.interface)) out.interface = kept.interface;
      } else if (field === "bpf") {
        if (typeof kept.bpf === "string") out.bpf = kept.bpf;
      } else if (Number.isFinite(kept[field]) && kept[field] > 0) out[field] = kept[field];
    }
    return out;
  };
  const restore = (form, kept, fields) => {
    const repeater = repeaters.find((r) => r.source === kept?.source);
    const base = repeater ? { ...form, source: repeater.source, interface: defaultInterface(repeater.interfaces) } : form;
    return merge(base, kept, fields, repeater?.interfaces ?? interfaces);
  };
  return { capture: restore(forms.capture, saved.capture, ["interface", "seconds", "mb", "mac", "bpf"]) };
}

/** Keeps the form of a capture in this browser (nothing happens where the storage is blocked). */
export function rememberForms(storage, captureForm) {
  try {
    storage?.setItem(CAPTURE_FORMS_KEY, JSON.stringify({ capture: captureForm }));
  } catch {
    /* private window or blocked storage: the settings are just not kept */
  }
}

/** How soon the capture page reads again: every second while one records, every 3 s with the ring buffer, else every 15 s. */
export function captureRefreshMs(capture) {
  if ([capture?.job, ...(capture?.repeaters ?? []).map((r) => r.job)].some((job) => job?.state === "running")) return 1000;
  if ([capture?.ring, ...(capture?.repeaters ?? []).map((r) => r.ring)].some((ring) => ring?.active)) return 3000;
  return 15000;
}

/** The form values to start with. */
export function captureDefaults(limits) {
  return { source: "", interface: "", seconds: limits?.seconds ?? 60, mb: limits?.mb ?? 50, mac: "", bpf: "" };
}

/** What records a capture: the box (`source` ""), or the repeater the form names while it is there. */
export function captureSource(capture, source) {
  const repeater = (capture?.repeaters ?? []).find((r) => r.source === source);
  if (repeater) return repeater;
  return { source: "", name: "", interfaces: capture?.interfaces ?? [], job: capture?.job ?? null, ring: capture?.ring ?? null, ring_problem: capture?.ring_problem ?? null };
}

/** The interface to start with: the LAN when the box has one, else the first; of a repeater the first
 * (its access points come first). */
export function defaultInterface(interfaces) {
  if (interfaces[0]?.repeater) return interfaces[0].id;
  return (interfaces.find((i) => i.id === "1-lan") ?? interfaces[0])?.id ?? "";
}

/**
 * The form with one device chosen (from its page, the command palette or a link "#/capture?mac=…").
 * The traffic of one device is only on the interfaces of the home network: an interface of the
 * internet side ("2-…") gives way to the usual one, as far as the interfaces are known.
 */
export function captureForDevice(form, mac, interfaces) {
  const wan = String(form.interface ?? "").startsWith("2-");
  const iface = mac && wan && interfaces?.length ? defaultInterface(interfaces) : form.interface;
  return { ...form, interface: iface, mac: String(mac ?? "").toLowerCase() };
}

export const BPF_MAX = 512;
const BPF_EXAMPLES = ["host 192.168.178.21", "tcp port 443", "udp port 53", "icmp or arp", "host 192.168.178.21 and not port 22"];
const BPF_SHOWN = 40; // characters of a filter in a chip of the list

/** The packet filter as it is sent: one line, single spaces. */
export function cleanBpf(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim();
}

function checkBpfShape(text) {
  return checkBpf(text, { filter: { errors: { long: "x", char: "x", brackets: "x", end: "x" } } });
}

/** What is wrong with the shape of a packet filter, as a sentence; "" if nothing (the box judges the rest). The same rules as clean_bpf in capture.py. */
export function checkBpf(text, c) {
  const e = c.filter.errors;
  const bpf = cleanBpf(text);
  if (bpf.length > BPF_MAX) return fill(e.long, { max: BPF_MAX, n: bpf.length });
  const bad = bpf.match(/[^A-Za-z0-9 .:/()\[\]!&|<>=+*_-]/);
  if (bad) return fill(e.char, { char: bad[0] });
  let depth = 0;
  for (const char of bpf) {
    depth += (char === "(") - (char === ")");
    if (depth < 0) break;
  }
  if (depth) return e.brackets;
  const end = bpf.match(/(?:^| )(and|or|not)$/);
  return end ? fill(e.end, { word: end[1] }) : "";
}

/** The box applies a filter on the interfaces of the home network only; on the internet connection it records everything. */
export function filterAllowed(interfaceId) {
  return !interfaceId || String(interfaceId).startsWith("1-");
}

/** The filter of a form as it goes with a start: none where the interface takes none. */
export function filterToSend(form) {
  return filterAllowed(form.interface) ? cleanBpf(form.bpf) : "";
}

/** The filter with one more device: "host a or host b"; a device already named stays once. */
export function addHost(text, ip) {
  const bpf = cleanBpf(text);
  const host = `host ${ip}`;
  if (!ip || bpf.split(/ or /).includes(host)) return bpf;
  return bpf ? `${bpf} or ${host}` : host;
}

/** That a repeater refuses the login, with the way to the repair that takes its password. */
function refusedNote(c) {
  return `<p class="bad" role="alert">${escapeHtml(c.ring.loginRefused)} <a href="/config/repairs" data-act="integration" data-k="cap-repairs">${escapeHtml(c.ring.openRepairs)}</a></p>`;
}

/** The field of the packet filter with the helper that adds a device, what is wrong with it and examples. */
function filterField(prefix, form, clients, c, t, disabled, nodes = [], pick = null) {
  const f = c.filter;
  const allowed = filterAllowed(form.interface);
  const off = disabled || !allowed ? " disabled" : "";
  const error = allowed ? checkBpf(form.bpf, c) : "";
  // the box and the repeaters first, then the devices
  const hosts = [...nodes, ...clients].filter((d) => /^\d+\.\d+\.\d+\.\d+$/.test(d.ip ?? ""));
  const added = new Set(cleanBpf(form.bpf).split(" or ").map((part) => part.replace(/^host /, "")));
  const add = hosts.length
    ? renderDevicePick({ id: `${prefix}-bpf-add`, label: f.addLabel, placeholder: f.add, clients, nodes, adds: true, added, pick, disabled: Boolean(off) }, t)
    : "";
  const clear = form.bpf && !off ? `<button class="btn sm" data-act="cap-bpf-clear" data-form="${prefix}">${escapeHtml(f.clear)}</button>` : "";
  const note = !allowed ? f.notHere : error || (prefix === "rg" ? f.ringHint : f.hint);
  return `<div class="capbpf"><label class="label" for="${prefix}-bpf">${escapeHtml(prefix === "rg" ? f.ringLabel : f.label)}</label>
    <div class="bpfrow"><input id="${prefix}-bpf" data-k="${prefix}-bpf" type="text" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder="${escapeHtml(f.placeholder)}" value="${escapeHtml(form.bpf ?? "")}" aria-describedby="${prefix}-bpf-note"${error ? ' aria-invalid="true"' : ""}${off} />${add}${clear}</div>
    <small id="${prefix}-bpf-note"${error ? ' class="bad" role="alert"' : ""}>${escapeHtml(note)}</small>
    ${allowed ? `<details class="capex" data-keep="${prefix}-ex"><summary data-k="${prefix}-ex">${escapeHtml(f.examples)}</summary><small>${BPF_EXAMPLES.map((x) => `<code>${x}</code>`).join(" · ")}</small></details>` : ""}</div>`;
}

/** What the box and Home Assistant say about a filter, in the words of the panel; other errors stay as they are. */
export function errorText(error, c) {
  if (error === "the box refused the packet filter") return c.filter.refused;
  if (error === "no packet matched the filter") return c.filter.noMatch;
  return error ?? "";
}

/** The filter of a running recording. */
function filterLine(bpf, c) {
  return bpf ? `<small class="capfilter">${escapeHtml(c.filter.shown)} <code>${escapeHtml(bpf)}</code></small>` : "";
}

// The usual order of the boxes (the 7590 AX measured): the first access point is 2.4 GHz, the second 5 GHz.
// Used until the detection has measured it.
const USUAL_BANDS = { "1-vap0": "2_4ghz", "1-vap1": "5ghz" };

/** The name of an interface: a plain one made from its id, the box's own name where the id says nothing. */
export function interfaceName(i, t) {
  const c = t.inet.capture;
  const n = c.names;
  const known = i.band ?? null;
  const usual = known ? null : (USUAL_BANDS[i.id] ?? null);
  const band = known || usual ? (t.bandGroups[known ?? usual] ?? known ?? usual) : "";
  let match;
  let name = i.label;
  if (i.repeater && i.id === "1-lan") name = n.repeaterLan;
  else if (i.id === "1-lan") name = n.lan;
  else if (/^1-ath\d+$/.test(i.id)) name = band ? fill(n.apBand, { band }) : i.label;
  else if ((match = /^1-eth(\d+)$/.exec(i.id))) name = fill(n.eth, { n: Number(match[1]) + 1 });
  else if ((match = /^1-vap(\d+)$/.exec(i.id))) name = band ? fill(usual ? n.apUsual : n.apBand, { band }) : fill(n.ap, { n: Number(match[1]) + 1 });
  else if ((match = /^1-guest(\d?)$/.exec(i.id)))
    name = match[1] === "4" ? fill(n.guestBand, { band: t.bandGroups["2_4ghz"] }) : match[1] === "5" ? fill(n.guestBand, { band: t.bandGroups["5ghz"] }) : n.guest;
  else if ((match = /^1-wg(\d+)$/.exec(i.id))) name = fill(n.wg, { n: match[1] });
  else if (i.id === "3-0") name = n.routingAll;
  else if (/^3-\d+$/.test(i.id)) name = fill(n.routing, { name: i.label });
  return name;
}

/** The name with the id of the box behind it, for the choice. */
export function interfaceLabel(i, t) {
  const name = interfaceName(i, t);
  return name === i.id ? name : `${name} (${i.id})`;
}

/** The select of the interfaces, in groups; the name is the one the box gives, with its id. */
function interfaceOptions(interfaces, chosen, c, t) {
  const groups = [...new Set(interfaces.map((i) => i.group))];
  return groups
    .map(
      (group) =>
        `<optgroup label="${escapeHtml(c.groups[group] ?? group)}">${interfaces
          .filter((i) => i.group === group)
          .map((i) => option(i.id, interfaceLabel(i, t), chosen))
          .join("")}</optgroup>`
    )
    .join("");
}

/** The options of a device choice: the name, with the link where two devices share a name. */
function option(value, label, chosen) {
  return `<option value="${escapeHtml(value)}"${value === chosen ? " selected" : ""}>${escapeHtml(label)}</option>`;
}

function running(job, t, language, source = "", name = "") {
  const c = t.inet.capture;
  const percent = Math.min(100, Math.round(((job.elapsed ?? 0) / job.seconds) * 100));
  return `<div class="caprun">${name ? `<span class="label">${escapeHtml(name)}</span>` : ""}<span class="meter" role="progressbar" aria-label="${escapeHtml(c.running)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></span>
    <small>${escapeHtml(fill(c.progress, { elapsed: Math.round(job.elapsed ?? 0), seconds: job.seconds, size: formatBytes(job.bytes, language) }))}</small>
    <button class="btn" data-act="cap-stop" data-source="${escapeHtml(source)}">${escapeHtml(c.stop)}</button>${filterLine(job.bpf, c)}</div>`;
}

function result(job, t, language) {
  const c = t.inet.capture;
  if (!job || job.state === "running") return "";
  if (job.state === "failed") return `<p class="hint">${escapeHtml(fill(c.failed, { error: errorText(job.reason, c) }))}</p>`;
  return `<p class="hint">${escapeHtml(fill(c.done, { size: formatBytes(job.bytes, language), reason: c.reasons[job.reason] ?? "" }))}</p>`;
}

const SERVICES = { "tcp/22": "SSH", "tcp/53": "DNS", "udp/53": "DNS", "tcp/80": "HTTP", "udp/123": "NTP", "tcp/443": "HTTPS", "udp/443": "QUIC", "tcp/445": "SMB", "tcp/853": "DNS over TLS", "tcp/1883": "MQTT", "udp/5353": "mDNS", "tcp/8123": "Home Assistant", "tcp/8883": "MQTT", "tcp/49000": "TR-064", "tcp/49443": "TR-064" };
const PRIVATE_RE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|f[cd][0-9a-f]{2}:|fe80:)/i;

/** One side of a conversation as the table shows it. */
function side(flow, key) {
  return { ip: flow[key], name: flow[`${key}_name`] ?? null, own: Boolean(flow[`${key}_own`]), node: Boolean(flow[`${key}_node`]) };
}

/** The two sides of a conversation, the device of the home network first: before the box and the repeaters, and before what is outside. */
export function flowSides(flow) {
  const rank = (x) => (x.own ? (x.node ? 2 : 3) : PRIVATE_RE.test(x.ip) ? 1 : 0);
  const a = side(flow, "a");
  const b = side(flow, "b");
  return rank(b) > rank(a) ? [b, a] : [a, b];
}

/** What a kept capture contains: the totals, the protocols, the biggest conversations and the names asked for. */
function summaryBlock(summary, t, language) {
  const capture = t.inet.capture;
  const c = capture.summary;
  const d = summary.data;
  const num = (n) => Number(n).toLocaleString(language || "en");
  const share = (n, of) => `${(of ? (n / of) * 100 : 0).toLocaleString(language || "en", { maximumFractionDigits: of && n / of < 0.1 ? 1 : 0 })} %`;
  const protocols = Object.entries(d.protocols).sort((x, y) => y[1] - x[1]);
  const counted = protocols.reduce((sum, [, n]) => sum + n, 0);
  const label = (key) => (key === "other" ? c.other : key.toUpperCase());
  const bar = protocols.map(([, n], i) => `<i class="s${i % 5}" style="flex:${Number(n)}"></i>`).join("");
  const legend = protocols.map(([key, n], i) => `<li><i class="s${i % 5}" aria-hidden="true"></i><b>${escapeHtml(label(key))}</b> ${num(n)} <small>${share(n, counted)}</small></li>`).join("");
  const tile = (value, words) => `<div class="pftile"><b>${escapeHtml(value)}</b><small>${escapeHtml(words)}</small></div>`;
  const end = (x) => `<span class="fend"><b>${escapeHtml(x.name ?? x.ip)}</b><code>${escapeHtml(x.name ? x.ip : c.noName)}</code></span>`;
  const meter = (part) => `<span class="fbar" aria-hidden="true"><i style="width:${Math.max(1, part * 100)}%"></i></span>`;
  const biggest = Math.max(1, ...d.flows.map((f) => f.bytes));
  const flows = d.flows
    .map((f) => {
      const [one, two] = flowSides(f);
      const raw = `${f.protocol.toUpperCase()}${f.port ? ` ${f.port}` : ""}`;
      const service = SERVICES[`${f.protocol}/${f.port}`];
      return `<li>${end(one)}<span class="farrow" aria-hidden="true">↔</span>${end(two)}<span class="fsvc"><span class="chip">${escapeHtml(service ?? raw)}</span>${service ? `<small>${escapeHtml(raw)}</small>` : ""}</span><span class="fsize">${escapeHtml(formatBytes(f.bytes, language))}<small>${share(f.bytes, d.bytes)}</small></span>${meter(f.bytes / biggest)}</li>`;
    })
    .join("");
  const most = Math.max(1, ...d.dns.map((x) => x.count));
  const dns = d.dns.map((x) => `<li><span class="dname">${escapeHtml(x.name)}</span><span class="dn">${num(x.count)}×</span>${meter(x.count / most)}</li>`).join("");
  const head = c.columns.map((words) => `<span>${escapeHtml(words)}</span>`);
  return `<div class="capsum"><div class="chead"><h3 class="rgtitle">${escapeHtml(c.title)}</h3><button class="btn sm" data-act="cap-sum-close" data-k="cap-sum-close">${escapeHtml(c.close)}</button></div>
    <p class="hint">${escapeHtml(summary.name)}</p>
    <div class="sumtiles">${tile(num(d.packets), c.packets)}${tile(formatBytes(d.bytes, language), c.size)}${tile(captureSpan(d.seconds, capture), c.duration)}</div>
    ${counted ? `<div class="protobar" aria-hidden="true">${bar}</div><ul class="protoleg">${legend}</ul>` : ""}
    <h4 class="sumh">${escapeHtml(c.flows)}</h4>
    ${flows ? `<div class="fhead" aria-hidden="true">${head[0]}<span></span>${head.slice(1).join("")}</div><ul class="flows">${flows}</ul>` : `<p class="hint">${escapeHtml(c.none)}</p>`}
    <h4 class="sumh">${escapeHtml(c.dns)}</h4>${dns ? `<ul class="dnsgrid">${dns}</ul>` : `<p class="hint">${escapeHtml(c.noDns)}</p>`}
    <p class="hint">${escapeHtml(c.hint)}</p></div>`;
}

/** A span of a capture: "12 s", "2 min 5 s". */
export function captureSpan(seconds, c) {
  if (typeof seconds !== "number" || seconds < 0) return "";
  const whole = Math.round(seconds);
  return whole < 60 ? fill(c.span.s, { s: whole }) : fill(c.span.ms, { m: Math.floor(whole / 60), s: whole % 60 });
}

/** The interfaces of what recorded a kept or failed capture; none for a repeater that is gone. */
function interfacesOf(item, capture) {
  if (!item.source) return capture.interfaces;
  return (capture.repeaters ?? []).find((r) => r.source === item.source)?.interfaces ?? [];
}

/** The interface of a kept capture: by the id of the box where the file tells it, else by the part of its name. */
function fileInterface(file, interfaces) {
  return (file.interface_id && interfaces.find((i) => i.id === file.interface_id)) || interfaces.find((i) => i.slug === file.interface) || null;
}

/** The chips of a capture: where it came from (ring buffer, trigger) and the device it is narrowed to. */
function originChips(item, c, clients) {
  const device = item.device ? clients.find((d) => d.id === item.device) : null;
  const how = item.trigger ? fill(c.ring.savedBy, { entity: item.trigger }) : (c.ring.causes[item.cause] ?? c.ring.saved);
  const ring = item.ring ? `<span class="chip">${escapeHtml(how)}</span>` : "";
  const only = item.device ? `<span class="chip">${escapeHtml(device?.name ?? item.device_name ?? item.device)}</span>` : "";
  const from = item.source ? `<span class="chip info">${escapeHtml(item.source_name ?? item.source)}</span>` : "";
  const bpf = item.bpf ?? "";
  const cut = bpf.length > BPF_SHOWN ? `${bpf.slice(0, BPF_SHOWN)}…` : bpf;
  const filtered = bpf ? `<span class="chip proto" title="${escapeHtml(bpf)}">${escapeHtml(c.filter.shown)} ${escapeHtml(cut)}</span>` : "";
  return from + ring + only + filtered;
}

function when(time, language) {
  return new Date(time).toLocaleString(language || "en", { dateStyle: "medium", timeStyle: "short" });
}

function fileLine(file, t, language, clients, interfaces) {
  const c = t.inet.capture;
  const known = fileInterface(file, interfaces);
  const name = escapeHtml(file.name);
  const facts = [when(file.time, language), formatBytes(file.bytes, language)];
  if (typeof file.packets === "number") facts.push(fill(c.packets, { n: file.packets.toLocaleString(language || "en") }));
  const span = captureSpan(file.seconds, c);
  if (span && file.packets > 1) facts.push(span);
  const ended = file.reason ? c.ended[file.reason] : "";
  if (ended) facts.push(ended);
  const meta = facts.map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  const title = known ? interfaceName(known, t) : (file.interface_id ?? file.interface);
  const id = known?.id ?? file.interface_id;
  const live = file.recording ? `<span class="chip info">${escapeHtml(c.recording)}</span>` : "";
  const warn = file.reason === "error" ? `<span class="chip warn">${escapeHtml(c.ended.error)}</span>` : "";
  const buttons = file.recording
    ? ""
    : `<span class="capbtns"><button class="btn sm" data-act="cap-sum" data-name="${name}" aria-label="${escapeHtml(fill(c.analyseLabel, { name: file.name }))}">${escapeHtml(c.analyse)}</button><button class="btn sm" data-act="cap-dl" data-name="${name}" aria-label="${escapeHtml(fill(c.downloadLabel, { name: file.name }))}">${ic("download")}${escapeHtml(c.download)}</button>
    <button class="btn sm d" data-act="cap-del" data-name="${name}" aria-label="${escapeHtml(fill(c.deleteLabel, { name: file.name }))}">${escapeHtml(c.delete)}</button></span>`;
  return `<li class="capfile"><div class="capmain"><b>${escapeHtml(title)}</b>${id && id !== title ? `<code>${escapeHtml(id)}</code>` : ""}${live}${warn}${originChips(file, c, clients)}
      <div class="capmeta">${meta}</div></div>
    ${buttons}</li>`;
}

/** A capture that failed or kept nothing: it stays in the list with the reason until it is dismissed. */
function failureLine(failure, t, language, clients, interfaces) {
  const c = t.inet.capture;
  const known = interfaces.find((i) => i.id === failure.interface);
  const title = known ? interfaceName(known, t) : failure.interface;
  const meta = [when(failure.time, language), errorText(failure.error, c)].map((x) => `<span>${escapeHtml(x)}</span>`).join("");
  return `<li class="capfile"><div class="capmain"><b>${escapeHtml(title)}</b><code>${escapeHtml(failure.interface)}</code><span class="chip bad">${escapeHtml(c.failedChip)}</span>${originChips(failure, c, clients)}
      <div class="capmeta">${meta}</div></div>
    <span class="capbtns"><button class="btn sm" data-act="cap-dismiss" data-id="${escapeHtml(failure.id)}">${escapeHtml(c.dismiss)}</button></span></li>`;
}

const NAME_RE = /^(?:r([0-9a-f]{6})x)?([a-z0-9]+)_(\d{8}-\d{6})(?:-([0-9a-f]{12}))?(-ring)?\.pcap$/;

/** The name a kept capture is downloaded as: the date first, then the box or the repeater that recorded it. */
export function downloadName(file) {
  const found = NAME_RE.exec(file?.name ?? "");
  if (!found) return file?.name ?? "capture.pcap";
  const [, repeater, slug, stamp, device, ring] = found;
  const words = (text) => String(text ?? "").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  const recorder = repeater ? words(file.source_name) || `Repeater-${repeater}` : "Box";
  const only = device ? `_${words(file.device_name) || device}` : "";
  return `${stamp}_${recorder}_${slug}${only}${ring ?? ""}.pcap`;
}

/** The kept captures and the failed ones, newest first. */
export function captureItems(capture) {
  const files = (capture.files ?? []).map((f) => ({ kind: "file", time: f.time, item: f }));
  const failures = (capture.failures ?? []).map((f) => ({ kind: "failure", time: f.time, item: f }));
  return [...files, ...failures].sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
}

/** What a running ring buffer holds, with the buttons that save and end it. `name` tells whose it is, where there is more than one. */
function ringRunning(ring, source, name, t, language) {
  const r = t.inet.capture.ring;
  const percent = Math.min(100, Math.round((ring.seconds / (ring.minutes * 60)) * 100));
  const from = source ? ` data-source="${escapeHtml(source)}"` : "";
  const key = (act) => ` data-k="${act}-${escapeHtml(source)}" data-act="${act}"${from}`;
  return `<div class="ringrun"><span class="meter" role="progressbar" aria-label="${escapeHtml(name ? `${r.title}: ${name}` : r.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></span>
      <small>${escapeHtml(fill(r.held, { seconds: Math.round(ring.seconds), minutes: ring.minutes, size: formatBytes(ring.bytes, language) }))}</small>
      ${filterLine(ring.bpf, t.inet.capture)}
      ${ring.bpf && !ring.bytes && !ring.error ? `<p class="hint">${escapeHtml(t.inet.capture.filter.waiting)}</p>` : ""}
      ${ring.error ? `<p class="hint">${escapeHtml(fill(source ? r.errorRepeater : r.error, { error: ring.error }))}</p>` : ""}
      ${ring.outdated ? `<p class="hint">${escapeHtml(r.outdated)} <button class="btn sm"${key("cap-ring-restart")}>${escapeHtml(r.restart)}</button></p>` : ""}
      <div class="capbtns"><button class="btn p"${key("cap-ring-save")}>${escapeHtml(r.save)}</button><button class="btn"${key("cap-ring-stop")}>${escapeHtml(r.stop)}</button><button class="btn rgdrop"${key("cap-ring-drop")} aria-haspopup="dialog">${escapeHtml(r.drop)}</button></div></div>`;
}

const PICKS = 8; // entities offered below the field of the trigger at once

/** The entities that match what is typed, by name or id; none for an empty field or where it names one exactly. */
export function matchEntities(entities, typed) {
  const q = String(typed ?? "").trim().toLowerCase();
  if (!q || entities.some((x) => x.id === q)) return [];
  return entities.filter((x) => x.id.toLowerCase().includes(q) || x.name.toLowerCase().includes(q)).slice(0, PICKS);
}

const CUSTOM_STATE = "__custom"; // the entry of the choice that opens the free field
const NO_STATE = ["unavailable", "unknown"];
const ON_OFF = ["on", "off"];
const DOMAIN_STATES = {
  automation: ON_OFF,
  binary_sensor: ON_OFF,
  fan: ON_OFF,
  humidifier: ON_OFF,
  input_boolean: ON_OFF,
  light: ON_OFF,
  remote: ON_OFF,
  schedule: ON_OFF,
  script: ON_OFF,
  siren: ON_OFF,
  switch: ON_OFF,
  update: ON_OFF,
  alarm_control_panel: ["disarmed", "armed_home", "armed_away", "armed_night", "armed_vacation", "armed_custom_bypass", "arming", "pending", "triggered"],
  cover: ["open", "closed", "opening", "closing"],
  device_tracker: ["home", "not_home"],
  lock: ["locked", "unlocked", "locking", "unlocking", "open", "jammed"],
  media_player: ["playing", "paused", "idle", "on", "off", "standby"],
  person: ["home", "not_home"],
  sun: ["above_horizon", "below_horizon"],
  vacuum: ["cleaning", "docked", "returning", "paused", "idle", "error"],
};
const STATELESS = ["button", "event", "input_button", "scene"]; // their state is the time they were used last

/**
 * The states the trigger offers for an entity ({id, state, attributes}): `values` to choose from,
 * `numeric` for one that counts or measures, `stateless` for one only whose change says something.
 */
export function stateChoices(entity) {
  if (!entity) return { values: [], numeric: false, stateless: false };
  const domain = entity.id.split(".")[0];
  if (STATELESS.includes(domain)) return { values: [], numeric: false, stateless: true };
  const a = entity.attributes ?? {};
  let values = DOMAIN_STATES[domain];
  if (domain === "select" || domain === "input_select" || (domain === "sensor" && a.device_class === "enum")) values = a.options;
  if (domain === "climate") values = a.hvac_modes;
  const numeric = ["counter", "input_number", "number"].includes(domain) || (domain === "sensor" && Boolean(a.unit_of_measurement || a.state_class));
  if (numeric) return { values: [], numeric: true, stateless: false };
  const out = [...(values ?? [])].map(String);
  const now = String(entity.state ?? "");
  if (now && !out.includes(now) && !NO_STATE.includes(now)) out.push(now);
  return { values: [...out, ...NO_STATE], numeric: false, stateless: false };
}

/** The longest wait after the trigger, in seconds: what comes before it must still be in every ring buffer that runs. */
export function triggerLimit(capture) {
  const running = [capture, ...(capture?.repeaters ?? [])].filter((x) => x?.ring?.active);
  const shortest = running.reduce((a, b) => (!a || b.ring.minutes < a.ring.minutes ? b : a), null);
  const minutes = shortest ? shortest.ring.minutes : (capture?.ring_config?.minutes ?? capture?.limits?.ring_minutes ?? 5);
  // whose ring buffer sets the limit: a repeater, or "" for the box
  const source = shortest?.source ?? "";
  return { minutes, source, running: Boolean(shortest), max: Math.max(0, Math.min(capture?.limits?.ring_max_after ?? 1790, minutes * 60 - 10)) };
}

/** What is wrong with the wait of the trigger, as a sentence; "" if nothing. */
function afterError(after, capture, c) {
  const r = c.ring;
  const { max, minutes, source, running } = triggerLimit(capture);
  const text = String(after ?? "").trim();
  if (!/^\d+$/.test(text)) return fill(r.afterNumber, { max });
  if (Number(text) <= max) return "";
  if (max >= (capture?.limits?.ring_max_after ?? 1790)) return fill(r.afterNumber, { max });
  // with repeaters the sentence has to say which ring buffer is the short one
  if (!(capture?.repeaters ?? []).length) return fill(r.afterLong, { max });
  const name = captureSource(capture, source).name || c.box;
  return fill(running ? r.afterLongRunning : r.afterLongSet, { max, minutes, name });
}

/** The block of the trigger that saves the ring buffers, one for all of them. */
function renderTrigger(capture, ctx) {
  const { t } = ctx;
  const r = t.inet.capture.ring;
  const form = ctx.triggerForm ?? triggerDefaults(capture);
  const saved = capture.ring_trigger ?? {};
  const running = [capture, ...(capture.repeaters ?? [])].some((x) => x.ring?.active);
  const entities = ctx.entities ?? [];
  const typed = String(form.entity ?? "").trim();
  const chosen = entities.find((x) => x.id === typed);
  const found = form.open ? matchEntities(entities, typed) : [];
  const unknown = Boolean(typed) && entities.length > 0 && !chosen && !found.length;
  const labelOf = (entity, value) => String(r.states[value] ?? (entity ? (ctx.stateText?.(entity.id, value) ?? value) : value));
  const label = (value) => labelOf(chosen, value);
  const named = (value) => (label(value) === value ? value : `${label(value)} (${value})`);
  const choices = stateChoices(chosen);
  const wanted = String(form.state ?? "");
  const custom = !choices.stateless && (Boolean(form.custom) || Boolean(wanted && !choices.values.includes(wanted)));
  const picked = custom ? CUSTOM_STATE : wanted;
  const options = [option("", r.triggerAny, picked), ...choices.values.map((v) => option(v, named(v), picked)), choices.stateless ? "" : option(CUSTOM_STATE, r.triggerCustom, picked)].join("");
  const wrong = afterError(form.after, capture, t.inet.capture);
  let missing = "";
  if (!typed) missing = r.needEntity;
  else if (!chosen && entities.length) missing = r.triggerUnknown;
  else if (form.custom && !wanted.trim()) missing = r.needValue;
  const valid = !missing && !wrong;
  const seconds = Number(form.after);
  const say = (entity, name, state, n) => fill(r[`${state ? "sentenceTo" : "sentence"}${n ? "" : "Now"}`], { name, state: state ? labelOf(entity, state) : "", n });
  let sentence = saved.entity || typed ? "" : r.noTrigger;
  if (typed && valid) sentence = say(chosen, chosen?.name ?? typed, wanted, seconds);
  // the folded block tells the trigger that is kept, not the one being typed
  const kept = saved.entity ? entities.find((x) => x.id === saved.entity) : null;
  const summary = saved.entity ? say(kept, kept?.name ?? saved.entity, String(saved.state ?? ""), Number(saved.after ?? 0)) : r.noTrigger;
  const picks = found.map((x) => `<button type="button" role="option" class="rgpick" data-k="rgpick-${escapeHtml(x.id)}" data-act="cap-ring-pick" data-id="${escapeHtml(x.id)}"><span>${escapeHtml(x.name)}</span><code>${escapeHtml(x.id)}</code></button>`).join("");
  let below = "";
  if (chosen) below = `<small>${escapeHtml(fill(r.triggerCurrent, { id: chosen.id, state: label(String(chosen.state ?? "")) }))}</small>`;
  else if (unknown) below = `<small class="bad" role="alert">${escapeHtml(r.triggerUnknown)}</small>`;
  const clear = typed ? `<button type="button" class="btn sm rgclear" data-act="cap-ring-entity-clear" data-k="rg-trig-clear" aria-label="${escapeHtml(r.triggerClear)}" title="${escapeHtml(r.triggerClear)}">×</button>` : "";
  const text = (id, value, extra = "") => `<input type="text" id="${id}" data-k="${id}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${escapeHtml(value)}"${extra} />`;
  const span = wrong ? "" : fill(r.triggerWindow, { before: triggerLimit(capture).minutes * 60 - seconds, after: seconds });
  const button = (act, words, cls = "", off = false) => `<button class="btn${cls}" data-k="${act}" data-act="${act}"${off ? " disabled" : ""}>${escapeHtml(words)}</button>`;
  const html = `<div class="trigrow${custom ? " custom" : ""}"><div class="rgentity"><label class="label" for="rg-trig">${escapeHtml(r.triggerEntity)}</label>
        <div class="rgrow">${text("rg-trig", form.entity, ` role="combobox" aria-expanded="${Boolean(picks)}" aria-controls="rg-picks" placeholder="${escapeHtml(r.triggerSearch)}"${unknown ? ' aria-invalid="true"' : ""}`)}${clear}</div>
        ${picks ? `<div class="rgpicks" id="rg-picks" role="listbox">${picks}</div>` : ""}${below}</div>
        <label class="field"><span class="label">${escapeHtml(r.triggerState)}</span><select id="rg-trig-pick" data-k="rg-trig-pick"${typed ? "" : " disabled"}>${options}</select>${choices.numeric ? `<small>${escapeHtml(r.triggerNumeric)}</small>` : ""}</label>
        ${custom ? `<label class="field"><span class="label">${escapeHtml(r.triggerValue)}</span>${text("rg-trig-state", wanted)}<small>${escapeHtml(r.triggerValueHint)}</small></label>` : ""}
        <label class="field num"><span class="label">${escapeHtml(r.triggerAfter)}</span><span class="unit">${text("rg-trig-after", form.after, ` inputmode="numeric"${wrong ? ' aria-invalid="true" aria-describedby="rg-trig-wrong"' : ""}`)}<i>s</i></span>${wrong ? "" : `<small>${escapeHtml(span)}</small>`}</label>
      </div>
      ${wrong ? `<small class="bad rgwrong" id="rg-trig-wrong" role="alert">${escapeHtml(wrong)}</small>` : ""}
      ${sentence ? `<p class="rgsentence">${escapeHtml(sentence)}</p>` : ""}
      <div class="capbtns">${button("cap-ring-trigger", r.triggerSave, form.dirty && valid ? " p" : "", !(form.dirty && valid))}${saved.entity ? button("cap-ring-trigger-remove", r.triggerRemove) : ""}${form.dirty ? button("cap-ring-trigger-discard", r.discard) : ""}</div>
      ${form.dirty && missing ? `<small>${escapeHtml(missing)}</small>` : ""}
      ${saved.entity && !running ? `<p class="hint">${escapeHtml(r.triggerIdle)}</p>` : ""}`;
  // open while something is being typed or the wait no longer fits, so neither is hidden
  return { html, summary, open: Boolean(form.dirty || wrong) };
}

const PROBLEMS = ["filter_refused", "stopped", "start_failed", "save_failed"]; // the others are said elsewhere on the card

/** Why a ring buffer ended or was not saved, as a note; "" if nothing of that. */
function problemNote(recorder, r) {
  const problem = recorder.ring_problem;
  if (!PROBLEMS.includes(problem?.state)) return "";
  const words = fill(r.problems[problem.state], { error: problem.error ?? "" });
  return `<p class="bad rgnote" role="alert">${escapeHtml(words)}</p>`;
}

/** What is wrong with the settings of a ring buffer, as a sentence; "" if nothing. */
function settingsError(form, limits, c) {
  const r = c.ring;
  const within = (value, min, max) => Number.isInteger(Number(value)) && Number(value) >= min && Number(value) <= max;
  const min = limits?.ring_min_minutes ?? 1;
  const max = limits?.ring_max_minutes ?? 30;
  if (!within(form.minutes, min, max)) return fill(r.rangeMinutes, { min, max });
  if (!within(form.mb, 1, limits?.ring_max_mb ?? 500)) return fill(r.rangeSize, { max: limits?.ring_max_mb ?? 500 });
  return ringValid(form, limits) ? "" : r.filterInvalid;
}

/** The card of the ring buffer: what runs now, what a ring buffer records and what saves it by itself. */
function renderRing(capture, ctx) {
  const { t, language, form } = ctx;
  const clients = ctx.clients ?? [];
  const c = t.inet.capture;
  const r = c.ring;
  const repeaters = capture.repeaters ?? [];
  const chosen = captureSource(capture, form.source);
  const ring = chosen.ring ?? { active: false };
  const lim = capture.limits;
  const other = chosen.job?.state === "running" || (!chosen.source && Boolean(ctx.detecting || capture.detecting));
  const all = [captureSource(capture, ""), ...repeaters];
  const runs = all.filter((x) => x.ring?.active); // the box first, as in the choice of the source
  const status = runs.length
    ? `<span class="chip ok">${escapeHtml(r.on)}</span>`
    : `<span class="chip">${escapeHtml(r.off)}</span>`;
  const nameOf = (x) => (x.source ? (x.name ?? x.source) : c.box);
  // with repeaters every recorder has a line, the box first, so it shows which ones run and why
  // one ended (that of the chosen one is told by its buttons); alone, the box shows only what runs
  const state = (x) => {
    if (x.ring?.active) return `<span class="chip ok">${escapeHtml(r.on)}</span>`;
    if (x.login_refused) return `<span class="chip warn">${escapeHtml(r.refusedChip)}</span>`;
    return `<span class="chip">${escapeHtml(r.off)}</span>`;
  };
  const line = (x) =>
    `<li class="rgdev"><div class="rgdevhead"><span class="ico">${ic(x.source ? "ap" : "router")}</span><b>${escapeHtml(nameOf(x))}</b>${state(x)}</div>${x.source === chosen.source ? "" : problemNote(x, r)}${x.ring?.active ? ringRunning(x.ring, x.source, nameOf(x), t, language) : ""}</li>`;
  let running = "";
  if (repeaters.length) running = `<ul class="rgdevs" aria-label="${escapeHtml(r.devices)}">${all.map(line).join("")}</ul>`;
  else if (runs.length) running = `<div class="rgdevs">${ringRunning(runs[0].ring, "", "", t, language)}</div>`;
  // the recorder whose settings follow stands apart from them, so it is clear they belong to it alone
  const sources = repeaters.length
    ? `<label class="field c3"><span class="label">${escapeHtml(r.settingsFor)}</span><select id="rg-src" data-k="rg-src">${option("", c.box, chosen.source)}${repeaters.map((x) => option(x.source, x.name ?? x.source, chosen.source)).join("")}</select></label>`
    : "";
  // a setting made elsewhere may name an interface the list does not have: it stays chosen
  const interfaces = !form.interface || chosen.interfaces.some((i) => i.id === form.interface) ? chosen.interfaces : [...chosen.interfaces, { id: form.interface, label: form.interface, group: "lan" }];
  const wrong = settingsError(form, lim, c);
  const refused = Boolean(chosen.login_refused);
  const maxMb = lim.ring_max_mb ?? 500;
  const number = (id, label, unit, value, hint) => unitField(id, label, unit, `value="${escapeHtml(value)}" type="text" inputmode="numeric"`, hint);
  const button = (act, words, cls = "", off = false) => `<button class="btn${cls}" data-k="${act}" data-act="${act}"${off ? " disabled" : ""}>${escapeHtml(words)}</button>`;
  const buttons = [
    ring.active ? "" : button("cap-ring-start", r.start, " p", other || refused || Boolean(wrong)),
    ring.active && form.dirty ? button("cap-ring-save-restart", r.saveRestart, " p", refused || Boolean(wrong)) : "",
    button("cap-ring-config", r.saveSettings, "", !form.dirty || Boolean(wrong)),
    form.dirty ? button("cap-ring-discard", r.discard) : "",
  ].join("");
  const heading = repeaters.length
    ? `<h3 class="rgtitle">${escapeHtml(r.settingsEach)}</h3>`
    : `<h3 class="rgtitle">${escapeHtml(r.settingsTitle)}</h3>`;
  const settings = `<div class="ringset"><div class="rghead">${heading}</div>
      <div class="capform">${sources}
      <label class="field ${repeaters.length ? "c5" : "c7"}"><span class="label">${escapeHtml(r.interface)}</span><select id="rg-if" data-k="rg-if">${interfaceOptions(interfaces, form.interface, c, t)}</select></label>
      <div class="field ${repeaters.length ? "c4" : "c5"}"><label class="label" for="rg-dev">${escapeHtml(r.device)}</label>${renderDevicePick({ id: "rg-dev", label: r.device, placeholder: c.allDevices, clients, chosen: form.mac, pick: ctx.devPick }, t)}<small>${escapeHtml(r.deviceHint)}</small></div>
      ${number("rg-min", r.minutes, "min", form.minutes, fill(r.minutesHint, { min: lim.ring_min_minutes ?? 1, max: lim.ring_max_minutes ?? 30 }))}${number("rg-mb", r.size, "MB", form.mb, fill(r.sizeHint, { max: maxMb }))}
      <div class="c8">${filterField("rg", form, clients, c, t, false, ctx.nodes, ctx.devPick)}</div></div>
      ${form.dirty ? `<p class="hint">${escapeHtml(r.changed)}</p>` : ""}
      ${wrong ? `<small class="bad" role="alert">${escapeHtml(wrong)}</small>` : ""}
      ${refused ? refusedNote(c) : ""}
      ${problemNote(chosen, r)}
      ${!ring.active && other ? `<small>${escapeHtml(r.busyHint)}</small>` : ""}
      <div class="capbtns capfoot">${buttons}</div></div>`;
  const pending = ctx.saveOnEnd;
  const saveOnEnd = pending ?? capture.ring_save_on_end !== false;
  // what saves every ring buffer, folded to the sentence of the trigger: it is set once and then only read
  const trigger = renderTrigger(capture, ctx);
  const scope = repeaters.length ? `<p class="rgscope">${escapeHtml(fill(r.forAll, { names: all.map(nameOf).join(", ") }))}</p>` : "";
  const auto = `<details class="ringset rgauto" data-keep="rg-auto"${trigger.open ? " open" : ""}><summary data-k="rg-auto"><span class="rgsum"><h3 class="rgtitle">${escapeHtml(repeaters.length ? r.autoAll : r.triggerTitle)}</h3><small>${escapeHtml(trigger.summary)}</small></span><span class="chev">${ic("chev")}</span></summary>
    ${scope}
    ${trigger.html}
    <div class="rgend"><label class="rgcheck"><input type="checkbox" id="rg-save-end" data-k="rg-save-end"${saveOnEnd ? " checked" : ""}${pending === undefined || pending === null ? "" : " disabled"} /> <span>${escapeHtml(r.saveOnEnd)}</span></label><small>${escapeHtml(r.saveOnEndHint)}</small></div></details>`;
  return `<section class="card sec ringcard"><div class="chead"><h2 class="label">${escapeHtml(r.title)}</h2>${status}</div>
    <p class="hint">${escapeHtml(r.lead)}</p>
    ${running}
    ${settings}
    ${auto}
    <details class="rghelp" data-keep="rg-help"><summary data-k="rg-help">${escapeHtml(r.help)}</summary><p class="hint">${escapeHtml(r.hint)}</p><p class="hint">${escapeHtml(fill(r.shared, { mb: maxMb }))}</p></details></section>`;
}

/** A short number with its unit inside the field; `hint` stands below it. */
function unitField(id, label, unit, attrs, hint = "") {
  return `<label class="field c2 num"><span class="label">${escapeHtml(label)}</span><span class="unit"><input id="${id}" data-k="${id}" ${attrs} /><i>${unit}</i></span>${hint ? `<small>${escapeHtml(hint)}</small>` : ""}</label>`;
}

/** The card: the form, or the running capture, and the kept files. `capture` is null while loading. */
export function renderCapture(capture, ctx) {
  const { t, language, canWrite, form } = ctx;
  const clients = ctx.clients ?? [];
  const c = t.inet.capture;
  if (capture === "failed") return errorCard(t, c.unavailable, { retry: "cap-retry" });
  if (!capture) return loadingCard(t);
  const repeaters = capture.repeaters ?? [];
  const chosen = captureSource(capture, form.source);
  const job = chosen.job;
  const ringOn = Boolean(chosen.ring?.active);
  const busy = job?.state === "running";
  const blocked = busy || ringOn;
  const detecting = Boolean(ctx.detecting || capture.detecting);
  const refused = Boolean(chosen.login_refused);
  const hasAccessPoints = !chosen.source && capture.interfaces.some((i) => /^1-vap\d+$/.test(i.id));
  const sources = repeaters.length
    ? `<label class="field c3"><span class="label">${escapeHtml(c.source)}</span><select id="cap-src">${option("", c.box, chosen.source)}${repeaters.map((r) => option(r.source, r.name ?? r.source, chosen.source)).join("")}</select></label>`
    : "";
  const lim = capture.limits;
  const off = blocked ? " disabled" : "";
  // the detection renames the interfaces, so it stands below their choice
  const detect = hasAccessPoints
    ? `<button type="button" class="linkbtn" data-k="cap-detect" title="${escapeHtml(c.detectHint)}" data-act="cap-detect"${blocked || detecting ? " disabled" : ""}>${escapeHtml(detecting ? c.detecting : c.detect)}</button>`
    : "";
  // the same grid as the settings of a ring buffer: what is recorded, how much of it, then the start
  const controls = `<div class="capstart"><div class="capform">${sources}
      <div class="field ${repeaters.length ? "c5" : "c7"}"><label class="label" for="cap-if">${escapeHtml(c.interface)}</label><select id="cap-if"${off} aria-describedby="cap-if-hint">${interfaceOptions(chosen.interfaces, form.interface, c, t)}</select><small id="cap-if-hint">${escapeHtml(c.interfaceHint)}</small>${detect}</div>
      <div class="field ${repeaters.length ? "c4" : "c5"}"><label class="label" for="cap-dev">${escapeHtml(c.device)}</label>${renderDevicePick({ id: "cap-dev", label: c.device, placeholder: c.allDevices, clients, chosen: form.mac, pick: ctx.devPick, disabled: blocked }, t)}</div>
      ${unitField("cap-sec", c.seconds, "s", `type="number" min="${lim.min_seconds}" max="${lim.max_seconds}" value="${escapeHtml(form.seconds)}"${off}`)}
      ${unitField("cap-mb", c.size, "MB", `type="number" min="1" max="${lim.max_mb}" value="${escapeHtml(form.mb)}"${off}`)}
      <div class="c8">${filterField("cap", form, clients, c, t, blocked, ctx.nodes, ctx.devPick)}</div></div>
      ${refused ? refusedNote(c) : ""}
      ${ringOn && !busy ? `<p class="hint">${escapeHtml(repeaters.length ? fill(c.ringOnHint, { name: chosen.name || c.box }) : c.ringOnHintOnly)}</p>` : ""}
      ${form.mac && filterToSend(form) ? `<p class="hint">${escapeHtml(c.filter.both)}</p>` : ""}
      <div class="capbtns capfoot"><button class="btn p" data-act="cap-start"${blocked || refused || (detecting && !chosen.source) || (filterAllowed(form.interface) && checkBpf(form.bpf, c)) ? " disabled" : ""}>${escapeHtml(c.start)}</button></div></div>`;
  // with repeaters each running capture is named, the box first, whichever is chosen above
  const jobs = repeaters.length
    ? [captureSource(capture, ""), ...repeaters]
        .filter((x) => x.job?.state === "running")
        .map((x) => running(x.job, t, language, x.source, x.name || c.box))
        .join("") + (busy ? "" : result(job, t, language))
    : busy
      ? running(job, t, language, chosen.source)
      : result(job, t, language);
  const items = captureItems(capture);
  const list = items.length
    ? `<ul class="capfiles">${items
        .map(({ kind, item }) => (kind === "file" ? fileLine(item, t, language, clients, interfacesOf(item, capture)) : failureLine(item, t, language, clients, interfacesOf(item, capture))))
        .join("")}</ul>`
    : `<p class="hint">${escapeHtml(c.none)}</p>`;
  // the files come last: the list grows long, and the ring buffer must not hide behind it
  const files = `<section class="card sec capexisting"><div class="chead"><h2 class="label">${escapeHtml(fill(c.existing, { n: capture.files.length }))}</h2></div>
    ${list}
    ${ctx.summary ? summaryBlock(ctx.summary, t, language) : ""}</section>`;
  return `<section class="card sec"><div class="chead"><h2 class="label">${escapeHtml(c.title)}</h2></div>
    ${controls}
    ${jobs}
    ${noteHtml(t.diag.note, c.hint, ...(hasAccessPoints ? [c.detectHint] : []))}${form.mac ? `${hintNote(c.deviceHint, t)}` : ""}</section>
    ${renderRing(capture, { ...ctx, form: ctx.ringForm ?? ringDefaults(capture) })}
    ${files}`;
}
