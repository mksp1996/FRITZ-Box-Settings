/* The address page of the panel: who has which address and what is free, a /24 block at a time. */

import { errorCard, escapeHtml, loadingCard, hintNote } from "./shared.js";
import { fill } from "./texts.js";
import { whenText } from "./panel-network.js";

export const BLOCK_COLORS = ["--b1", "--b2", "--b3", "--b4", "--b5"];
export const FILTERS = ["all", "dyn", "fix", "plan", "online", "offline", "free"];

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** "192.168.79.5" as a number; null for anything else. */
export function ipToInt(ip) {
  const m = IPV4.exec(String(ip ?? ""));
  if (!m || m.slice(1).some((p) => Number(p) > 255)) return null;
  return ((Number(m[1]) << 24) | (Number(m[2]) << 16) | (Number(m[3]) << 8) | Number(m[4])) >>> 0;
}

export function intToIp(n) {
  return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
}

/** The length of a mask like 255.255.255.0; null where it is not a mask. */
export function prefixOf(mask) {
  const n = ipToInt(mask);
  if (n === null) return null;
  const bits = n.toString(2).padStart(32, "0");
  if (!/^1*0*$/.test(bits)) return null;
  return bits.includes("0") ? bits.indexOf("0") : 32;
}

const emptyOwn = () => ({ notes: {}, names: {}, marks: [], muted: [], blocks: [], entries: [] });
export const ENTRY_KINDS = ["plan", "hold", "ext"];

/** What the box sent, with the older marks turned into entries of the kind "planned". */
export function normalizeOwn(own) {
  const out = { ...emptyOwn(), ...(own ?? {}) };
  out.entries = [...(out.entries ?? [])];
  const taken = new Set(out.entries.flatMap((e) => Array.from({ length: e.to - e.from + 1 }, (_, i) => e.from + i)));
  let id = Date.now();
  for (const ip of out.marks ?? []) {
    const n = Number(String(ip).split(".").pop());
    if (!Number.isInteger(n) || taken.has(n)) continue;
    out.entries.push({ id: id++, name: "", from: n, to: n, kind: "plan", note: "" });
    taken.add(n);
  }
  out.marks = [];
  return out;
}
export { emptyOwn };

const blockStart = (n) => (n & 0xffffff00) >>> 0;
const MAX_LISTED_BLOCKS = 256;

/**
 * The own entries and groups of one /24 block. Those without `net` belong to the block of the box,
 * so that what was noted before there were blocks stays where it was.
 */
export function ownOfBlock(own, base, home) {
  const here = (item) => (item.net ? ipToInt(item.net) === base : base === home);
  return { ...own, blocks: (own.blocks ?? []).filter(here), entries: (own.entries ?? []).filter(here) };
}

/**
 * The /24 blocks of a network larger than a /24, each with what stands in it. Very large networks
 * list only the blocks that have something in them.
 */
function blockList({ netStart, netEnd, home, shown, devices, pool, own }) {
  const first = blockStart(netStart);
  const total = (blockStart(netEnd) - first) / 256 + 1;
  const count = new Map();
  for (const ip of devices.keys()) count.set(blockStart(ip), (count.get(blockStart(ip)) ?? 0) + 1);
  let bases;
  if (total <= MAX_LISTED_BLOCKS) bases = Array.from({ length: total }, (_, i) => first + i * 256);
  else {
    const noted = [...(own.entries ?? []), ...(own.blocks ?? [])].map((x) => ipToInt(x.net)).filter((n) => n !== null && n >= first && n <= netEnd);
    bases = [...new Set([home, shown, ...count.keys(), ...(pool ? [blockStart(pool.start), blockStart(pool.end)] : []), ...noted])].sort((a, b) => a - b);
  }
  return bases.map((base) => ({
    base,
    net: intToIp(base),
    devices: count.get(base) ?? 0,
    box: base === home,
    pool: Boolean(pool && pool.start <= base + 255 && pool.end >= base),
  }));
}

/** The clients of the panel with the devices the filters leave out (`others`, read with the page): each device once. */
export function addressClients(clients, others) {
  if (!others?.length) return clients ?? [];
  const known = new Set((clients ?? []).map((c) => c.mac));
  return [...(clients ?? []), ...others.filter((o) => !known.has(o.mac))];
}

/** The MACs the box is asked about for a fixed address: the clients with an address and the repeaters, by the MAC of their host entry. */
export function fixedTodo(clients, nodes, known) {
  const repeaters = (nodes ?? []).filter((n) => n.role !== "master").map((n) => ({ ...n, mac: n.ip_mac ?? n.mac }));
  return [...(clients ?? []), ...repeaters].filter((c) => c.ip && !(c.mac in known)).map((c) => c.mac);
}

/**
 * Everything the page shows, worked out from what the box says: the 256 addresses of one /24 block
 * with their state, the numbers for the tiles, the zones and the hints. `block` ("192.168.7.0")
 * picks the block of a larger network; without it, or outside the network, it is the one of the box.
 * The DHCP range counts for the whole network, whichever block is shown.
 * `fixed` is {mac: {fixed} | null}, filled while the page reads the reservations.
 * Returns null where the box does not tell its network.
 */
