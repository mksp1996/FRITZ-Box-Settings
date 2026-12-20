/* The network tab of the panel: the filters, the access points and the devices as HTML. */

import {
  TABLE_DAYS,
  sumVolumes,
  BANDS,
  BUSY_UTILIZATION,
  bulkPlan,
  apSummary,
  browseOrder,
  escapeHtml,
  filterMenu,
  isBlocked,
  isWeak,
  panelClients,
  panelGroups,
  rateText,
  signalBars,
} from "./shared.js";
import { ic } from "./icons.js";
import { fill } from "./texts.js";

/** Calendar days between a time and now in local time (yesterday 22:00 is one day at 08:00); null without a time. */
export function calendarDaysSince(iso, now) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(0, Math.round((startOfDay(new Date(now)) - startOfDay(at)) / 86400000));
}

/** "today", "yesterday", "3 days ago": when a time was, in words and calendar days; "unknown" without one. */
export function whenText(iso, now, t) {
  const days = calendarDaysSince(iso, now);
  if (days === null) return t.unknown;
  if (days === 0) return t.today;
  if (days === 1) return t.yesterday;
  return fill(t.daysAgo, { n: days });
}

/**
 * When a time was, with the clock where it is recent: "today, 14:32", "yesterday, 09:10", else the
 * date ("3 Dec", with the year when it is another one); "unknown" without one.
 */
