/* A field that picks a device by typing: part of its name, its IPv4 address or its MAC. */

import { escapeHtml, twinTags } from "./shared.js";
import { ic } from "./icons.js";

/**
 * The devices a field offers for what is typed: the box and the repeaters first (as given), then the
 * devices, those online before the others, by name. [{ mac, ip, name, online }]; names that several
 * devices share carry what tells them apart.
 */
export function pickRows(clients, nodes, query, t) {
  const tags = twinTags(clients, t);
  const row = (d) => ({ mac: d.mac, ip: d.ip ?? "", name: tags[d.mac] ? `${d.name} (${tags[d.mac]})` : String(d.name ?? d.mac), online: d.online !== false });
  const devices = clients.map(row).sort((a, b) => b.online - a.online || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const wanted = String(query ?? "").trim().toLowerCase();
  const all = [...nodes.map(row), ...devices];
  return wanted ? all.filter((d) => [d.name, d.ip, d.mac].some((x) => String(x).toLowerCase().includes(wanted))) : all;
}

/** A text with the part that was searched for marked. */
function marked(text, query) {
  const wanted = String(query ?? "").trim().toLowerCase();
  const at = wanted ? text.toLowerCase().indexOf(wanted) : -1;
  if (at < 0) return escapeHtml(text);
  const end = at + wanted.length;
  return `${escapeHtml(text.slice(0, at))}<mark>${escapeHtml(text.slice(at, end))}</mark>${escapeHtml(text.slice(end))}`;
}

/**
 * What a field offers: [{ value, row }]. A field that adds to the filter picks addresses; one that
 * chooses a device picks its MAC and starts with "all devices" (row null) while nothing is typed.
 */
export function pickOptions({ clients, nodes = [], query = "", adds = false }, t) {
  const rows = pickRows(clients, nodes, query, t);
  if (adds) return rows.filter((d) => d.ip).map((row) => ({ value: row.ip, row }));
  const options = rows.map((row) => ({ value: row.mac, row }));
  return String(query).trim() ? options : [{ value: "", row: null }, ...options];
}

/**
 * The list of an open field: { html, active }, the HTML and the id of the option the keys are on.
 */
export function renderPickList({ id, label, clients, nodes = [], query = "", at = 0, adds = false, added = new Set() }, t) {
  const words = t.inet.capture.pick;
  const options = pickOptions({ clients, nodes, query, adds }, t);
  const on = Math.max(0, Math.min(at, options.length - 1));
  const line = ({ value, row }, i) => {
    const attrs = `id="${id}-opt-${i}" role="option" aria-selected="${i === on}" data-dp="${id}" data-dp-value="${escapeHtml(value)}"`;
    if (!row) return `<li ${attrs} class="all"><i></i><span class="nm">${escapeHtml(t.inet.capture.allDevices)}</span></li>`;
    const there = added.has(row.ip) ? `<span class="in">✓ ${escapeHtml(words.inFilter)}</span> · ` : "";
    return `<li ${attrs}${row.online ? "" : ' class="off"'}><i class="${row.online ? "on" : ""}" title="${escapeHtml(row.online ? words.online : words.offline)}"></i><span class="nm">${marked(row.name, query)}</span><small>${there}${marked(row.ip, query)}</small></li>`;
  };
  const body = options.length ? options.map(line).join("") : `<li class="none"><span class="nm">${escapeHtml(words.none)}</span></li>`;
  return { html: `<ul class="clist" id="${id}-list" role="listbox" aria-label="${escapeHtml(label)}">${body}</ul>`, active: options.length ? `${id}-opt-${on}` : "" };
}

/**
 * The field as HTML. `pick` is { id, query, at } while the list of a field is open. `chosen` is the
 * MAC of the chosen device, `added` the addresses that are in the filter already.
 */
export function renderDevicePick({ id, label, placeholder, clients, nodes = [], chosen = "", adds = false, added = new Set(), pick = null, disabled = false }, t) {
  const words = t.inet.capture.pick;
  const open = !disabled && pick?.id === id;
  const name = chosen ? (pickRows(clients, nodes, "", t).find((d) => d.mac === chosen)?.name ?? "") : "";
  const query = open ? pick.query : "";
  const list = open ? renderPickList({ id, label, clients, nodes, query, at: pick.at, adds, added }, t) : null;
  const value = open ? query : name;
  const clear = name && !disabled ? `<button type="button" class="cx" data-dp-clear="${id}" data-k="${id}-clear" aria-label="${escapeHtml(words.clear)}" title="${escapeHtml(words.clear)}">×</button>` : "";
  return `<div class="combo${adds ? " adds" : ""}"><div class="cbox">${ic("search")}<input type="text" class="cin" id="${id}" data-k="${id}" data-devpick="${adds ? "add" : "one"}" data-label="${escapeHtml(name)}" role="combobox" aria-autocomplete="list" aria-expanded="${open}"${list ? ` aria-controls="${id}-list"${list.active ? ` aria-activedescendant="${list.active}"` : ""}` : ""} aria-label="${escapeHtml(label)}" placeholder="${escapeHtml(open && name ? name : placeholder)}" value="${escapeHtml(value)}" autocomplete="off" autocapitalize="off" spellcheck="false"${disabled ? " disabled" : ""} />${clear}</div>${list?.html ?? ""}</div>`;
}