export function addressModel({ network, clients, nodes, fixed, own, block }) {
  const mask = ipToInt(network?.mask);
  const prefix = prefixOf(network?.mask);
  const gateway = ipToInt(network?.gateway);
  const firstClient = (clients ?? []).map((c) => ipToInt(c.ip)).find((n) => n !== null);
  const anchor = gateway ?? ipToInt(network?.pool_from) ?? firstClient;
  if (mask === null || prefix === null || anchor === null || anchor === undefined) return null;
  const netStart = (anchor & mask) >>> 0;
  const netEnd = (netStart | ~mask) >>> 0;
  const wider = prefix < 24;
  const home = blockStart(anchor);
  const asked = ipToInt(block);
  const base = wider && asked !== null && asked >= blockStart(netStart) && asked <= netEnd ? blockStart(asked) : home;
  const inNetwork = (n) => n !== null && (wider ? n >= netStart && n <= netEnd : blockStart(n) === base);
  const octet = (ip) => {
    const n = ipToInt(ip);
    return n !== null && blockStart(n) === base ? n & 255 : null;
  };
  const gatewayOctet = octet(network.gateway);
  const master = (nodes ?? []).find((n) => n.role === "master");
  const reservedAll = new Set((network.reserved ?? []).map(ipToInt).filter(inNetwork));
  const reserved = new Set((network.reserved ?? []).map(octet).filter((n) => n !== null));
  const mine = ownOfBlock(own, base, home);
  const entryAt = new Map();
  for (const e of mine.entries) for (let n = e.from; n <= e.to; n++) if (!entryAt.has(n)) entryAt.set(n, e);
  for (const ip of own.marks ?? []) {
    const n = octet(ip);
    if (n !== null && !entryAt.has(n)) entryAt.set(n, { id: `m${n}`, name: "", from: n, to: n, kind: "plan", note: "" });
  }

  // every device of the network by its address, whichever block it is in
  const everyone = new Map();
  const twins = new Map();
  for (const c of clients ?? []) {
    const at = ipToInt(c.ip);
    if (!inNetwork(at)) continue;
    const reservation = fixed?.[c.mac] ?? null;
    const isBox = at === gateway;
    const device = {
      n: at & 255,
      at,
      ip: c.ip,
      mac: c.mac,
      id: c.id,
      name: isBox ? (master?.name ?? c.name) : c.name,
      vendor: c.vendor ?? null,
      online: Boolean(c.online),
      lastOnline: c.last_online ?? null,
      linkType: c.link_type ?? null,
      band: c.band ?? null,
      port: c.port ?? null,
      kind: isBox ? "box" : reservation?.fixed ? "fix" : "dyn",
      fixedKnown: reservation !== null && reservation !== undefined,
    };
    if (everyone.has(at)) twins.set(at, [everyone.get(at), device]);
    else everyone.set(at, device);
  }
  // the repeaters of the mesh are not among the clients (they are the access points): they hold an address all the same
  const listed = new Set((clients ?? []).map((c) => c.mac));
  for (const node of nodes ?? []) {
    if (node.role === "master" || listed.has(node.mac)) continue;
    const at = ipToInt(node.ip);
    if (!inNetwork(at) || at === gateway) continue;
    const reservation = fixed?.[node.ip_mac ?? node.mac] ?? null;
    const device = {
      n: at & 255, at, ip: node.ip, mac: node.mac, id: null, name: node.name || node.mac, vendor: "AVM",
      online: node.online !== false, lastOnline: null, linkType: null, band: null, port: null,
      kind: reservation?.fixed ? "fix" : "dyn", fixedKnown: reservation !== null && reservation !== undefined,
    };
    if (everyone.has(at)) twins.set(at, [everyone.get(at), device]);
    else everyone.set(at, device);
  }
  if (inNetwork(gateway) && !everyone.has(gateway)) {
    everyone.set(gateway, {
      n: gateway & 255, at: gateway, ip: network.gateway, mac: master?.mac ?? null, id: null, name: master?.name ?? "FRITZ!Box",
      vendor: "AVM", online: true, lastOnline: null, linkType: null, band: null, port: null, kind: "box", fixedKnown: true,
    });
  }
  const devices = new Map([...everyone].filter(([at]) => blockStart(at) === base).map(([at, d]) => [at & 255, d]));
  const duplicates = new Map([...twins].filter(([at]) => blockStart(at) === base).map(([at, list]) => [at & 255, list]));
  // the same address twice in another block of the network: the page shows one block, the hint finds it
  const elsewhereDuplicates = [...twins]
    .filter(([at]) => blockStart(at) !== base)
    .map(([at, list]) => ({ n: at & 255, net: intToIp(blockStart(at)), ip: intToIp(at), names: list.map((d) => d.name).join(", "), home: blockStart(at) === home }));

  // the DHCP range of the box, and the part of it that falls into the block shown
  const from = ipToInt(network.pool_from);
  const to = ipToInt(network.pool_to);
  const pool = inNetwork(from) && inNetwork(to) && from <= to ? { start: from, end: to } : null;
  const hasPool = Boolean(pool && pool.start <= base + 255 && pool.end >= base);
  const poolFrom = hasPool ? Math.max(0, pool.start - base) : null;
  const poolTo = hasPool ? Math.min(255, pool.end - base) : null;

  const cells = [];
  for (let n = 0; n < 256; n++) {
    const ip = (base + n) >>> 0;
    const inNet = ip >= netStart && ip <= netEnd && ip !== netStart && ip !== netEnd;
    const d = devices.get(n);
    let state = "free";
    if (!inNet) state = "na";
    else if (d) state = d.kind === "box" ? "box" : d.kind === "fix" ? (d.online ? "fix" : "offfix") : d.online ? "dyn" : "off";
    const entry = inNet ? (entryAt.get(n) ?? null) : null;
    if (inNet && !d) {
      if (entry) state = entry.kind;
      else if (reserved.has(n)) state = "res";
    }
    cells.push({ n, state, device: d ?? null, entry, pool: hasPool && n >= poolFrom && n <= poolTo });
  }
  const usable = cells.filter((c) => c.state !== "na");
  const used = usable.filter((c) => c.device);

  let poolSize = 0;
  let poolUsed = 0;
  let firstFree = null;
  if (pool) {
    const low = Math.max(pool.start, netStart + 1);
    const high = Math.min(pool.end, netEnd - 1);
    poolSize = Math.max(0, high - low + 1);
    poolUsed = [...everyone.keys()].filter((at) => at >= low && at <= high).length;
    // the lowest address of the range that nobody has and nothing holds back
    const taken = new Set([...everyone.keys(), ...reservedAll]);
    for (const e of own.entries ?? []) {
      const at = e.net ? ipToInt(e.net) : home;
      for (let n = e.from; n <= e.to; n++) taken.add(at + n);
    }
    let at = low;
    while (at <= high && taken.has(at)) at++;
    if (at <= high) firstFree = at - base;
  }
  const first = usable[0]?.n ?? 1;
  const last = usable[usable.length - 1]?.n ?? 254;

  const model = {
    base,
    baseText: intToIp(base).replace(/\d+$/, ""),
    home,
    netStart,
    netEnd,
    netText: intToIp(netStart),
    prefix,
    mask: network.mask,
    gateway: network.gateway,
    gatewayAt: gateway,
    gatewayOctet,
    gatewayName: master?.name ?? "FRITZ!Box",
    dhcp: Boolean(network.dhcp),
    pool,
    hasPool,
    poolFrom,
    poolTo,
    reserved,
    cells,
    devices,
    everyone,
    duplicates,
    elsewhereDuplicates,
    usable: usable.length,
    used: used.length,
    online: used.filter((c) => c.device.online).length,
    fixed: used.filter((c) => c.device.kind === "fix" || c.device.kind === "box").length,
    reservedFree: cells.filter((c) => c.state === "res" || c.state === "hold" || c.state === "ext").length,
    poolSize,
    poolUsed,
    firstFree,
    wider,
    blocks: wider ? blockList({ netStart, netEnd, home, shown: base, devices: everyone, pool, own }) : [],
    first,
    last,
  };
  model.free = model.usable - model.used - model.reservedFree;
  model.zones = zonesOf(model);
  return model;
}

/** The DHCP range as text: short where it lies in the block shown, with whole addresses where not. */
export function poolText(m) {
  const { start, end } = m.pool;
  if (blockStart(start) === m.base && blockStart(end) === m.base) return `.${start & 255} – .${end & 255}`;
  return `${intToIp(start)} – ${blockStart(start) === blockStart(end) ? `.${end & 255}` : intToIp(end)}`;
}

/** Where an address of the block lies in relation to the DHCP range. */
export function areaOf(m, n, a) {
  if (m.cells[n].pool) return a.areaPool;
  if (m.hasPool) return n < m.poolFrom ? a.areaLow : a.areaHigh;
  return m.pool ? a.areaOutside : a.areaWhole;
}

function zonesOf(m) {
  const zone = (id, from, to) => {
    const list = m.cells.filter((c) => c.n >= from && c.n <= to && c.state !== "na");
    const devs = list.filter((c) => c.device);
    return {
      id,
      from,
      to,
      size: list.length,
      fixed: devs.filter((c) => c.device.kind !== "dyn").length,
      dynamic: devs.filter((c) => c.device.kind === "dyn").length,
    };
  };
  if (!m.hasPool) return [zone(m.pool ? "outside" : "whole", m.first, m.last)];
  return [
    m.poolFrom > m.first ? zone("low", m.first, m.poolFrom - 1) : null,
    zone("pool", m.poolFrom, m.poolTo),
    m.poolTo < m.last ? zone("high", m.poolTo + 1, m.last) : null,
  ].filter(Boolean);
}

/** What stands out, most serious first: [{ id, level, key, values, n }]; n is the address to jump to. */
export function addressHints(m, { fixedKnown }) {
  const hints = [];
  const at = (n) => `${m.baseText}${n}`;
  // a hint switched off in one block stays on in the others; the block of the box keeps its old ids
  const inBlock = m.base === m.home ? "" : `@${intToIp(m.base)}`;
  for (const [n, list] of m.duplicates) {
    hints.push({ id: `dup:${n}${inBlock}`, level: "bad", key: "dup", values: { ip: at(n), names: list.map((d) => d.name).join(", ") }, n });
  }
  for (const d of m.elsewhereDuplicates) {
    hints.push({ id: `dup:${d.n}${d.home ? "" : `@${d.net}`}`, level: "bad", key: "dupElsewhere", values: { ip: d.ip, names: d.names, net: d.net }, n: null, jump: { net: d.net, n: d.n } });
  }
  if (!m.dhcp) hints.push({ id: "dhcp-off", level: "warn", key: "dhcpOff", values: {}, n: null });
  for (const n of [...m.reserved].sort((a, b) => a - b)) {
    if (!m.devices.has(n)) hints.push({ id: `res:${n}${inBlock}`, level: "warn", key: "reserved", values: { ip: at(n) }, n });
  }
  for (const cell of m.cells) {
    if (cell.entry?.kind === "hold" && cell.device) {
      hints.push({ id: `entry:${cell.n}${inBlock}`, level: "warn", key: "entryConflict", values: { ip: at(cell.n), entry: cell.entry.name || at(cell.n), name: cell.device.name }, n: cell.n });
    }
  }
  const fixedInPool = [...m.devices.values()].filter((d) => d.kind === "fix" && m.cells[d.n].pool);
  for (const d of fixedInPool) {
    hints.push({ id: `pool-fix:${d.n}${inBlock}`, level: "warn", key: "poolFixed", values: { name: d.name, ip: at(d.n) }, n: d.n });
  }
  const offlineFixed = [...m.devices.values()].filter((d) => d.kind === "fix" && !d.online);
  if (offlineFixed.length) {
    hints.push({
      id: `offline-fix${inBlock}`,
      level: "info",
      key: offlineFixed.length === 1 ? "offlineFixedOne" : "offlineFixed",
      values: { n: offlineFixed.length, list: offlineFixed.map((d) => `.${d.n}`).join(", ") },
      n: offlineFixed[0].n,
    });
  }
  if (m.pool && m.poolSize) {
    const percent = Math.round((m.poolUsed / m.poolSize) * 100);
    hints.push({
      id: "pool-usage",
      level: percent >= 95 ? "bad" : percent >= 80 ? "warn" : "info",
      key: "poolUsage",
      values: { percent, free: m.poolSize - m.poolUsed },
      n: null,
    });
  }
  if (!fixedKnown) hints.push({ id: "fixed-unknown", level: "info", key: "fixedUnknown", values: {}, n: null });
  const order = { bad: 0, warn: 1, info: 2 };
  return hints.sort((a, b) => order[a.level] - order[b.level]);
}