export function whenAt(iso, now, t, language) {
  const days = calendarDaysSince(iso, now);
  if (days === null) return t.unknown;
  const at = new Date(iso);
  if (days <= 1) {
    const clock = at.toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit" });
    return `${days === 0 ? t.today : t.yesterday}, ${clock}`;
  }
  const sameYear = at.getFullYear() === new Date(now).getFullYear();
  return at.toLocaleDateString(language, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
}

/** The name of a filter or of a group in the filter row. */
export function filterName(filter, data, t) {
  if (!filter.startsWith("label:")) return t.filters[filter] ?? filter;
  const id = filter.slice(6);
  return (data?.labels ?? []).find((l) => l.id === id)?.name ?? id;
}

/**
 * The filter row: three fixed chips, the chosen other filter as a chip with ×, and the button
 * for the menu with the rest. It wraps when it must and never scrolls sideways.
 */
export function renderChips(state, t, now, shown = null) {
  const menu = filterMenu(state.data, state.filter, now, state.threshold);
  const fixed = menu.primary.map(
    (f) =>
      `<button class="fchip" data-filter="${f.id}" data-k="f-${f.id}" aria-pressed="${f.id === state.filter}">${escapeHtml(t.filters[f.id])}<b>${f.count}</b></button>`
  );
  let active = "";
  if (menu.active) {
    const name = filterName(menu.active, state.data, t);
    const count = menu.active.startsWith("label:")
      ? (menu.labels.find((l) => `label:${l.id}` === menu.active)?.count ?? 0)
      : (menu.others.find((o) => o.id === menu.active)?.count ?? 0);
    active = `<button class="fchip" data-filter="all" data-k="f-active" aria-pressed="true" aria-label="${escapeHtml(fill(t.removeFilter, { name }))}">${menu.active.startsWith("label:") ? ic("tag") : ""}${escapeHtml(name)}<b>${count}</b><span class="x">${ic("close")}</span></button>`;
  }
  const more = `<button class="fchip more" id="morebtn" data-act="menu" data-k="more" aria-haspopup="menu" aria-expanded="${Boolean(state.menu)}" aria-controls="fmenu" aria-label="${escapeHtml(fill(t.moreLabel, { n: menu.available }))}">${ic("filter")}${escapeHtml(t.more)}<b>${menu.available}</b>${ic("chev")}</button>`;
  // the chips count by status; a search narrows that, and only then the number shown is worth a word
  const chosen = menu.active ? null : menu.primary.find((f) => f.id === state.filter);
  const narrowed = state.query && shown !== null ? `<span class="shown" aria-hidden="true">${escapeHtml(fill(t.shownOf, { shown, total: chosen?.count ?? (state.data?.clients ?? []).length }))}</span>` : "";
  return [...fixed, active, more, narrowed].join("");
}

/** The menu behind "More": the other filters and the groups, each with its count. */
export function renderFilterMenu(state, t, now) {
  if (!state.menu) return "";
  const menu = filterMenu(state.data, state.filter, now, state.threshold);
  const item = (filter, name, count, icon = "") =>
    `<button role="menuitemradio" aria-checked="${state.filter === filter}" data-filter="${escapeHtml(filter)}" tabindex="-1"><span class="ck">${state.filter === filter ? ic("check") : ""}</span>${icon}<span class="t">${escapeHtml(name)}</span><b>${count}</b></button>`;
  const others = menu.others
    .map((o) => item(o.id, t.filters[o.id], o.count) + (o.ignored ? `<span class="fhint">${escapeHtml(t.filterIgnored[o.id] ?? "")}</span>` : ""))
    .join("");
  const labels = menu.labels.map((l) => item(`label:${l.id}`, l.name, l.count, ic("tag"))).join("");
  return `<div class="sheet-scrim" data-act="menu-close"></div>
    <div class="fmenu" id="fmenu" role="menu" aria-label="${escapeHtml(fill(t.moreLabel, { n: menu.available }))}">
      ${others ? `<span class="label" aria-hidden="true">${escapeHtml(t.menuStatus)}</span>${others}` : ""}
      ${labels ? `<span class="label" aria-hidden="true">${escapeHtml(t.menuGroups)}</span>${labels}` : ""}
    </div>`;
}

/** The switches of the "Internet access" entities of the devices in a group. */
export function groupMembers(data, labelId) {
  return (data?.clients ?? []).filter((c) => c.labels?.includes(labelId) && c.actions?.internet_access);
}

/** What the button of a group does now: block all of them if every one may go online, else allow. */
export function groupPlan(data, labelId, hass) {
  const members = groupMembers(data, labelId);
  const plan = bulkPlan(members.map((c) => c.actions.internet_access), hass?.states ?? {});
  const names = new Map(members.map((c) => [c.actions.internet_access, c.name]));
  return { ...plan, names: plan.entities.map((entity) => names.get(entity)) };
}

/** Above the list while a group is the filter: its name and the button for all its devices. */
export function renderGroupBar(state, t, hass) {
  if (!state.filter.startsWith("label:")) return "";
  const id = state.filter.slice(6);
  const label = (state.data?.labels ?? []).find((l) => l.id === id);
  if (!label) return "";
  const count = (state.data?.clients ?? []).filter((c) => c.labels?.includes(id)).length;
  const plan = groupPlan(state.data, id, hass);
  const button = plan.entities.length
    ? `<button class="btn ${plan.block ? "d" : "p"}" data-act="group-bulk">${escapeHtml(plan.block ? t.groupBlockAll : t.groupAllowAll)}</button>`
    : "";
  return `<div class="card groupbar"><span class="ico">${ic("tag")}</span>
    <span class="who"><b>${escapeHtml(label.name)}</b><small>${escapeHtml(fill(t.groupCount, { n: count }))}</small></span>${button}</div>`;
}

export function visibleClients(state, now) {
  return panelClients(state.data, {
    filter: state.filter,
    query: state.query,
    sort: state.sort,
    desc: state.sortDesc,
    now,
    threshold: state.threshold,
    volumes: state.sort === "traffic" ? sumVolumes(state.traffic, TABLE_DAYS) : null,
  });
}

export function renderMeta(state, t, shown) {
  const clients = state.data?.clients ?? [];
  return escapeHtml(
    fill(t.meta, {
      total: clients.length,
      online: clients.filter((c) => c.online).length,
      blocked: clients.filter(isBlocked).length,
      shown,
    })
  );
}

function radioCard(band, radio, t) {
  const busy = (radio.utilization ?? 0) >= BUSY_UTILIZATION;
  const channel =
    typeof radio.channel === "number" ? fill(t.channel, { n: radio.channel }) : "";
  const load =
    typeof radio.utilization === "number"
      ? `<div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${radio.utilization}"><i class="${busy ? "busy" : ""}" style="width:${Math.min(100, radio.utilization)}%"></i></div>
         <div class="top"><span class="${busy ? "busyText" : "muted"}">${escapeHtml(fill(t.load, { n: radio.utilization }))}</span><span class="muted">${typeof radio.noise_dbm === "number" ? escapeHtml(fill(t.noise, { n: radio.noise_dbm })) : ""}</span></div>`
      : "";
  return `<div class="radio"><div class="top"><b>${escapeHtml(BANDS[band] ?? band)}</b><span class="muted">${escapeHtml(channel)}</span></div>${load}</div>`;
}

function groupHead(group, state, t) {
  if (group.node) {
    const sum = apSummary(state.data, group.node);
    const parts = [
      fill(t.summaryWlan, { n: sum.wlan }),
      fill(t.summaryLan, { n: sum.lan }),
      sum.minRate === null ? "" : fill(t.summaryRate, { n: sum.minRate }),
    ].filter(Boolean);
    return {
      icon: group.node.role === "master" ? "router" : "ap",
      title: group.node.name,
      sub: parts.join(" · "),
    };
  }
  if (state.group === "flat") return { icon: "ap", title: t.flat, sub: "" };
  if (state.group === "label") {
    return group.label
      ? { icon: "tag", title: group.label.name, sub: "" }
      : { icon: "help", title: t.groupNone, sub: "" };
  }
  if (state.group === "ap") return { icon: "help", title: t.unassigned, sub: t.unassignedHint };
  return {
    icon: group.key === "lan" ? "lan" : group.key === "none" ? "help" : "wifi",
    title: t.bandGroups[group.key] ?? group.key,
    sub: "",
  };
}

function deviceRow(client, state, t, now) {
  const weak = isWeak(client, state.threshold);
  // in the filter "new" the row says since when the device is known, the reason it is listed
  const since = state.filter === "new" && client.created_at ? fill(t.newSince, { when: whenAt(client.created_at, now, t, state.language) }) : "";
  const line2 = [
    since,
    ...(client.online
      ? [client.ip, client.vendor]
      : [fill(t.lastOnline, { when: whenAt(client.last_online, now, t, state.language) })]),
  ]
    .filter(Boolean)
    .join(" · ");
  const bars = signalBars(client.signal_dbm);
  const level = client.signal_dbm > -65 ? "" : client.signal_dbm > -75 ? "mid" : "low";
  const signal =
    client.link_type === "wlan"
      ? `<span class="bars ${level}" title="${escapeHtml(client.signal_dbm ?? "")} dBm">${[1, 2, 3, 4]
          .map((i) => `<i class="${i <= bars ? "on" : ""}" style="height:${3 + i * 3}px"></i>`)
          .join("")}</span>`
      : "";
  const link = client.link_type === "lan" ? "lan" : client.link_type === "wlan" ? "wifi" : "help";
  const act = (name, label, icon) =>
    `<button type="button" class="rn" data-act="${name}" data-rid="${escapeHtml(client.id)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}: ${escapeHtml(client.name)}">${ic(icon)}</button>`;
  const acts = `${client.entity_id ? act("rename-row", t.rename, "pencil") : ""}${client.online ? "" : act("remove-row", t.removeDevice, "trash")}`;
  // the row opens the device; the actions are buttons of their own beside it, not inside it
  return `<div class="devrow"><button class="dev ${client.online ? "" : "off"}" data-dev="${escapeHtml(client.id)}"${state.sel === client.id ? ' aria-current="true"' : ""}>
    <span class="dot ${client.online ? "on" : ""}"></span>
    <span class="link">${ic(link)}</span>
    <span class="who"><b>${escapeHtml(client.name)}</b><small>${escapeHtml(line2)}</small></span>
    <span class="end">${isBlocked(client) ? `<span class="chip bad">${escapeHtml(t.blockedChip)}</span>` : ""}${client.guest ? `<span class="chip info">${escapeHtml(t.guestChip)}</span>` : ""}<span class="rate">${escapeHtml(rateText(client))}</span>${weak ? `<span class="warnIcon" title="${escapeHtml(fill(t.weakTitle, { dbm: client.signal_dbm }))}">${ic("alert")}</span>` : ""}${signal}</span></button>${acts ? `<span class="acts">${acts}</span>` : ""}</div>`;
}


/** The groups of the list as the page shows them, for the list and for paging on the device page. */
export function listGroups(state, now) {
  const narrowed = state.filter !== "all" || Boolean(state.query);
  return panelGroups(state.data, visibleClients(state, now), state.group, narrowed);
}

/** The devices in the order of the list: the order for paging when the device was opened there. */
export function listOrder(state, now) {
  return browseOrder(listGroups(state, now));
}

export function renderGroups(state, t, now) {
  const groups = listGroups(state, now);
  if (!groups.length) {
    return `<div class="card empty">${ic("search")}<b>${escapeHtml(t.emptyTitle)}</b><span>${escapeHtml(t.emptyHint)}</span></div>`;
  }
  return groups
    .map((group) => {
      const head = groupHead(group, state, t);
      const open = !state.closed.has(group.key);
      const radios =
        group.node && Object.keys(group.node.radios ?? {}).length
          ? `<div class="radios">${Object.entries(group.node.radios)
              .map(([band, radio]) => radioCard(band, radio, t))
              .join("")}</div>`
          : "";
      const rows = group.clients.length
        ? group.clients.map((c) => deviceRow(c, state, t, now)).join("")
        : `<div class="empty"><span>${escapeHtml(t.noDevicesAtAp)}</span></div>`;
      return `<section class="card ap ${open ? "" : "closed"}">
        <button class="ap-head" data-ap="${escapeHtml(group.key)}" aria-expanded="${open}">
          <span class="ico">${ic(head.icon)}</span>
          <span class="who"><b>${escapeHtml(head.title)}</b><small>${escapeHtml(head.sub)}</small></span>
          <span class="count">${group.clients.length}</span><span class="chev">${ic("chev")}</span>
        </button>
        <div class="ap-body">${radios}${rows}</div></section>`;
    })
    .join("");
}