/** The two fields of the DHCP range as they stand for the range of the box. */
export function poolDraftOf(m) {
  if (!m?.pool) return { first: "", last: "" };
  const text = (at) => (m.wider ? intToIp(at) : String(at & 255));
  return { first: text(m.pool.start), last: text(m.pool.end) };
}

/**
 * What a new DHCP range would mean, as typed: last octets in a /24, whole addresses in a larger
 * network. Null while nothing is typed, else { error } with the key of the problem, or
 * { first, last, from, to, size, used, outside, fixedInside, tooSmall, same } with the devices of
 * the whole network it touches; `from` and `to` are for texts, `first` and `last` for the box.
 */
export function poolChange(m, first, last) {
  const texts = [first, last].map((v) => String(v).trim());
  if (texts.some((v) => v === "")) return null;
  let a;
  let b;
  if (m.wider) {
    [a, b] = texts.map(ipToInt);
    if (a === null || b === null || a > b) return { error: "rangeWide" };
  } else {
    const [x, y] = texts.map(Number);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || y > 254 || x > y) return { error: "range" };
    [a, b] = [m.base + x, m.base + y];
  }
  if (a <= m.netStart || b >= m.netEnd) return { error: "outside" };
  if (m.gatewayAt !== null && a <= m.gatewayAt && m.gatewayAt <= b) return { error: "gateway" };
  const inside = (d) => d.at >= a && d.at <= b;
  const devices = [...m.everyone.values()].filter((d) => d.kind !== "box");
  const dynamic = devices.filter((d) => d.kind === "dyn");
  const size = b - a + 1;
  return {
    first: intToIp(a),
    last: intToIp(b),
    from: m.wider ? intToIp(a) : `.${a & 255}`,
    to: m.wider ? intToIp(b) : `.${b & 255}`,
    size,
    used: devices.filter(inside).length,
    outside: dynamic.filter((d) => !inside(d)),
    fixedInside: devices.filter((d) => d.kind === "fix" && inside(d)),
    dynamic: dynamic.length,
    tooSmall: size < dynamic.length,
    same: Boolean(m.pool && a === m.pool.start && b === m.pool.end),
  };
}

const namesOf = (list, t) => {
  const shown = list.slice(0, 6).map((d) => d.name).join(", ");
  return list.length > 6 ? `${shown} ${fill(t.addr.pool.more, { n: list.length - 6 })}` : shown;
};

function poolCard(m, ctx) {
  const { t, addr } = ctx;
  const p = t.addr.pool;
  const draft = addr.poolDraft ?? poolDraftOf(m);
  const change = poolChange(m, draft.first, draft.last);
  const line = (level, text) => `<div class="ahint ${level} flat"><span class="hbody"><span aria-hidden="true">${{ warn: "⚠", info: "ℹ", bad: "⛔" }[level]}</span><span>${text}</span></span></div>`;
  let preview = "";
  if (change?.error) preview = line("bad", escapeHtml(p.errors[change.error]));
  else if (change) {
    preview = `<p class="hint">${escapeHtml(fill(p.preview, { from: change.from, to: change.to, size: change.size, used: change.used }))}</p>`;
    if (change.outside.length) preview += line("warn", fill(p.outside, { n: change.outside.length, names: escapeHtml(namesOf(change.outside, t)) }));
    if (change.fixedInside.length) preview += line("info", fill(p.fixedInside, { n: change.fixedInside.length, names: escapeHtml(namesOf(change.fixedInside, t)) }));
    if (change.tooSmall) preview += line("bad", fill(p.tooSmall, { n: change.dynamic }));
  }
  const ok = change && !change.error && !change.same && !change.tooSmall;
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(p.title)}</span></div><p class="hint">${escapeHtml(p.lead)}</p>
    <form class="poolform${m.wider ? " wide" : ""}" id="a-poolform" autocomplete="off">
      ${m.wider ? "" : `<span class="mono poolbase">${escapeHtml(m.baseText)}</span>`}
      <div class="afield"><label for="a-pf">${escapeHtml(m.wider ? p.fromWide : p.from)}</label><input id="a-pf" data-k="a-pf" inputmode="${m.wider ? "decimal" : "numeric"}" value="${escapeHtml(draft.first)}"></div>
      <span class="poolbase">–</span>
      <div class="afield"><label for="a-pt">${escapeHtml(m.wider ? p.toWide : p.to)}</label><input id="a-pt" data-k="a-pt" inputmode="${m.wider ? "decimal" : "numeric"}" value="${escapeHtml(draft.last)}"></div>
      <button class="btn p" type="submit" ${ok ? "" : "disabled"}>${escapeHtml(p.apply)}</button>
      <button class="btn" type="button" data-apool="reset" ${addr.poolDraft ? "" : "disabled"}>${escapeHtml(p.reset)}</button></form>
    ${change?.same ? `<p class="hint">${escapeHtml(p.same)}</p>` : preview}</section>`;
}

/** Whether the box told for at least one device whether its address is fixed (or nothing was asked yet). */
export function fixedKnownOf(fixed) {
  const results = Object.values(fixed ?? {});
  return results.length === 0 || results.some((r) => r !== null && r !== undefined);
}

/** The card for the files and the sheet: the options and the three buttons. */
function exportCard(m, ctx) {
  const { t, addr } = ctx;
  const e = t.addr.export;
  const opts = addr.exportOpts ?? { free: false, mac: true, map: true, poolNames: true };
  const check = (key, label) =>
    `<label class="acheck"><input type="checkbox" data-aopt="${key}" ${opts[key] ? "checked" : ""}><span>${escapeHtml(label)}</span></label>`;
  const incomplete = addr.progress ? `<p class="hint">${escapeHtml(fill(e.incomplete, addr.progress))}</p>` : "";
  return `<section class="card sec" id="a-export"><div class="chead"><span class="label">${escapeHtml(e.title)}</span></div><p class="hint">${escapeHtml(e.lead)}</p>${m.wider ? `<p class="hint">${escapeHtml(fill(e.oneBlock, { net: `${m.baseText}0` }))}</p>` : ""}
    <div class="aopts">${check("free", e.optFree)}${check("mac", e.optMac)}${check("map", e.optMap)}${check("poolNames", e.optPoolNames)}</div>${incomplete}
    <div class="btn-row"><button class="btn" data-aexport="csv" data-k="x-csv">${escapeHtml(e.csv)}</button>
      <button class="btn" data-aexport="json" data-k="x-json">${escapeHtml(e.json)}</button>
      <button class="btn p" data-aexport="print" data-k="x-print">${escapeHtml(e.print)}</button></div>
    ${hintNote(e.printHint, t)}</section>`;
}

/** The block of the user an address is in. */
export function blockOf(own, n) {
  return (own.blocks ?? []).find((b) => n >= b.from && n <= b.to) ?? null;
}

/** How a new block is checked: null when fine, else the key of the problem and its values. */
export function checkBlock(own, { name, from, to, id }) {
  if (!name || !(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= 254 && from <= to)) return { key: "errRange" };
  const clash = (own.blocks ?? []).find((b) => b.id !== id && from <= b.to && to >= b.from);
  return clash ? { key: "errOverlap", values: { name: clash.name, from: clash.from, to: clash.to } } : null;
}

/**
 * One address or a range as the user types it: ".42", "42", ".60-.69", "60 – 69" or with the network in front
 * ("192.168.178.60-69"). Gives { from, to } as last octets, null when it is not one.
 */
export function parseRange(text) {
  const m = /^\s*(?:\d{1,3}\.\d{1,3}\.\d{1,3})?\.?(\d{1,3})\s*(?:[-–—]\s*(?:\d{1,3}\.\d{1,3}\.\d{1,3})?\.?(\d{1,3}))?\s*$/.exec(text ?? "");
  if (!m) return null;
  const from = Number(m[1]);
  return { from, to: m[2] === undefined ? from : Number(m[2]) };
}

/** Whether a typed range names another /24 than the one shown. */
export function otherBlock(text, base) {
  return (String(text ?? "").match(/\d{1,3}\.\d{1,3}\.\d{1,3}\.(?=\d)/g) ?? []).some((prefix) => prefix !== base);
}

/** What the form says about what is typed so far: { ok, text } with text empty while nothing is typed. */
export function groupPreview(own, base, draft, a) {
  const text = String(draft?.range ?? "").trim();
  if (!text) return { ok: false, text: "" };
  if (otherBlock(text, base)) return { ok: false, text: fill(a.otherBlock, { net: `${base}0` }) };
  const range = parseRange(text);
  const problem = range ? checkBlock(own, { name: String(draft?.name ?? "").trim() || "x", ...range, id: draft?.id }) : { key: "errRange" };
  if (problem) return { ok: false, text: fill(a.groups[problem.key === "errRange" ? "errRangeOnly" : problem.key], problem.values ?? {}) };
  const size = range.to - range.from + 1;
  return {
    ok: true,
    text: size === 1 ? fill(a.groups.previewOne, { ip: `${base}${range.from}` }) : fill(a.groups.previewRange, { n: size, from: `${base}${range.from}`, to: `.${range.to}` }),
  };
}

/** How a manual entry is checked: null when fine, else the key of the problem and its values. */
export function checkEntry(own, { from, to, kind, id }) {
  if (!ENTRY_KINDS.includes(kind) || !(Number.isInteger(from) && Number.isInteger(to) && from >= 1 && to <= 254 && from <= to)) return { key: "errRange" };
  const clash = (own.entries ?? []).find((e) => e.id !== id && from <= e.to && to >= e.from);
  return clash ? { key: "errOverlap", values: { name: clash.name || `.${clash.from}`, from: clash.from, to: clash.to } } : null;
}

/** The line under the fields of the entry form: what is typed, how much of it is free. */
export function entryPreview(m, own, draft, a) {
  const text = String(draft?.range ?? "").trim();
  if (!text) return { ok: false, text: "" };
  if (otherBlock(text, m.baseText)) return { ok: false, text: fill(a.otherBlock, { net: `${m.baseText}0` }) };
  const range = parseRange(text);
  const problem = range ? checkEntry(own, { ...range, kind: draft.kind, id: draft.id }) : { key: "errRange" };
  if (problem) return { ok: false, text: fill(a.entries[problem.key === "errRange" ? "errRangeOnly" : problem.key], problem.values ?? {}) };
  const inside = m.cells.filter((c) => c.n >= range.from && c.n <= range.to);
  const taken = inside.filter((c) => c.device).length;
  const size = range.to - range.from + 1;
  const what = size === 1 ? fill(a.entries.previewOne, { ip: `${m.baseText}${range.from}` }) : fill(a.entries.previewRange, { n: size, from: `${m.baseText}${range.from}`, to: `.${range.to}` });
  return { ok: !taken, text: `${what} ${taken ? fill(a.entries.previewTaken, { n: taken }) : a.entries.previewFree}` };
}

function matches(m, cell, ctx) {
  const { filter, query, own } = ctx;
  const d = cell.device;
  const ok = {
    all: true,
    dyn: cell.state === "dyn" || cell.state === "off",
    fix: ["fix", "offfix", "box"].includes(cell.state),
    plan: cell.state === "plan",
    online: Boolean(d?.online),
    offline: Boolean(d && !d.online),
    free: cell.state === "free" || cell.state === "plan",
  }[filter];
  if (!ok) return false;
  if (!query) return true;
  const hay = `${m.baseText}${cell.n} ${d ? (own.names[d.mac] ?? d.name) : ""} ${d?.name ?? ""} ${d?.vendor ?? ""} ${own.notes[`${m.baseText}${cell.n}`] ?? ""} ${cell.entry?.name ?? ""} ${cell.entry?.note ?? ""}`;
  return hay.toLowerCase().includes(query.toLowerCase());
}

/**
 * What a search finds in the other blocks of a larger network: devices by address, name, vendor and
 * note, and entries by name and note. [{ ip, net, n, name }] by address; empty for a /24 or no search.
 */
export function elsewhere(m, own, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!m.wider || !q) return [];
  const found = [];
  for (const d of m.everyone.values()) {
    if (blockStart(d.at) === m.base) continue;
    const name = own.names?.[d.mac] || d.name;
    if (`${d.ip} ${name} ${d.name} ${d.vendor ?? ""} ${own.notes?.[d.ip] ?? ""}`.toLowerCase().includes(q)) found.push({ ip: d.ip, net: intToIp(blockStart(d.at)), n: d.at & 255, name });
  }
  for (const e of own.entries ?? []) {
    const base = e.net ? ipToInt(e.net) : m.home;
    if (base === null || base === m.base) continue;
    const ip = intToIp((base + e.from) >>> 0);
    if (`${ip} ${e.name} ${e.note ?? ""}`.toLowerCase().includes(q)) found.push({ ip, net: intToIp(base), n: e.from, name: e.name });
  }
  return found.sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip));
}

const SHOWN_ELSEWHERE = 8;

function elsewhereList(list, t) {
  if (!list.length) return "";
  const x = t.addr.elsewhere;
  const rows = list
    .slice(0, SHOWN_ELSEWHERE)
    .map((r) => `<li><button class="elsebtn" data-ablock="${escapeHtml(r.net)}" data-an="${r.n}" data-k="else-${escapeHtml(r.ip)}"><span class="mono">${escapeHtml(r.ip)}</span><span>${escapeHtml(r.name || t.addr.nobody)}</span></button></li>`)
    .join("");
  const more = list.length > SHOWN_ELSEWHERE ? `<p class="hint">${escapeHtml(fill(x.more, { n: list.length - SHOWN_ELSEWHERE }))}</p>` : "";
  return `<div class="aelse"><span class="label">${escapeHtml(fill(x.title, { n: list.length }))}</span><ul>${rows}</ul>${more}</div>`;
}

function countFor(m, filter, ctx) {
  return m.cells.filter((c) => matches(m, c, { ...ctx, filter, query: "" })).length;
}

export const displayName = (d, own) => own.names[d.mac] || d.name;

/** Used, fixed and free in one tile: a bar of the four kinds of address, the numbers below. */
function usageTile(m, a) {
  const count = (...states) => m.cells.filter((c) => states.includes(c.state)).length;
  const parts = [
    ["fix", count("fix", "offfix", "box"), "var(--fixed)"],
    ["dyn", count("dyn"), "var(--accent)"],
    ["off", count("off"), "color-mix(in srgb, var(--accent) 35%, transparent)"],
  ];
  const total = m.usable || 1;
  const bar = `<div class="ameter" role="img" aria-label="${escapeHtml(fill(a.tiles.usedValue, { used: m.used, total: m.usable }))}">${parts
    .filter(([, n]) => n)
    .map(([, n, color]) => `<i style="width:${((n / total) * 100).toFixed(2)}%;background:${color}"></i>`)
    .join("")}</div>`;
  const sub = fill(a.tiles.usageSub, { dyn: parts[1][1], off: parts[2][1], fixed: parts[0][1], free: m.free });
  return `<div class="tile wide"><span class="label">${escapeHtml(a.tiles.usage)}</span><b>${escapeHtml(fill(a.tiles.usedValue, { used: m.used, total: m.usable }))}</b>${bar}<small>${escapeHtml(sub)}</small></div>`;
}

/** The text under the range: how much is used and free, and the first address that is free. */
export function poolSub(m, a, percent) {
  const text = fill(a.tiles.poolSub, { n: m.poolSize, used: m.poolUsed, free: m.poolSize - m.poolUsed, percent });
  return m.firstFree === null ? text : `${text} · ${fill(a.tiles.poolFirstFree, { ip: intToIp((m.base + m.firstFree) >>> 0) })}`;
}

function tiles(m, t) {
  const a = t.addr;
  const percent = m.poolSize ? Math.round((m.poolUsed / m.poolSize) * 100) : 0;
  // whole addresses of a larger network are too long for the big figures
  const tile = (label, value, sub, meter = "", cls = "") =>
    `<div class="tile${cls}"><span class="label">${escapeHtml(label)}</span><b${m.wider && value.length > 13 ? ' class="long"' : ""}>${escapeHtml(value)}</b>${meter}<small>${escapeHtml(sub)}</small></div>`;
  const meter = (share, color) => `<div class="ameter"><i style="width:${Math.min(100, share * 100).toFixed(1)}%;background:${color}"></i></div>`;
  return `<section class="card sec facts bare t-net"><div class="tiles atiles">
    ${tile(a.tiles.net, `${m.netText}/${m.prefix}`, fill(a.tiles.mask, { mask: m.mask }))}
    ${tile(a.tiles.gateway, m.gateway ?? "–", fill(a.tiles.gatewaySub, { name: m.gatewayName, dhcp: m.dhcp ? a.on : a.off }))}
    ${tile(a.tiles.pool, m.pool ? poolText(m) : a.tiles.noPool, m.pool ? poolSub(m, a, percent) : "", m.pool ? meter(m.poolUsed / (m.poolSize || 1), percent >= 80 ? "var(--warn)" : "var(--accent)") : "")}
    ${usageTile(m, a)}
  </div></section>`;
}

function hintsCard(m, hints, own, t) {
  const a = t.addr;
  const shown = hints.filter((h) => !own.muted.includes(h.id));
  const muted = own.muted.filter((id) => hints.some((h) => h.id === id));
  const body = shown.length
    ? shown
        .map((h) => {
          const values = Object.fromEntries(Object.entries(h.values).map(([k, v]) => [k, escapeHtml(String(v))]));
          return `<div class="ahint ${h.level}"><button class="hbody" data-ahint="${escapeHtml(h.id)}" ${h.jump ? `data-ablock="${escapeHtml(h.jump.net)}" data-an="${h.jump.n}"` : h.n === null ? "disabled" : `data-an="${h.n}"`}><span aria-hidden="true">${{ bad: "⛔", warn: "⚠", info: "ℹ" }[h.level]}</span><span>${fill(a.hints[h.key], values)}</span></button>
            <button class="hx" data-amute="${escapeHtml(h.id)}" title="${escapeHtml(a.hintHideTitle)}">${escapeHtml(a.hintHide)}</button></div>`;
        })
        .join("")
    : `<p class="hint">${escapeHtml(a.hintNone)}</p>`;
  const again = muted.length ? `<div class="muted-row">${escapeHtml(fill(a.hintMuted, { n: muted.length }))} · <button data-aunmute>${escapeHtml(a.hintShowAgain)}</button></div>` : "";
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(a.hintsTitle)}</span></div><div class="ahints">${body}</div>${again}</section>`;
}

const cell_entry = (c) => (c.entry?.name && !c.device ? c.entry.name : "");

function cellHtml(m, c, ctx) {
  const { own, sel } = ctx;
  const ip = `${m.baseText}${c.n}`;
  const d = c.device;
  const blk = blockOf(own, c.n);
  const warn = ctx.hints.some((h) => h.n === c.n && h.level !== "info" && !own.muted.includes(h.id));
  const cls = ["cell", c.pool ? "pool" : "", warn ? "warn" : "", matches(m, c, ctx) ? "" : "dim", sel === c.n ? "sel" : "", blk ? "blk" : "", own.notes[ip] ? "note" : ""].filter(Boolean).join(" ");
  const label = ctx.t.addr.states[c.state];
  const title = [ip, d ? displayName(d, own) : label, cell_entry(c), blk ? fill(ctx.t.addr.inBlock, { name: blk.name }) : "", own.notes[ip] ?? ""].filter(Boolean).join(" · ");
  return `<button class="${cls}" ${blk ? `style="--bc:var(${blk.color})"` : ""} data-aip="${c.n}" data-s="${c.state}" data-k="a${c.n}" title="${escapeHtml(title)}" aria-label="${escapeHtml(`${ip}, ${d ? `${displayName(d, own)}, ` : ""}${label}`)}">${c.n}</button>`;
}

function mapView(m, ctx) {
  const { t } = ctx;
  let html = `<span></span>${[...Array(16).keys()].map((c) => `<span class="collab">${c.toString(16).toUpperCase()}</span>`).join("")}`;
  for (let r = 0; r < 16; r++) {
    html += `<span class="rowlab">.${r * 16}</span>`;
    for (let c = 0; c < 16; c++) html += cellHtml(m, m.cells[r * 16 + c], ctx);
  }
  const lg = t.addr.legend;
  const item = (style, text) => `<span class="alg"><i style="${style}"></i>${escapeHtml(text)}</span>`;
  const legend = [
    item("background:var(--accent)", lg.dyn),
    item("box-shadow:inset 0 0 0 2px var(--accent);background:transparent", lg.off),
    item("background:var(--fixed)", lg.fix),
    item("box-shadow:inset 0 0 0 2px var(--fixed);background:transparent", lg.offfix),
    item("background:var(--ok)", lg.box),
    item("background:var(--accent-soft)", lg.freePool),
    item("background:var(--free)", lg.free),
    item("border:2px dashed var(--ok);background:transparent", lg.plan),
    item("background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn)", lg.res),
    item("background:repeating-linear-gradient(45deg,var(--warn) 0 2px,transparent 2px 4px);box-shadow:inset 0 0 0 1px var(--warn)", lg.hold),
    item("box-shadow:inset 0 0 0 2px var(--muted);background:radial-gradient(circle,var(--muted) 2px,transparent 2.5px)", lg.ext),
    item("background:var(--bad);border-radius:50%", lg.alert),
    item("background:var(--warn);border-radius:50%;width:7px;height:7px", lg.note),
    item("background:var(--free);border-bottom:4px solid var(--b2)", lg.block),
  ].join("");
  return `<div class="agrid" aria-label="${escapeHtml(fill(t.addr.gridLabel, { from: `${m.baseText}0`, to: `${m.baseText}255` }))}">${html}</div><div class="alegend">${legend}</div>`;
}

const SORT_KEYS = ["ip", "name", "vendor", "kind", "status"];

/** The sort value of a row: a list that is compared item by item; rows without a value come last. */
function sortValue(c, key, own) {
  const d = c.device;
  if (key === "name") return [d ? 0 : 1, (d ? displayName(d, own) : (c.entry?.name ?? "")).toLowerCase()];
  if (key === "vendor") return [d?.vendor ? 0 : 1, (d?.vendor ?? "").toLowerCase()];
  if (key === "kind") return [d ? (d.kind === "dyn" ? 1 : 0) : 2, ""];
  if (key === "status") {
    if (!d) return [3, 0];
    if (d.online) return [0, 0];
    const ts = Date.parse(d.lastOnline ?? "");
    return Number.isNaN(ts) ? [2, 0] : [1, -ts];
  }
  return [0, c.n];
}

/** The rows in the order of the choice: by address when none is made; the address breaks every tie. */
export function sortCells(cells, sort, own) {
  const key = SORT_KEYS.includes(sort?.key) ? sort.key : "ip";
  const dir = sort?.dir === -1 ? -1 : 1;
  const cmp = (x, y) => {
    const [x0, x1] = sortValue(x, key, own);
    const [y0, y1] = sortValue(y, key, own);
    if (x0 !== y0) return x0 - y0;
    if (x1 !== y1) return x1 < y1 ? -1 : 1;
    return 0;
  };
  return [...cells].sort((x, y) => dir * cmp(x, y) || x.n - y.n);
}

function statusCell(d, a, t, now) {
  if (!d) return "–";
  if (d.online) return `<span class="st on"><i class="dot on"></i>${escapeHtml(a.online)}</span>`;
  return `<span class="st"><i class="dot"></i>${escapeHtml(a.offline)}<small>${escapeHtml(fill(a.lastSeen, { when: whenText(d.lastOnline, now, t) }))}</small></span>`;
}

function listView(m, ctx) {
  const { t, own, now } = ctx;
  const a = t.addr;
  const sort = SORT_KEYS.includes(ctx.sort?.key) ? ctx.sort : { key: "ip", dir: 1 };
  const withGroups = own.blocks.length > 0;
  const columns = [["ip", a.columns.ip], ["name", a.columns.name], ["vendor", a.columns.vendor], ...(withGroups ? [[null, a.columns.group]] : []), ["kind", a.columns.kind], ["status", a.columns.status]];
  const bySort = sort.key === "ip" && sort.dir === 1;
  let zone = null;
  const rows = sortCells(m.cells.filter((c) => (c.device || c.state === "res" || c.entry) && matches(m, c, ctx)), sort, own)
    .map((c) => {
      const ip = `${m.baseText}${c.n}`;
      const blk = blockOf(own, c.n);
      const note = own.notes[ip] ? `📝 ${escapeHtml(own.notes[ip])}` : "";
      const d = c.device;
      const group = blk ? `<span class="gchip"><i style="background:var(${blk.color})"></i>${escapeHtml(blk.name)}</span>` : "";
      const groupCell = withGroups ? `<td>${group}</td>` : "";
      const rowHints = ctx.hints.filter((h) => h.n === c.n && !own.muted.includes(h.id));
      const flags = rowHints
        .map((h) => {
          const values = Object.fromEntries(Object.entries(h.values).map(([k, v]) => [k, escapeHtml(String(v))]));
          // the whole text stands in the notes above the list: here a mark with it as its title
          const text = fill(a.hints[h.key], values).replace(/<[^>]*>/g, "");
          return `<span class="lflag ${h.level}" role="img" title="${escapeHtml(text)}" aria-label="${escapeHtml(text)}">${{ bad: "⛔", warn: "⚠", info: "ℹ" }[h.level]}</span>`;
        })
        .join("");
      const tone = rowHints.some((h) => h.level === "bad") ? " rowbad" : rowHints.some((h) => h.level === "warn") ? " rowwarn" : "";
      const chips = (badge) => `<span class="achipcol">${badge}${c.pool ? `<span class="pchip" title="${escapeHtml(a.poolTitle)}">${escapeHtml(a.poolChip)}</span>` : ""}</span>`;
      let divider = "";
      if (bySort && m.zones.length > 1) {
        const z = m.zones.find((x) => c.n >= x.from && c.n <= x.to);
        if (z && z.id !== zone) {
          zone = z.id;
          divider = `<tr class="zonerow"><td colspan="${columns.length}"><b>${escapeHtml(a.zones[z.id])}</b> .${z.from} – .${z.to}</td></tr>`;
        }
      }
      const open = (inner, off) =>
        `${divider}<tr class="arow${c.pool ? " pool" : ""}${tone}" data-aip="${c.n}" data-k="a${c.n}"${ctx.sel === c.n ? ' aria-current="true"' : ""}${blk ? ` style="--bc:var(${blk.color})"` : ""}><td class="mono${off ? " offl" : ""}">${ip}</td>${inner}</tr>`;
      if (!d && c.entry) {
        const e = c.entry;
        const cls = { plan: "ok", hold: "warn", ext: "" }[e.kind];
        return open(`<td class="name"><span class="nm">${escapeHtml(e.name || a.nobody)}${flags}</span><small>${escapeHtml(e.note || note.replace("📝 ", ""))}</small></td><td class="vend">–</td>${groupCell}<td>${chips(`<span class="badge ${cls}">${escapeHtml(a.states[e.kind])}</span>`)}</td><td>–</td>`);
      }
      if (!d) {
        return open(`<td class="name muted"><span class="nm">${escapeHtml(a.nobody)}${flags}</span><small>${note}</small></td><td class="vend">–</td>${groupCell}<td>${chips(`<span class="badge warn">${escapeHtml(a.states.res)}</span>`)}</td><td>–</td>`);
      }
      const fixed = d.kind !== "dyn";
      const sub = note || escapeHtml(linkText(d, t));
      const vendor = d.vendor ? escapeHtml(d.vendor) : "–";
      return open(
        `<td class="name${d.online ? "" : " offl"}"><span class="nm">${escapeHtml(displayName(d, own))}${flags}</span><small>${sub}</small></td>
        <td class="vend" title="${vendor}">${vendor}</td>${groupCell}<td>${chips(`<span class="badge ${fixed ? "fix" : "dyn"}">${escapeHtml(fixed ? a.kindFixedShort : a.kindDynamicShort)}</span>`)}</td>
        <td class="nw">${statusCell(d, a, t, now)}</td>`,
        !d.online
      );
    })
    .join("");
  const head = columns
    .map(([key, label]) => {
      if (!key) return `<th scope="col">${escapeHtml(label)}</th>`;
      const on = sort.key === key;
      const arrow = on ? `<i aria-hidden="true">${sort.dir === 1 ? "↑" : "↓"}</i>` : "";
      return `<th scope="col" aria-sort="${on ? (sort.dir === 1 ? "ascending" : "descending") : "none"}"><button class="sortb" data-asort="${key}" data-k="as-${key}" title="${escapeHtml(fill(a.sortBy, { column: label }))}">${escapeHtml(label)}${arrow}</button></th>`;
    })
    .join("");
  return `<div class="tablewrap"><table class="atable"><thead><tr>${head}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns.length}" class="muted">${escapeHtml(a.nothingFound)}</td></tr>`}</tbody></table></div>`;
}

/** The popup of one address: the steps to the one before and after, and the way out, over the detail. */
function detailDialog(m, ctx) {
  const { t, sel } = ctx;
  if (sel === null || sel === undefined || !m.cells[sel]) return "";
  const a = t.addr;
  const ip = `${m.baseText}${sel}`;
  return `<div class="backdrop open" id="a-detail"><div class="dialog adlg" role="dialog" aria-modal="true" aria-label="${escapeHtml(ip)}">
    <div class="adnav"><button class="iconbtn" data-adnav="-1" data-k="ad-prev" aria-label="${escapeHtml(a.prevAddress)}" title="${escapeHtml(a.prevAddress)}">↑</button><button class="iconbtn" data-adnav="1" data-k="ad-next" aria-label="${escapeHtml(a.nextAddress)}" title="${escapeHtml(a.nextAddress)}">↓</button>
      <span class="sp"></span><button class="iconbtn" data-adclose="1" data-k="ad-close" aria-label="${escapeHtml(a.closeDetail)}" title="${escapeHtml(a.closeDetail)}">✕</button></div>
    <div class="adetail">${detail(m, ctx)}</div></div></div>`;
}

export function linkText(d, t) {
  if (d.linkType === "lan") return d.port ? `LAN ${d.port}` : "LAN";
  if (d.linkType === "wlan") return `WLAN${d.band ? ` ${t.addr.bands[d.band] ?? d.band}` : ""}`;
  return "";
}

function ownFields(m, n, d, own, t) {
  const a = t.addr;
  const ip = `${m.baseText}${n}`;
  const blk = blockOf(own, n);
  const alias = d
    ? `<div class="afield"><label for="a-alias">${escapeHtml(a.alias)}</label><input id="a-alias" data-aown="name" data-mac="${escapeHtml(d.mac)}" value="${escapeHtml(own.names[d.mac] ?? "")}" placeholder="${escapeHtml(d.name)}" maxlength="60"></div>`
    : "";
  return `${alias}<div class="afield"><label for="a-note">${escapeHtml(a.note)}</label><textarea id="a-note" data-aown="note" data-ip="${ip}" maxlength="300" placeholder="${escapeHtml(a.notePlaceholder)}">${escapeHtml(own.notes[ip] ?? "")}</textarea></div>
    ${blk ? `<div class="muted small">${fill(a.inYourBlock, { name: `<b style="color:var(${blk.color})">${escapeHtml(blk.name)}</b>`, from: blk.from, to: blk.to })}</div>` : ""}`;
}

/** The entry on an address: what it says, a warning where a device has the address, and the way to change it. */
function entryInfo(m, cell, a) {
  const e = cell.entry;
  const range = e.from === e.to ? `.${e.from}` : `.${e.from} – .${e.to}`;
  const conflict = e.kind === "hold" && cell.device ? `<div class="ahint warn flat"><span class="hbody"><span aria-hidden="true">⚠</span><span>${escapeHtml(fill(a.entries.conflict, { entry: e.name || range, name: cell.device.name }))}</span></span></div>` : "";
  const id = escapeHtml(String(e.id));
  return `<div class="entryinfo"><span class="label">${escapeHtml(a.entries.title)}</span>
    <div><b>${escapeHtml(e.name || a.nobody)}</b> <span class="badge ${{ plan: "ok", hold: "warn", ext: "" }[e.kind]}">${escapeHtml(a.states[e.kind])}</span> <span class="mono muted">${escapeHtml(range)}</span></div>
    ${e.note ? `<div class="muted">${escapeHtml(e.note)}</div>` : ""}${conflict}
    <div class="actions"><button class="btn" data-aentry="edit" data-aid="${id}" data-k="entry-edit">${escapeHtml(a.entries.edit)}</button><button class="btn" data-aentry="del" data-aid="${id}" data-k="entry-del">${escapeHtml(a.entries.delete)}</button></div></div>`;
}

function detail(m, ctx) {
  const { t, own, sel, now } = ctx;
  const a = t.addr;
  const badge = (cls, text) => `<span class="badge ${cls}">${escapeHtml(text)}</span>`;
  if (sel === null || !m.cells[sel]) {
    const rows = ["dyn", "fix", "off", "offfix", "plan", "hold", "ext", "free"]
      .map((s) => `<dt>${escapeHtml(a.states[s])}</dt><dd>${m.cells.filter((c) => c.state === s).length}</dd>`)
      .join("");
    return `<h2>${escapeHtml(a.pick)}</h2><p class="muted">${escapeHtml(a.pickHint)}</p><span class="label spaced">${escapeHtml(a.sameState)}</span><dl>${rows}</dl>`;
  }
  const cell = m.cells[sel];
  const d = cell.device;
  const ip = `${m.baseText}${sel}`;
  const entry = cell.entry;
  const entryBlock = entry ? entryInfo(m, cell, a) : "";
  if (!d) {
    const head = cell.state === "na" ? badge("", a.badges.na) : cell.state === "res" ? badge("warn", a.badges.res) : entry ? badge({ plan: "ok", hold: "warn", ext: "" }[entry.kind], a.badges[entry.kind]) : badge("ok", a.badges.free);
    const text = cell.state === "na" ? a.na : cell.state === "res" ? a.reservedNone : entry ? a.entries.kindNote[entry.kind] : cell.pool ? a.freeInPool : a.freeOutside;
    const actions = cell.state === "na" ? "" : entry ? "" : `<div class="actions"><button class="btn" data-aentry="new" data-an="${sel}" data-k="entry-new">${escapeHtml(a.entries.create)}</button></div><p class="soon">${escapeHtml(a.entries.hint)}</p>`;
    return `<h2><span class="mono">${ip}</span> ${head}</h2><p class="muted">${escapeHtml(text)}</p>${entryBlock}
      ${cell.state === "na" ? "" : ownFields(m, sel, null, own, t)}${actions}`;
  }
  const fixed = d.kind !== "dyn";
  const where = areaOf(m, sel, a);
  const seen = d.online ? t.nowText : whenText(d.lastOnline, now, t);
  const kind = d.kind === "box" ? badge("fix", a.kindBox) : fixed ? badge("fix", a.kindFixed) : badge("dyn", d.fixedKnown ? a.kindDynamic : a.kindDynamicMaybe);
  const warnPool = d.kind === "fix" && cell.pool ? `<div class="ahint warn flat"><span class="hbody"><span aria-hidden="true">⚠</span><span>${escapeHtml(fill(a.poolFixedAdvice, { from: m.wider ? intToIp(m.pool?.start ?? 0) : `.${m.poolFrom}` }))}</span></span></div>` : "";
  const warnOff = d.kind === "fix" && !d.online ? `<div class="ahint info flat"><span class="hbody"><span aria-hidden="true">ℹ</span><span>${escapeHtml(fill(a.offlineFixedAdvice, { when: seen }))}</span></span></div>` : "";
  return `<h2><span class="mono">${ip}</span> ${d.online ? badge("ok", a.online) : badge("", a.offline)}</h2>
    <div class="big">${escapeHtml(displayName(d, own))}</div>
    <div class="muted">${[own.names[d.mac] ? fill(a.boxName, { name: d.name }) : "", d.vendor ?? a.noVendor].filter(Boolean).map(escapeHtml).join(" · ")}</div>
    <dl><dt>${escapeHtml(a.kind)}</dt><dd>${kind}</dd><dt>${escapeHtml(a.area)}</dt><dd>${escapeHtml(where)}</dd>
      <dt>${escapeHtml(a.link)}</dt><dd>${escapeHtml(linkText(d, t) || "–")}</dd><dt>${escapeHtml(a.seen)}</dt><dd>${escapeHtml(seen)}</dd>
      <dt>MAC</dt><dd class="mono">${escapeHtml(d.mac ?? "–")}</dd></dl>
    ${entryBlock}${ownFields(m, sel, d, own, t)}${warnPool}${warnOff}
    <div class="actions">${d.id ? `<button class="btn p" data-dev="${escapeHtml(d.id)}" data-k="open-dev">${escapeHtml(a.openDevice)}</button>` : ""}</div>
    <p class="soon">${escapeHtml(a.ownHint)}</p>`;
}

/** The button in the head of the page: how many groups there are, and the way to the dialog. */
function groupsButton(own, t) {
  const n = own.blocks.length;
  return `<button class="btn" data-agroups="open" data-k="groups-open" aria-haspopup="dialog">${escapeHtml(t.addr.groups.open)}${n ? ` <span class="count">${n}</span>` : ""}</button>`;
}

/** The dialog of the address groups: the list, and a form with one field for an address or a range. */
function groupsDialog(m, ctx) {
  const { t, own, groupDraft } = ctx;
  const g = t.addr.groups;
  const draft = groupDraft ?? { id: null, name: "", range: "", color: BLOCK_COLORS[0] };
  const list = [...own.blocks].sort((x, y) => x.from - y.from);
  const rows = list.length
    ? list
        .map((b) => {
          const size = b.to - b.from + 1;
          const inside = m.cells.filter((c) => c.n >= b.from && c.n <= b.to);
          const usedN = inside.filter((c) => c.device || c.state === "hold" || c.state === "ext").length;
          const planned = inside.filter((c) => c.state === "plan").length;
          const stats = [size === 1 ? g.sizeOne : fill(g.size, { n: size }), fill(g.used, { n: usedN }), planned ? fill(g.planned, { n: planned }) : ""].filter(Boolean).join(" · ");
          const range = size === 1 ? `.${b.from}` : `.${b.from} – .${b.to}`;
          return `<li class="agroup"><i style="background:var(${b.color})"></i><span class="gname"><b>${escapeHtml(b.name)}</b><small>${escapeHtml(stats)}</small></span>
            <span class="mono">${escapeHtml(range)}</span>
            <button class="x" data-agedit="${b.id}" aria-label="${escapeHtml(fill(g.editLabel, { name: b.name }))}" title="${escapeHtml(g.edit)}">✎</button>
            <button class="x" data-adel="${b.id}" aria-label="${escapeHtml(fill(g.deleteLabel, { name: b.name }))}" title="${escapeHtml(g.delete)}">✕</button></li>`;
        })
        .join("")
    : "";
  const colors = BLOCK_COLORS.map(
    (c, i) =>
      `<label class="swatch" title="${escapeHtml(g.colors[i])}"><input type="radio" name="color" value="${c}" ${draft.color === c ? "checked" : ""} aria-label="${escapeHtml(g.colors[i])}"><i style="background:var(${c})"></i></label>`
  ).join("");
  const preview = groupPreview(own, m.baseText, draft, t.addr);
  return `<div class="backdrop open" id="a-groups" data-agroups="backdrop"><div class="dialog groups" role="dialog" aria-modal="true" aria-labelledby="a-gtitle">
    <div class="ghead"><div><h2 id="a-gtitle">${escapeHtml(g.title)}</h2><p class="hint">${escapeHtml(g.lead)}</p></div>
      <button class="x" data-agroups="close" aria-label="${escapeHtml(g.close)}">✕</button></div>
    ${rows ? `<ul class="agroups">${rows}</ul>` : `<p class="hint gnone">${escapeHtml(g.none)}</p>`}
    <form class="groupform" id="a-blockform" autocomplete="off">
      <h3>${escapeHtml(draft.id ? g.editTitle : g.newTitle)}</h3>
      ${draft.id ? `<input type="hidden" name="id" value="${escapeHtml(String(draft.id))}">` : ""}
      <div class="gfields">
        <div class="afield"><label for="a-bn">${escapeHtml(g.name)}</label><input id="a-bn" name="name" maxlength="30" placeholder="${escapeHtml(g.namePlaceholder)}" value="${escapeHtml(draft.name)}"></div>
        <div class="afield"><label for="a-br">${escapeHtml(g.range)}</label><input id="a-br" name="range" class="mono" placeholder="${escapeHtml(g.rangePlaceholder)}" value="${escapeHtml(draft.range)}" inputmode="text"></div>
      </div>
      <p class="gprev ${preview.ok ? "ok" : ""}" id="a-bprev" aria-live="polite">${escapeHtml(preview.text || g.rangeHint)}</p>
      <div class="afield"><span class="label">${escapeHtml(g.color)}</span><div class="swatches" role="radiogroup" aria-label="${escapeHtml(g.color)}">${colors}</div></div>
      <div class="formmsg" role="alert">${ctx.blockMessage ? escapeHtml(ctx.blockMessage) : ""}</div>
      <div class="btn-row"><button type="button" class="btn" data-agroups="close">${escapeHtml(g.close)}</button>${draft.id ? `<button type="button" class="btn" data-agroups="cancel">${escapeHtml(g.cancelEdit)}</button>` : ""}<button class="btn p" type="submit">${escapeHtml(draft.id ? g.save : g.create)}</button></div>
    </form></div></div>`;
}

/** The dialog of a manual entry: the kind, name, address or range and a note. */
function entryDialog(m, ctx) {
  const { t, own, entryDraft } = ctx;
  const e = t.addr.entries;
  const draft = entryDraft ?? { id: null, kind: "hold", name: "", range: "", note: "" };
  const kinds = ENTRY_KINDS.map(
    (k) => `<label class="kind"><input type="radio" name="kind" value="${k}" ${draft.kind === k ? "checked" : ""}><i class="ks ${k}"></i><span><b>${escapeHtml(e.kinds[k])}</b><small>${escapeHtml(e.kindSub[k])}</small></span></label>`
  ).join("");
  const preview = entryPreview(m, own, draft, t.addr);
  return `<div class="backdrop open" id="a-entries"><div class="dialog groups" role="dialog" aria-modal="true" aria-labelledby="a-etitle">
    <div class="ghead"><div><h2 id="a-etitle">${escapeHtml(draft.id ? e.editTitle : e.newTitle)}</h2><p class="hint">${escapeHtml(e.lead)}</p></div>
      <button class="x" data-aentry="close" aria-label="${escapeHtml(e.close)}">✕</button></div>
    <form class="groupform entryform" id="a-entryform" autocomplete="off">
      ${draft.id ? `<input type="hidden" name="id" value="${escapeHtml(String(draft.id))}">` : ""}
      <span class="label">${escapeHtml(e.kind)}</span>
      <div class="kinds" role="radiogroup" aria-label="${escapeHtml(e.kind)}">${kinds}</div>
      <div class="gfields">
        <div class="afield"><label for="a-en">${escapeHtml(e.name)}</label><input id="a-en" name="name" maxlength="40" placeholder="${escapeHtml(e.namePlaceholder)}" value="${escapeHtml(draft.name)}"></div>
        <div class="afield"><label for="a-er">${escapeHtml(e.range)}</label><input id="a-er" name="range" class="mono" placeholder="${escapeHtml(e.rangePlaceholder)}" value="${escapeHtml(draft.range)}"></div>
      </div>
      <p class="gprev ${preview.ok ? "ok" : ""}" id="a-eprev" aria-live="polite">${escapeHtml(preview.text || e.rangeHint)}</p>
      <div class="afield"><label for="a-eno">${escapeHtml(e.note)}</label><input id="a-eno" name="note" maxlength="300" placeholder="${escapeHtml(e.notePlaceholder)}" value="${escapeHtml(draft.note)}"></div>
      <div class="formmsg" role="alert">${ctx.entryMessage ? escapeHtml(ctx.entryMessage) : ""}</div>
      <div class="btn-row"><button type="button" class="btn" data-aentry="close">${escapeHtml(e.close)}</button><button class="btn p" type="submit">${escapeHtml(draft.id ? e.save : e.add)}</button></div>
    </form></div></div>`;
}

function zonesCard(m, t, language) {
  const a = t.addr;
  const zoneTitle = (z) => `${a.zones[z.id]}: .${z.from} – .${z.to}\n${a.zoneNotes[z.id]}\n${fill(a.zoneSplit, { fixed: z.fixed, dynamic: z.dynamic })}`;
  const bar = m.zones.map((z) => `<div class="z-${z.id}" style="flex:${Math.max(1, z.size)}" title="${escapeHtml(zoneTitle(z))}">${escapeHtml(a.zones[z.id])}</div>`).join("");
  const rows = m.zones
    .map((z) => {
      const used = z.fixed + z.dynamic;
      return `<div class="azone"><div class="name"><b>${escapeHtml(a.zones[z.id])}</b><small>.${z.from} – .${z.to} · ${escapeHtml(a.zoneNotes[z.id])}</small></div>
        <div class="ameter" title="${escapeHtml(fill(a.zoneSplit, { fixed: z.fixed, dynamic: z.dynamic }))}"><i style="width:${(z.fixed / (z.size || 1)) * 100}%;background:var(--fixed)"></i><i style="width:${(z.dynamic / (z.size || 1)) * 100}%;background:var(--accent)"></i></div>
        <div class="num"><b>${used}</b> / ${z.size} <span class="muted">· ${z.size ? Math.round((used / z.size) * 100) : 0} %</span></div></div>`;
    })
    .join("");
  return `<section class="card sec"><div class="chead"><span class="label">${escapeHtml(a.zonesTitle)}</span></div>
    <div class="abar">${bar}</div><div class="azones">${rows}</div>${hintNote(a.zonesNote, t)}</section>`;
}

/** The choice of the /24 block, for a network larger than that. */
function blockPicker(m, t) {
  if (!m.wider) return "";
  const b = t.addr.block;
  const options = m.blocks
    .map((x) => {
      const what = [x.devices === 1 ? b.deviceOne : x.devices ? fill(b.devices, { n: x.devices }) : "", x.pool ? b.pool : "", x.box ? b.box : ""].filter(Boolean).join(", ");
      return `<option value="${x.net}"${x.base === m.base ? " selected" : ""}>${escapeHtml(what ? `${x.net} · ${what}` : x.net)}</option>`;
    })
    .join("");
  return `<section class="card sec ablock"><div class="afield"><label for="a-net">${escapeHtml(b.label)}</label><select id="a-net" data-k="a-net">${options}</select></div>
    <p class="hint">${escapeHtml(fill(b.hint, { net: `${m.netText}/${m.prefix}` }))}</p></section>`;
}

/**
 * The page. ctx: { t, language, now, addr, clients, nodes, canWrite } with addr the state of the page: { status, network,
 * own, fixed, filter, query, view, sel, block, blockMessage, progress }.
 */
export function renderAddresses(ctx) {
  const { t, addr, clients, nodes } = ctx;
  const a = t.addr;
  const all = addr.own ?? emptyOwn();
  const model = addr.status === "ready" ? addressModel({ network: addr.network, clients, nodes, fixed: addr.fixed, own: all, block: addr.block }) : null;
  // the entries and groups of the block shown; without a network there are none to sort into blocks
  const own = model ? ownOfBlock(all, model.base, model.home) : all;
  const back = `<div class="phead"><div class="pheadrow">${ctx.subTabs ?? ""}<h1 id="dtitle" tabindex="-1" class="sr">${escapeHtml(a.title)}</h1>
    ${addr.status === "ready" ? `<div class="btn-row tight"><button class="btn" data-aentry="new" data-k="entry-open" aria-haspopup="dialog"><span aria-hidden="true">+</span> ${escapeHtml(a.entries.open)}</button>${groupsButton(own, t)}<button class="btn" data-aexport="scroll" data-k="x-scroll">${escapeHtml(a.export.open)}</button></div>` : ""}</div></div>`;
  if (addr.status === "loading") return `${back}${loadingCard(t)}`;
  if (addr.status === "failed") return `${back}${errorCard(t, a.failed, { retry: "addr-retry" })}`;
  if (!model) return `${back}<div class="card"><div class="empty"><b>${escapeHtml(a.noNetwork)}</b></div></div>`;
  const hints = addressHints(model, { fixedKnown: fixedKnownOf(addr.fixed) });
  const c = { ...ctx, own, sort: addr.sort, filter: addr.filter, query: addr.query, sel: addr.sel, hints, blockMessage: addr.blockMessage, groupDraft: addr.groupDraft, entryDraft: addr.entryDraft, entryMessage: addr.entryMessage };
  const chips = FILTERS.map(
    (f) => `<button class="achip" data-afilter="${f}" data-k="f-${f}" aria-pressed="${addr.filter === f}">${escapeHtml(a.filters[f])}<em>${countFor(model, f, c)}</em></button>`
  ).join("");
  const progress = addr.progress ? `<p class="hint">${escapeHtml(fill(a.reading, addr.progress))}</p>` : "";
  return `${back}${progress}${blockPicker(model, t)}${tiles(model, t)}${hintsCard(model, hints, own, t)}
    <div class="alayout">
      <section class="card sec"><div class="amaphead"><div class="achips" role="group" aria-label="${escapeHtml(a.filterLabel)}">${chips}</div>
          <div class="seg" role="group" aria-label="${escapeHtml(a.viewLabel)}"><button data-aview="map" data-k="v-map" aria-pressed="${addr.view === "map"}">${escapeHtml(a.viewMap)}</button><button data-aview="list" data-k="v-list" aria-pressed="${addr.view === "list"}">${escapeHtml(a.viewList)}</button></div></div>
        <label class="search"><span class="sr">${escapeHtml(a.search)}</span><input type="search" id="a-q" data-k="a-q" placeholder="${escapeHtml(a.search)}" aria-label="${escapeHtml(a.search)}" value="${escapeHtml(addr.query)}"></label>
        ${elsewhereList(elsewhere(model, all, addr.query), t)}
        ${addr.view === "map" ? mapView(model, c) : listView(model, c)}</section>
    </div>
    ${zonesCard(model, t, ctx.language)}${ctx.canWrite && model.dhcp ? poolCard(model, c) : ""}${exportCard(model, c)}${detailDialog(model, c)}${addr.groupsOpen ? groupsDialog(model, c) : ""}${addr.entryOpen ? entryDialog(model, c) : ""}`;
}
