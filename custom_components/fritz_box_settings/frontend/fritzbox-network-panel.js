/* FRITZ-Box-Settings panel: the whole network in the sidebar, for administrators. */

import {
  formatBytes,
  STALE_STEPS,
  SUB_LABELS,
  WEAK_SIGNAL_DBM,
  errorCard,
  escapeHtml,
  loadingCard,
  rememberNote,
  filterChanged,
  hashParams,
  nearestStep,
  PANEL_FILTERS,
  menuLeft,
  pagerFor,
  isBlocked,
  pageHash,
  panelCounts,
  routeFromHash,
  toggleMac,
  copyText,
} from "./shared.js";
import { fill, panelTexts } from "./texts.js";
import { PANEL_CSS } from "./panel-styles.js";
import { ic } from "./icons.js";
import { applyLook, rememberLook, rememberedLook, renderLookPage, scaleFonts } from "./theme.js";
import {
  groupPlan,
  listOrder,
  renderChips,
  renderFilterMenu,
  renderGroupBar,
  renderGroups,
  renderMeta,
  visibleClients,
} from "./panel-network.js";
import { drawLinks, mapOrder, renderMap } from "./panel-map.js";
import { renderInternet, renderPortsPage, renderVolume } from "./panel-internet.js";
import { renderVpn } from "./panel-vpn.js";
import { gatewayCandidates, renderRoutes } from "./panel-routes.js";
import { captureDefaults, captureForDevice, captureRefreshMs, captureSource, addHost, cleanBpf, defaultInterface, filterToSend, rememberedForms, rememberForms, renderCapture, ringCommand, ringDefaults, triggerDefaults, downloadName } from "./panel-capture.js";
import { diagHead, renderConnection } from "./panel-check.js";
import { renderLog } from "./panel-log.js";
import { renderRadio, renderRadioVerdict } from "./panel-radio.js";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, renderTable } from "./panel-table.js";
import { renderHints } from "./panel-hints.js";
import { enablePlan, isIpv4, renderDevice } from "./panel-device.js";
import { pickOptions, renderPickList } from "./panel-devpick.js";
import { deviceEntities, offRows, usesOf } from "./panel-entities.js";
import { openDialog, openFormDialog, openPasswordDialog, showToast } from "./panel-dialogs.js";
import { sinceText } from "./panel-phone.js";
import { WS_PARTS, localStore, readTimers } from "./phone-model.js";
import { RESTART_POLL_MS, minSec, nextRestart, renderBoxPage, restarted } from "./panel-box.js";
import { renderGponPage } from "./panel-gpon.js";
import { isLastNetwork, passwordRules, qrContent, randomPassword, renderWlan } from "./panel-wlan.js";
import { bannerHidden, hasCore, hideBanner, renderBanner, renderMigrate } from "./panel-migrate.js";

const MIGRATE_FAILED_KEY = "fritz_box_settings_migrate_failed";

/** The failed entities of the last take-over or undo, as kept for this tab. */
function restoreMigrateFailed() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(MIGRATE_FAILED_KEY) ?? "null");
    if (Array.isArray(saved?.list)) return { migrateFailed: saved.list, migrateFailedKind: saved.kind === "undo" ? "undo" : "run" };
  } catch {
    // unreadable: start empty
  }
  return { migrateFailed: [], migrateFailedKind: "run" };
}
import { pickedMacs, renderHidden, renderStale, staleList, visibleStale } from "./panel-cleanup.js";
import { pickable, renderFilterControls, renderPicker, renderPickerHead, renderPreview } from "./panel-filter.js";
import { AddressMethods } from "./panel-address-methods.js";
import { ChartMethods } from "./panel-chart-methods.js";
import { mixin } from "./panel-mixin.js";
import { PhoneMethods } from "./panel-phone-methods.js";
import { captureProgress, renderOverview } from "./panel-overview.js";
import { paletteEntries, paletteItem, paletteMove, renderPalette, renderPaletteList, searchPalette } from "./panel-palette.js";

const DOMAIN = "fritz_box_settings";
const BOX_KEY = `${DOMAIN}_panel_box`;
const VIEW_KEY = `${DOMAIN}_panel_view`;
const HISTORY_REFRESH_MS = 300000;
// the overview reads the box, the routes and the port forwardings at most this often by itself
const OVERVIEW_REFRESH_MS = 300000;
const VPN_HISTORY_REFRESH_MS = 60000;
const PAGE_KEY = "fritz_box_settings_page_size";
const PHONE_HIDDEN_KEY = "fritz_box_settings_phone_hidden";
const VIEWS = ["list", "map"];

function remembered() {
  try {
    return sessionStorage.getItem(BOX_KEY);
  } catch {
    return null;
  }
}

function remember(entryId) {
  try {
    sessionStorage.setItem(BOX_KEY, entryId);
  } catch {
    // a private window may refuse; the choice then only lasts until the next reload
  }
}

/** The rows per page chosen last in this browser. */
function rememberedPageSize() {
  try {
    const size = Number(localStorage.getItem(PAGE_KEY));
    return PAGE_SIZES.includes(size) && localStorage.getItem(PAGE_KEY) !== null ? size : DEFAULT_PAGE_SIZE;
  } catch {
    return DEFAULT_PAGE_SIZE;
  }
}

function rememberPageSize(size) {
  try {
    localStorage.setItem(PAGE_KEY, String(size));
  } catch {
    // without storage the panel starts with the usual size next time
  }
}

/** The view chosen last in this browser, list or map; the list the first time. */
function rememberedView() {
  try {
    const view = localStorage.getItem(VIEW_KEY);
    return VIEWS.includes(view) ? view : "list";
  } catch {
    return "list";
  }
}

/** Whether the phone tab was hidden in this browser for the time FRITZ!Box Telefon is not there. */
function rememberedPhoneHidden() {
  try {
    return localStorage.getItem(PHONE_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

function rememberPhoneHidden(hidden) {
  try {
    if (hidden) localStorage.setItem(PHONE_HIDDEN_KEY, "1");
    else localStorage.removeItem(PHONE_HIDDEN_KEY);
  } catch {
    // without storage the tab is there again next time
  }
}

function rememberView(view) {
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // without storage the panel starts with the list next time
  }
}

/** What the phone page remembers while the panel is open: filters, open rows, the player; nothing is stored. */
function phoneUi() {
  return {
    view: "list",
    filter: "all",
    query: "",
    period: "7",
    tables: { bars: false, heat: false },
    book: null,
    bookQuery: "",
    bookOpen: false,
    bookFilter: "all",
    expanded: new Set(),
    revealed: new Set(),
    play: null,
    dial: null,
    blocked: new Set(),
    busy: new Set(),
    rights: "",
    chosen: null,
    // the own number the call list is narrowed to ("" = all), the phone dial rings (remembered), the timers started here
    own: "",
    dialPhone: "",
    timers: readTimers(localStore()),
    // the last good state of each entity, shown while FRITZ!Box Telefon does not reach the box
    cache: new Map(),
  };
}

/** The element that scrolls the panel: the panel itself, an ancestor of it in Home Assistant, or the page. */
function scrollerOf(el) {
  for (let node = el; node; node = node.parentElement ?? node.getRootNode?.().host ?? null) {
    if (node.nodeType !== 1) continue;
    const overflow = getComputedStyle(node).overflowY;
    if (/(auto|scroll)/.test(overflow) && node.scrollHeight > node.clientHeight) return node;
  }
  return document.scrollingElement ?? document.documentElement;
}

/**
 * The pages of the panel as tabs. The internet tab carries a dot for the state of the line, the
 * clean-up tab says how many devices have been gone for long.
 */
// the logo of the integration, served next to the scripts
const ICON_URL = new URL("./brand/icon.png", import.meta.url).href;

/**
 * The tabs of the panel and the pages under each, in order. A tab with more than one page shows
 * the switch between them at the top of each; the first page is the one a tab opens at first.
 */
export const TAB_GROUPS = {
  overview: ["overview"],
  net: ["net", "wlan", "addresses", "routes"],
  internet: ["internet", "volume", "ports", "vpn"],
  box: ["box", "check", "log", "capture"],
  gpon: ["gpon"],
  phone: ["phone"],
  devices: ["filter", "cleanup", "migrate", "look"],
};
export const TABS = Object.keys(TAB_GROUPS);

/** The tab a page belongs to. */
export function groupOf(page) {
  return TABS.find((group) => TAB_GROUPS[group].includes(page)) ?? "overview";
}

/** The pages of a tab that are offered: VPN where the box tells its connections, switching over while FRITZ!Box Tools is set up (and while that page is open). */
export function pagesOf(group, state) {
  return (TAB_GROUPS[group] ?? []).filter((page) => {
    if (page === "vpn") return Array.isArray(state?.data?.vpn);
    // stays while it is open, so that it does not vanish under a rescan or after a failed one
    if (page === "migrate") return hasCore(state?.migrate) || state?.tab === "migrate";
    if (page === "phone") return Boolean(state?.phoneFound) || !state?.phoneHidden;
    return true;
  });
}

/**
 * The tab an arrow key leads to inside a tab list: left and right (up and down in the bottom bar's
 * sibling lists too) step around, Home and End go to the ends. Null for any other key.
 */
export function tabKeyTarget(tabs, from, key) {
  if (!tabs.length) return null;
  const at = tabs.indexOf(from);
  const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: tabs.length - 1 }[key];
  return to === undefined ? null : tabs[(to + tabs.length) % tabs.length];
}

/**
 * The title of the page that is open. Every page has one with the id "dtitle", and the pages that
 * were open before keep theirs, hidden: the first one found is not the one to focus.
 */
export function pageTitle(root) {
  return [...root.querySelectorAll("#dtitle")].find((el) => !el.closest("[hidden]")) ?? null;
}

/** The pages that have a row of buttons of their own: the switch between the pages stands in that row. */
export const SUBTABS_IN_HEAD = new Set(["addresses", "routes"]);

/** The switch between the pages of the tab of the open page; nothing where the tab has only one. */
export function renderSubTabs(active, t, state = {}) {
  const group = groupOf(active);
  const pages = pagesOf(group, state);
  if (pages.length < 2) return "";
  return `<div class="seg subtabs" role="tablist" aria-label="${escapeHtml(t.tabs[group])}">${pages
    .map((id) => {
      return `<button role="tab" tabindex="${id === active ? 0 : -1}" data-tab="${id}" aria-selected="${id === active}" data-k="sub-${id}">${escapeHtml(t.tabs[SUB_LABELS[id] ?? id])}</button>`;
    })
    .join("")}</div>`;
}

/** The icons of the tabs, shown in the bar at the bottom of a narrow screen. */
const NAV_ICONS = { overview: "home", net: "network", internet: "globe", box: "router", gpon: "network", phone: "phone", devices: "settings" };

/**
 * The tabs. Internet carries a dot for the state of the line, Box one while it restarts or a ring
 * buffer needs a look (red while a capture runs, a blue ring while only a ring buffer does), Phone
 * one while it rings or else the number of new messages. Manage is no tab: it is the gear of the
 * header (renderManage). The phone tab is there while FRITZ!Box Telefon is found; without it, the
 * top bar keeps a paler tab (until it is hidden in this browser) and the bar at the bottom has none.
 * When the open page has no tab here, the first tab is the one in the tab order.
 */
export function renderNav(state, t, { icons = false, bottom = false, stale = 0 } = {}) {
  const line = state.data?.internet;
  const open = groupOf(state.tab);
  const phone = Boolean(state.phoneFound) || (!bottom && !state.phoneHidden);
  const ids = ["overview", "net", "internet", "box", "gpon", ...(phone ? ["phone"] : []), ...(bottom ? ["devices"] : [])];
  const focusable = ids.includes(open) ? open : ids[0];
  const tab = (id, extra = "", label = "", quiet = false) =>
    `<button role="tab"${quiet ? ' class="quiet"' : ""} tabindex="${id === focusable ? 0 : -1}" data-tab="${id}" aria-selected="${id === open}"${label ? ` aria-label="${escapeHtml(label)}"` : ""}>${icons ? `<span class="ni">${ic(NAV_ICONS[id])}${extra}</span><span class="nl">${escapeHtml(t.tabs[id])}</span>` : `${escapeHtml(t.tabs[id])}${extra}`}</button>`;
  const dot = line ? `<i class="dot ${line.connected === false ? "" : "on"}" aria-hidden="true"></i>` : "";
  const label = line ? `${t.tabs.internet}, ${line.connected === false ? t.inet.state.down : t.inet.state.up}` : "";
  const restarting = state.boxRestart && state.boxRestart.phase !== "back";
  const wrong = restarting ? t.boxPage.restarting : state.data?.ring?.problems?.length ? t.ringNav : "";
  // a capture that runs marks the tab too; something wrong goes before it
  const capturing = !wrong && state.data?.ring?.captures?.length ? t.captureNav : "";
  // a ring buffer often runs for days: a quiet ring, behind both of the others
  const buffering = !wrong && !capturing && state.data?.ring?.running ? t.ringRunNav : "";
  const boxNote = wrong || capturing || buffering;
  // the phone tab: a dot while it rings, else the number of new messages (from FRITZ!Box Telefon)
  const ringing = Boolean(state.phoneRinging);
  const unread = Number(state.phoneUnread) > 0 ? Number(state.phoneUnread) : 0;
  const phoneNote = ringing ? t.phone.ringingTab : unread ? fill(t.phone.unread, { n: unread }) : "";
  const phoneExtra = ringing ? `<i class="dot warn" aria-hidden="true"></i>` : unread ? `<em>${unread}</em>` : "";
  return [
    tab("overview"),
    tab("net"),
    tab("internet", dot, label),
    tab("box", boxNote ? `<i class="dot ${wrong ? "warn" : capturing ? "rec" : "buf"}" aria-hidden="true"></i>` : "", boxNote ? `${t.tabs.box}, ${boxNote}` : ""),
    tab("gpon"),
    phone ? tab("phone", phoneExtra, phoneNote ? `${t.tabs.phone}, ${phoneNote}` : "", !state.phoneFound) : "",
    bottom ? tab("devices", stale ? `<em aria-hidden="true">${stale}</em>` : "", stale ? `${t.tabs.devices}, ${fill(t.manageStale, { n: stale })}` : "") : "",
  ].join("");
}

/**
 * The gear of the header that leads to Manage (Include, Clean up, Switch over), with the number of
 * devices gone for long. It is marked as the current page while one of these pages is open.
 */
export function renderManage(state, t, stale) {
  const open = groupOf(state.tab) === "devices";
  const label = stale ? `${t.tabs.devices}, ${fill(t.manageStale, { n: stale })}` : t.tabs.devices;
  return `<button class="iconbtn managebtn" data-tab="devices" data-k="manage"${open ? ' aria-current="page"' : ""} title="${escapeHtml(t.tabs.devices)}" aria-label="${escapeHtml(label)}">${ic("settings")}${stale ? `<em aria-hidden="true">${stale}</em>` : ""}</button>`;
}

/** The line under the title of the header: the name of the box and its model, the model only once when both are the same. */
export function boxSubline(master) {
  if (!master) return "";
  const name = String(master.name ?? "").trim();
  const model = String(master.model ?? "").trim();
  return name && model && name.toLowerCase() !== model.toLowerCase() ? `${name} · ${model}` : name || model;
}

/** What the address page knows of one box: it is all gone when another box is chosen. */
const addrState = () => ({ status: "loading", network: null, own: null, fixed: {}, filter: "all", query: "", view: "map", sort: { key: "ip", dir: 1 }, sel: null, block: null, blockMessage: "", groupsOpen: false, groupDraft: null, entryOpen: false, entryDraft: null, entryMessage: "", progress: null, exportOpts: { free: false, mac: true, map: true, poolNames: true } });

/** The width of the panel up to which the pages are a bar at the bottom: where the content gets its narrow layout too. */
export const COMPACT_WIDTH = 600;

class FritzboxNetworkPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    const route = routeFromHash(globalThis.location?.hash);
    this._state = {
      tab: route.tab,
      cleanup: null,
      cleanupFailed: false,
      cleanupDays: null,
      picked: new Set(),
      filterPage: null,
      filterFailed: false,
      ports: null,
      portsFilter: "all",
      routes: null,
      routesSel: null,
      routesFixed: {},
      devPick: null, // the open list of a field that picks a device: { id, query, at }
      capture: null,
      captureForm: captureDefaults(null),
      ringForm: ringDefaults(null),
      triggerForm: triggerDefaults(null),
      captureSummary: null,
      captureDetecting: false,
      check: null,
      latency: null,
      latencyRange: "day",
      boxHistory: null,
      boxHistoryRange: "day",
      log: null,
      logGroup: "",
      logKind: null,
      data: null,
      filter: "all",
      query: "",
      sort: "name",
      sortDesc: false,
      group: "flat",
      page: 0,
      pageSize: rememberedPageSize(),
      history: null,
      ip: null,
      addr: addrState(),
      traffic: null,
      trafficRange: 7,
      // the span of the card of the overview that lists the devices by data volume: 1 or 7 days
      ovTrafficDays: 1,
      trend: null,
      closed: new Set(),
      sel: route.device,
      threshold: WEAK_SIGNAL_DBM,
      view: rememberedView(),
      menu: false,
      names: true,
      // the device "In the network map" points at
      hl: null,
      // entities switched on in the registry, until Home Assistant shows their state
      enabling: new Set(),
      // what Home Assistant knows of the open device: its entities, where they are used, the labels
      ents: null,
      // the page each tab showed last, opened again by the tab
      lastPage: {},
      box: null,
      boxRestart: null,
      boxReconnect: null,
      wlan: null,
      wlanError: "",
      wlanBusy: new Set(),
      // the guest password: only while the Wi-Fi page shows it, never stored anywhere
      wlanSecret: null,
      wlanReveal: false,
      migrate: null,
      migrateFilter: "all",
      ...restoreMigrateFailed(),
      migrateHidden: false,
      // the phone page: what FRITZ!Box Telefon is there for, and what the page shows of it
      phoneFound: false,
      phoneHidden: rememberedPhoneHidden(),
      phoneUnread: 0,
      phoneRinging: false,
      phoneLive: "",
      phone: phoneUi(),
      phoneMissed: null,
      // the calls of today by kind, for the tile of the overview
      phoneToday: null,
      // the telephone numbers of the box and which of them the provider has registered
      phoneLines: null,
      // the CPU load over the last day, for the tile of the box
      boxSpark: null,
    };
    this._applyParams(route.tab, hashParams(globalThis.location?.hash));
    // the command palette while it is open: { query, sel, groups, back }
    this._pal = null;
    // the device page was opened from the list or the map: back is a step back in the history
    this._openedHere = false;
    this._listScroll = 0;
    this._html = {};
    this._look = rememberedLook();
    this._entries = [];
    this._entryId = null;
    // how FRITZ!Box Telefon is read: null (not known yet), "ws" (its commands) or "entities" (older versions)
    this._phoneApi = null;
    this._phoneLegacy = false;
    this._phoneWs = { entries: [], data: null };
    this._error = null;
    this._unsub = null;
    // counts the subscriptions and the changes of box: what an earlier one still delivers is of no use
    this._epoch = 0;
    this._boxRun = 0;
    this._updatedAt = 0;
    this._onHash = () => {
      // an address outside the panel (the settings of the integration, a logbook) is not ours to draw
      if (this._path && globalThis.location.pathname !== this._path) return;
      this._path = globalThis.location.pathname;
      const state = this._state;
      const next = routeFromHash(globalThis.location.hash);
      const params = hashParams(globalThis.location.hash);
      const box = this._takeBox();
      if (box && box !== this._entryId && this._started) {
        // a link to another box: start over with it, then show what the link asks for
        state.tab = next.tab;
        state.menu = false;
        this._openedHere = false;
        this._switchBox(box, () => {
          state.sel = next.device;
          this._applyParams(next.tab, params);
        });
        this._renderBox();
        return;
      }
      const entered = next.tab !== state.tab;
      const was = state.sel;
      if (entered && state.tab === "wlan") this._dropSecret();
      if (entered && state.tab === "phone") this._phoneStop();
      state.tab = next.tab;
      state.sel = next.device;
      state.menu = false;
      if (!next.device) this._openedHere = false;
      this._applyParams(next.tab, params);
      if (entered) this._enterTab();
      this._update();
      if (state.sel && state.sel !== was) this._showDevicePage();
      else if (!state.sel && was) this._backToList(was);
      if (this._afterNav === "search") {
        this._afterNav = null;
        if (state.tab === "net" && !state.sel) this.shadowRoot.querySelector("#q")?.focus();
      } else if (this._afterNav === "page") {
        // opened from the command palette: the focus goes to the title of the page (a device page does that itself)
        this._afterNav = null;
        if (!state.sel) this._focusPage();
      }
    };
    // Ctrl/⌘ K opens the command palette from anywhere on the page while the panel is shown
    this._onGlobalKey = (event) => {
      if (event.key?.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (!this.getClientRects?.().length || this.shadowRoot.querySelector("#backdrop")?.classList.contains("open")) return;
      event.preventDefault();
      if (this._pal) this._closePalette();
      else this._openPalette();
    };
    this._resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      this._syncCompact();
      this._drawLinks();
      this._placeFilterMenu();
      this._phoneResized();
    });
    this.shadowRoot.addEventListener("click", (event) => this._onClick(event));
    this.shadowRoot.addEventListener("input", (event) => this._onInput(event));
    this.shadowRoot.addEventListener("change", (event) => this._onChange(event));
    this.shadowRoot.addEventListener("keydown", (event) => this._onKey(event));
    // while a button is held down or a choice is open, the timed reading must not draw the page anew
    this.shadowRoot.addEventListener("pointerdown", (event) => this._onPress(event));
    for (const type of ["pointerup", "pointercancel"]) this.shadowRoot.addEventListener(type, () => (this._pressAt = 0));
    this.shadowRoot.addEventListener("submit", (event) => {
      if (!["a-blockform", "a-poolform", "a-entryform"].includes(event.target.id)) return;
      event.preventDefault();
      if (event.target.id === "a-poolform") this._applyPool();
      else if (event.target.id === "a-entryform") this._onEntryForm(event.target);
      else this._onAddressForm(event.target);
    });
    // a note the reader opened stays open when the page is drawn again; "toggle" does not bubble
    this.shadowRoot.addEventListener("toggle", (event) => rememberNote(event.target), true);
    this.shadowRoot.addEventListener("pointermove", (event) => this._onPlot(event));
    this.shadowRoot.addEventListener("pointerleave", () => this._hidePlots());
    this.shadowRoot.addEventListener("pointerover", (event) => this._phoneTip(event));
    this.shadowRoot.addEventListener("focusin", (event) => this._phoneTip(event));
    this.shadowRoot.addEventListener("focusin", (event) => this._onPlotFocus(event));
    this.shadowRoot.addEventListener("focusout", (event) => {
      if (event.target?.classList?.contains("plot")) this._hidePlots();
      this._onDevBlur(event);
    });
    // a press in the list of a device field must not take the focus from the field
    this.shadowRoot.addEventListener("mousedown", (event) => {
      if (event.target?.closest?.(".clist")) event.preventDefault();
    });
    this.shadowRoot.addEventListener("compositionstart", () => (this._composing = true));
    this.shadowRoot.addEventListener("compositionend", () => this._endComposition());
    this.shadowRoot.addEventListener("pointerout", (event) => {
      if (!event.relatedTarget?.closest?.(".plot, .vbar")) this._hidePlots();
    });
  }

  set hass(hass) {
    this._hass = hass;
    const phoneBefore = this._phoneSignature();
    const phoneChanged = this._readPhone();
    this._haDark = hass.themes?.darkMode;
    this._applyLook();
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.hass = hass;
    if (hass.language !== this._language) {
      this._language = hass.language;
      this._build();
    }
    if (!this._started) this._start();
    else {
      this._onHass();
      // the tab and its switch show whether FRITZ!Box Telefon is there, rings or has new messages
      if (this._phoneSignature() !== phoneBefore) this._update();
      else if (phoneChanged && this._state.tab === "phone") this._renderPhone();
    }
    this._phoneSync();
  }

  /** The colours and the size of the type chosen, with light or dark as Home Assistant has it when that is chosen. */
  _applyLook() {
    const system = globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    applyLook(this, this._look, this._haDark, system);
  }

  set narrow(narrow) {
    this._narrow = narrow;
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) menu.narrow = narrow;
  }

  // Home Assistant also hands over the route and the panel config; the panel needs neither.
  set route(_route) {}

  set panel(_panel) {}

  /** The bar at the bottom replaces the top one when the panel is narrow, as the content turns narrow with it. */
  _syncCompact() {
    this.toggleAttribute?.("compact", this.clientWidth > 0 && this.clientWidth <= COMPACT_WIDTH);
  }

  connectedCallback() {
    this._syncCompact();
    globalThis.addEventListener("hashchange", this._onHash);
    // Home Assistant's router pushes addresses without a hashchange
    globalThis.addEventListener("location-changed", this._onHash);
    globalThis.addEventListener("popstate", this._onHash);
    globalThis.addEventListener("keydown", this._onGlobalKey);
    this._clock = setInterval(() => this._tick(), 5000);
    this._callClock = setInterval(() => this._tickCall(), 1000);
    this._recClock = setInterval(() => this._tickRecording(), 1000);
    this._resize?.observe(this);
    if (this._hass && !this._started) this._start();
    if (this._state.boxRestart?.phase === "down") this._pollRestart();
  }

  disconnectedCallback() {
    globalThis.removeEventListener("hashchange", this._onHash);
    globalThis.removeEventListener("location-changed", this._onHash);
    globalThis.removeEventListener("popstate", this._onHash);
    globalThis.removeEventListener("keydown", this._onGlobalKey);
    clearInterval(this._clock);
    clearInterval(this._callClock);
    clearInterval(this._recClock);
    clearTimeout(this._enableTimer);
    clearTimeout(this._captureTimer);
    clearTimeout(this._latencyTimer);
    clearTimeout(this._restartTimer);
    this._dropSecret();
    this._phoneStop();
    this._phoneClearTimers();
    this._resize?.disconnect();
    this._stop();
  }

  get _t() {
    return panelTexts(this._hass?.language);
  }

  async _start() {
    if (this._started || !this._hass) return;
    this._started = true;
    try {
      this._entries = await this._hass.callWS({ type: `${DOMAIN}/entries` });
    } catch (err) {
      this._fail(err);
      return;
    }
    if (!this._entries.length) {
      this._error = "noBox";
      this._update();
      return;
    }
    const asked = this._takeBox();
    if (asked) remember(asked);
    const saved = asked ?? remembered();
    this._entryId = this._entries.some((e) => e.entry_id === saved)
      ? saved
      : this._entries[0].entry_id;
    this._renderBox();
    if (await this._subscribe()) {
      this._enterTab();
      if (this._state.tab !== "migrate") this._loadMigrate({ quiet: true });
    }
  }

  /**
   * The box a link names ("#/vpn?box=<entry>", from a card), or null. It is taken out of the address,
   * so that a box chosen in the panel afterwards stands.
   */
  _takeBox() {
    const hash = globalThis.location?.hash ?? "";
    const { box, ...rest } = hashParams(hash);
    if (!box || !this._entries.some((e) => e.entry_id === box)) return null;
    const query = new URLSearchParams(rest).toString();
    const address = `${globalThis.location.pathname ?? ""}${hash.split("?")[0]}${query ? `?${query}` : ""}`;
    globalThis.history?.replaceState?.(globalThis.history.state, "", address);
    return box;
  }

  /** Ends the subscription, also one that is still on its way. */
  _dropSubscription() {
    this._epoch += 1;
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
  }

  /** Subscribes to the topology of the chosen box; quiet: a failure is the caller's to handle. */
  async _subscribe({ quiet = false } = {}) {
    this._dropSubscription();
    const epoch = this._epoch;
    try {
      const unsub = await this._hass.connection.subscribeMessage(
        (data) => {
          if (epoch !== this._epoch) return;
          if (data.reload) {
            // the options changed somewhere else and the box reloads: this subscription is gone with it
            this._onBoxReload();
            return;
          }
          this._state.data = data;
          this._error = null;
          this._updatedAt = Date.now();
          this._update();
          this._maybeLoadHistory();
          this._maybeLoadBoxSpark();
          if (this._state.tab === "vpn" && Date.now() - (this._vpnHistoryAt ?? 0) > VPN_HISTORY_REFRESH_MS) this._loadVpnHistory();
          if (this._state.tab === "cleanup") this._loadCleanup();
          if (this._state.tab === "addresses" && this._state.addr.status === "ready") this._loadFixed();
        },
        { type: `${DOMAIN}/subscribe_topology`, entry_id: this._entryId }
      );
      if (epoch !== this._epoch) {
        unsub();
        return false;
      }
      this._unsub = unsub;
      return true;
    } catch (err) {
      if (epoch !== this._epoch) return false;
      if (!quiet) this._fail(err);
      return false;
    }
  }

  /**
   * The entry reloads after some changes of the options (showing devices again, the filter) and
   * the subscription belongs to the coordinator that is gone: take it up again once the box is back.
   */
  async _resubscribeAfterReload() {
    const run = this._boxRun;
    this._resubscribing = true;
    try {
      this._dropSubscription();
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        // another box was chosen or the panel was left meanwhile
        if (run !== this._boxRun) return false;
        if (await this._subscribe({ quiet: true })) return true;
      }
      if (run === this._boxRun) this._fail({});
      return false;
    } finally {
      if (run === this._boxRun) this._resubscribing = false;
    }
  }

  /**
   * The options changed somewhere else, for example in the settings of the integration. Take the
   * subscription up again and bring the open filter page up to date: a draft nobody touched is
   * replaced, one with changes stays, with a note that saving it overwrites what changed.
   */
  async _onBoxReload() {
    if (this._resubscribing) return; // the panel's own change: it takes this up itself
    if (!(await this._resubscribeAfterReload())) return;
    const page = this._state.filterPage;
    if (!page) return;
    if (!filterChanged(page.current, page.draft)) {
      await this._loadFilter();
      return;
    }
    try {
      page.current = (await this._ws("filter/preview")).options;
      showToast(this.shadowRoot, this._t.filter.toastChangedElsewhere);
      await this._runPreview();
    } catch (err) {
      this._fail(err);
    }
  }

  /** Fetches what the page just opened needs. */
  _enterTab() {
    if (this._state.tab === "overview") {
      this._loadOverview();
      this._loadGpon();
    }
    else if (this._state.tab === "cleanup") this._loadCleanup();
    else if (this._state.tab === "filter") this._loadFilter();
    else if (this._state.tab === "ports") this._loadPorts();
    else if (this._state.tab === "check") this._loadLatency();
    else if (this._state.tab === "log") this._loadLog();
    else if (this._state.tab === "capture") this._loadCapture();
    else if (this._state.tab === "addresses") this._loadAddresses();
    else if (this._state.tab === "routes") this._loadRoutes();
    else if (this._state.tab === "vpn") this._loadVpnHistory();
    else if (this._state.tab === "box") this._loadBox();
    else if (this._state.tab === "gpon") this._loadGpon();
    else if (this._state.tab === "wlan") this._loadWlan();
    else if (this._state.tab === "migrate") this._loadMigrate();
    else if (this._state.tab === "phone") this._phoneSync({ parts: WS_PARTS });
  }

  /**
   * A command to the box that is chosen now. If another box is chosen before the answer comes, the
   * answer belongs to the old one: the promise then never settles, so nothing of the caller
   * (not its result, not its error handling) touches the state of the new box.
   */
  _ws(type, extra = {}) {
    const entryId = this._entryId;
    const answer = this._hass.callWS({ type: `${DOMAIN}/${type}`, entry_id: entryId, ...extra });
    return answer.then(
      (result) => (this._entryId === entryId ? result : new Promise(() => {})),
      (err) => (this._entryId === entryId ? Promise.reject(err) : new Promise(() => {}))
    );
  }

  /** The sparklines come from the history of the box: read now and then, not with every poll. */
  async _maybeLoadHistory() {
    if (this._historyBusy || (this._historyAt && Date.now() - this._historyAt < HISTORY_REFRESH_MS)) return;
    this._historyBusy = true;
    try {
      const summary = await this._ws("history/summary");
      this._state.history = summary.devices;
      this._state.traffic = summary.traffic ?? {};
      this._historyAt = Date.now();
      if (this._state.trafficRange === 365) this._loadTrafficYear();
      this._update();
    } catch {
      // without a history the table shows no sparklines; the next poll tries again
      this._historyAt = Date.now() - HISTORY_REFRESH_MS + 30000;
    } finally {
      this._historyBusy = false;
    }
  }

  /** The course of the CPU load for the tile of the box: the last day from the box, read only while the overview shows it, now and then. */
  async _maybeLoadBoxSpark() {
    if (this._state.tab !== "overview" || this._boxSparkBusy || (this._boxSparkAt && Date.now() - this._boxSparkAt < HISTORY_REFRESH_MS)) return;
    this._boxSparkBusy = true;
    try {
      const history = await this._ws("box/history", { range: "day" });
      this._state.boxSpark = (history.points ?? []).map((p) => [p[0], p[1]]);
      this._boxSparkAt = Date.now();
      if (this._state.tab === "overview") this._renderOverview();
    } catch {
      // the tile keeps its bar; the next poll tries again after a while
      this._boxSparkAt = Date.now() - HISTORY_REFRESH_MS + 60000;
    } finally {
      this._boxSparkBusy = false;
    }
  }

  /** The traffic of the whole year, read only while the year is shown: the list of devices comes with 35 days. */
  async _loadTrafficYear() {
    if (this._trafficYearBusy) return;
    this._trafficYearBusy = true;
    try {
      this._state.trafficYear = (await this._ws("history/traffic")).traffic ?? {};
    } catch {
      this._state.trafficYear ??= null;
    } finally {
      this._trafficYearBusy = false;
    }
    this._update();
  }

  async _loadCleanup() {
    try {
      const result = await this._ws("cleanup/list");
      const state = this._state;
      state.cleanup = result;
      state.cleanupFailed = false;
      state.cleanupDays ??= nearestStep(result.days);
      const offered = new Set(result.devices.map((d) => d.mac));
      state.picked = new Set([...state.picked].filter((mac) => offered.has(mac)));
      this._update();
    } catch (err) {
      // a list already read stays on screen; a first read that failed is said on the page, with the navigation left
      if (err?.code === "unauthorized") return this._fail(err);
      if (this._state.cleanup) return;
      this._state.cleanupFailed = true;
      this._update();
    }
  }

  /** The port forwardings are read when their page opens, not with every update. */
  async _loadPorts() {
    this._state.ports = null;
    try {
      this._state.ports = await this._ws("ports/list");
    } catch {
      this._state.ports = "failed";
    }
    this._update();
  }

  /** The sessions of the tunnels for their chart: read when the VPN page opens and now and then while it stays open. */
  async _loadVpnHistory() {
    if (this._vpnHistoryBusy) return;
    this._vpnHistoryBusy = true;
    try {
      this._state.vpnHistory = await this._ws("vpn/history");
      this._vpnHistoryAt = Date.now();
    } catch {
      this._state.vpnHistory ??= {};
    } finally {
      this._vpnHistoryBusy = false;
    }
    if (this._state.tab === "vpn") this._update();
  }

  /** The routes are read when their page opens, not with every update. */
  async _loadRoutes() {
    this._state.routes = null;
    this._state.routesDraft = null;
    this._update();
    try {
      this._state.routes = await this._ws("routes/list");
    } catch {
      this._state.routes = "failed";
    }
    this._update();
  }

  _renderRoutes() {
    const state = this._state;
    this._set(
      "routes-view",
      renderRoutes(state.routes, {
        t: this._t,
        canWrite: Boolean(state.data?.can_write),
        busy: state.routesBusy,
        draft: state.routesDraft,
        adding: state.routesAdding,
        // the repeaters are access points, not clients, yet a route may well lead through one
        clients: gatewayCandidates(state.data?.clients, state.data?.nodes),
        sel: state.routesSel,
        fixed: state.routesFixed,
        subTabs: this._subTabs("routes"),
      })
    );
    this._ensureRouteFixed();
  }

  /** Whether the gateway of the selected route has a fixed address: asked once per device, kept for ten minutes. */
  async _ensureRouteFixed() {
    const state = this._state;
    const routes = state.routes?.entries;
    if (!Array.isArray(routes) || !routes.length) return;
    const route = routes.find((r) => r.network === state.routesSel) ?? routes[0];
    const mac = route.device_mac;
    if (!mac) return;
    const known = state.routesFixed[mac];
    if (known && (known.pending || Date.now() - known.at < 600000)) return;
    state.routesFixed[mac] = { pending: true, at: 0, value: null };
    try {
      const { reservation } = await this._ws("device/ip", { mac });
      state.routesFixed[mac] = { at: Date.now(), value: reservation ?? null };
    } catch {
      state.routesFixed[mac] = { at: Date.now(), value: null };
    }
    if (state.tab === "routes") this._renderRoutes();
  }

  /** The form of a new route: the fields are drawn again at every key, the focus stays where it was. */
  _onRouteInput(el) {
    const state = this._state;
    const key = { "r-net": "network", "r-gw": "gateway", "r-metric": "metric" }[el.id];
    state.routesDraft = { ...state.routesDraft, [key]: el.value };
    this._renderRoutes();
    const box = this.shadowRoot.querySelector(`#${el.id}`);
    box?.focus({ preventScroll: true });
    box?.setSelectionRange?.(el.value.length, el.value.length);
  }

  async _addRoute() {
    const state = this._state;
    const draft = state.routesDraft;
    if (!draft || state.routesAdding) return;
    const net = draft.network.trim();
    state.routesAdding = true;
    this._renderRoutes();
    try {
      state.routes = await this._ws("routes/add", { network: net, gateway: draft.gateway.trim(), metric: Number(draft.metric) });
      state.routesDraft = null;
      showToast(this.shadowRoot, fill(this._t.routesPage.toastAdded, { name: net }));
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    } finally {
      state.routesAdding = false;
      this._renderRoutes();
    }
  }

  async _deleteRoute(network) {
    const state = this._state;
    const text = this._t.routesPage;
    const route = state.routes?.entries?.find((r) => r.network === network);
    const ok = await openDialog(this.shadowRoot, this._t, {
      title: text.delete.title,
      body: fill(text.delete.body, { net: network, gateway: route?.gateway ?? "" }),
      ok: text.delete.ok,
      danger: true,
    });
    if (!ok) return;
    state.routesBusy = new Set([...(state.routesBusy ?? []), network]);
    this._renderRoutes();
    try {
      state.routes = await this._ws("routes/delete", { network });
      showToast(this.shadowRoot, fill(text.toastDeleted, { name: network }));
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    } finally {
      state.routesBusy = new Set([...state.routesBusy].filter((id) => id !== network));
      this._renderRoutes();
    }
  }

  /** Switches a route; the button waits until the box shows it in the new state. */
  async _switchRoute(network, enabled) {
    const state = this._state;
    state.routesBusy = new Set([...(state.routesBusy ?? []), network]);
    this._renderRoutes();
    const text = this._t.routesPage;
    try {
      const result = await this._ws("routes/switch", { network, enabled });
      state.routes = result;
      showToast(this.shadowRoot, fill(enabled ? text.toastOn : text.toastOff, { name: network }));
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    } finally {
      state.routesBusy = new Set([...state.routesBusy].filter((id) => id !== network));
      this._renderRoutes();
    }
  }

  _storage() {
    try {
      return localStorage;
    } catch {
      return null;
    }
  }

  /** Keeps the settings of the capture page in this browser for the next time. */
  _rememberForms() {
    rememberForms(this._storage(), this._state.captureForm);
  }

  /** The recordings are read when the capture page opens and while one runs. */
  async _loadCapture() {
    clearTimeout(this._captureTimer);
    try {
      const state = this._state;
      const first = !state.capture || state.capture === "failed";
      state.capture = await this._ws("capture/status");
      // a device chosen before the page was read (from its page, the palette or a link) stays chosen
      if (first) state.captureForm = { ...captureDefaults(state.capture.limits), mac: state.captureForm.mac };
      // what was chosen last in this browser comes before the defaults
      if (first) {
        const clients = state.data?.clients;
        const kept = rememberedForms(this._storage(), { capture: state.captureForm }, state.capture.interfaces, clients ? clients.map((d) => d.mac) : null, state.capture.repeaters);
        state.captureForm = kept.capture;
      }
      // the settings of the ring buffers may be changed on the device too: follow them, unless
      // something typed here has not been saved yet
      const ringGone = state.ringForm.source !== captureSource(state.capture, state.ringForm.source).source;
      if (first || ringGone || !state.ringForm.dirty) state.ringForm = ringDefaults(state.capture, state.ringForm.source);
      if (first || !state.triggerForm?.dirty) state.triggerForm = triggerDefaults(state.capture);
      // the box may offer other interfaces than last time, a repeater may be gone: keep what is still there
      const source = captureSource(state.capture, state.captureForm.source);
      state.captureForm.source = source.source;
      if (!source.interfaces.some((i) => i.id === state.captureForm.interface)) {
        state.captureForm.interface = defaultInterface(source.interfaces);
      }
      if (first && state.captureForm.mac) state.captureForm = captureForDevice(state.captureForm, state.captureForm.mac, source.interfaces);
    } catch {
      this._state.capture = "failed";
    }
    if (!this._inUse()) this._update();
    // read again while the page is open: quickly while something records, now and then otherwise, so a
    // capture started elsewhere (an action, an automation, the button of the ring buffer) shows up too
    if (this._state.tab === "capture") this._captureTimer = setTimeout(() => this._loadCapture(), captureRefreshMs(this._state.capture));
  }

  /** The course of the connection is read when the page opens, and again every minute while it is open and recorded. */
  async _loadLatency() {
    clearTimeout(this._latencyTimer);
    try {
      this._state.latency = await this._ws("diagnose/latency");
    } catch {
      this._state.latency = "failed";
    }
    this._update();
    if (this._state.tab === "check" && this._state.latency?.enabled) {
      this._latencyTimer = setTimeout(() => this._loadLatency(), 60000);
    }
  }

  async _switchLatency(enabled) {
    const state = this._state;
    try {
      state.latency = await this._ws("diagnose/latency/switch", { enabled });
      this._update();
      clearTimeout(this._latencyTimer);
      if (state.latency.enabled) this._latencyTimer = setTimeout(() => this._loadLatency(), 5000);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  async _loadLog() {
    const state = this._state;
    const group = state.logGroup;
    try {
      const log = await this._ws("diagnose/log", group ? { group } : {});
      if (state.logGroup === group) state.log = log;
    } catch {
      state.log = "failed";
    }
    this._update();
  }

  async _runCheck() {
    this._state.check = "running";
    this._update();
    try {
      this._state.check = await this._ws("diagnose/check");
    } catch {
      this._state.check = "failed";
    }
    this._update();
  }

  async _onCapture(ds) {
    const t = this._t;
    const c = t.inet.capture;
    const state = this._state;
    // a device this box does not know (remembered from another one) is not shown as chosen: no filter
    const known = (mac) => mac && (!state.data?.clients || state.data.clients.some((d) => d.mac === mac));
    try {
      if (ds.act === "cap-start") {
        const form = state.captureForm;
        state.capture = await this._ws("capture/start", { interface: form.interface, seconds: form.seconds, mb: form.mb, ...(known(form.mac) ? { mac: form.mac } : {}), ...(form.source ? { source: form.source } : {}), ...(filterToSend(form) ? { bpf: filterToSend(form) } : {}) });
        showToast(this.shadowRoot, c.toastStarted);
        this._update();
        this._captureTimer = setTimeout(() => this._loadCapture(), 1000);
      } else if (ds.act === "cap-device") {
        // the same address as a link to the capture of a device: "#/capture?mac=…"
        globalThis.location.hash = pageHash("capture", { mac: this._selected()?.mac ?? "" });
        return;
      } else if (ds.act === "cap-detect") {
        state.captureDetecting = true;
        this._update();
        try {
          const found = await this._ws("capture/bands");
          state.capture = found;
          const names = Object.entries(found.bands).map(([id, band]) => `${found.interfaces.find((i) => i.id === id)?.label ?? id} = ${t.bandGroups[band] ?? band}`);
          const open = found.undecided.map((id) => found.interfaces.find((i) => i.id === id)?.label ?? id);
          showToast(this.shadowRoot, names.length ? fill(c.detectDone, { found: names.join(", "), open: open.length ? fill(c.detectOpen, { names: open.join(", ") }) : "" }) : c.detectNone);
        } finally {
          state.captureDetecting = false;
          this._update();
        }
      } else if (ds.act === "cap-sum-close") {
        const name = state.captureSummary?.name;
        state.captureSummary = null;
        this._update();
        // back to the file it was about
        this.shadowRoot.querySelector(`[data-act="cap-sum"][data-name="${CSS.escape(name ?? "")}"]`)?.focus();
      } else if (ds.act === "cap-sum") {
        state.captureSummary = { name: ds.name, data: await this._ws("capture/summary", { name: ds.name }) };
        this._update();
      } else if (ds.act === "cap-ring-start" || ds.act === "cap-ring-config") {
        const form = state.ringForm;
        const start = ds.act === "cap-ring-start";
        state.capture = await this._ws(start ? "capture/ring_start" : "capture/ring_configure", ringCommand(form, known(form.mac) ? form.mac : ""));
        state.ringForm = ringDefaults(state.capture, form.source);
        showToast(this.shadowRoot, start ? c.ring.toastStarted : c.ring.toastSettings);
        this._update();
        if (start) this._captureTimer = setTimeout(() => this._loadCapture(), 3000);
      } else if (ds.act === "cap-ring-save-restart") {
        const form = state.ringForm;
        state.capture = await this._ws("capture/ring_configure", ringCommand(form, known(form.mac) ? form.mac : ""));
        state.ringForm = ringDefaults(state.capture, form.source);
        await this._restartRing(form.source);
      } else if (ds.act === "cap-ring-restart") {
        await this._restartRing(ds.source);
      } else if (ds.act === "cap-ring-discard") {
        state.ringForm = ringDefaults(state.capture, state.ringForm.source);
        this._update();
      } else if (ds.act === "cap-ring-pick") {
        state.triggerForm = { ...state.triggerForm, entity: ds.id, state: "", custom: false, dirty: true, open: false };
        this._update();
      } else if (ds.act === "cap-ring-entity-clear") {
        state.triggerForm = { ...state.triggerForm, entity: "", state: "", custom: false, dirty: true, open: false };
        this._update();
        this.shadowRoot.querySelector("#rg-trig")?.focus();
      } else if (ds.act === "cap-ring-trigger") {
        const form = state.triggerForm;
        state.capture = await this._ws("capture/ring_trigger", { entity: String(form.entity).trim(), state: String(form.state).trim(), after: Number(form.after) });
        state.triggerForm = triggerDefaults(state.capture);
        showToast(this.shadowRoot, c.ring.toastTrigger);
        this._update();
      } else if (ds.act === "cap-ring-trigger-remove") {
        state.capture = await this._ws("capture/ring_trigger", { entity: "", state: "", after: Number(state.capture?.ring_trigger?.after ?? 30) });
        state.triggerForm = triggerDefaults(state.capture);
        showToast(this.shadowRoot, c.ring.toastTriggerRemoved);
        this._update();
      } else if (ds.act === "cap-ring-trigger-discard") {
        state.triggerForm = triggerDefaults(state.capture);
        this._update();
      } else if (ds.act === "cap-bpf-clear") {
        if (ds.form === "rg") Object.assign(state.ringForm, { bpf: "", dirty: true });
        else state.captureForm.bpf = "";
        this._rememberForms();
        this._update();
      } else if (ds.act === "cap-ring-stop") {
        const ended = await this._ws("capture/ring_stop", ds.source ? { source: ds.source } : {});
        showToast(this.shadowRoot, ended?.saved ? c.ring.toastSaved : ended?.held ? c.ring.toastNotSaved : c.ring.toastNothing);
        await this._loadCapture();
      } else if (ds.act === "cap-ring-drop") {
        const from = captureSource(state.capture, ds.source ?? "");
        const ring = from.ring;
        if (!ring?.active) return;
        const ok = await openDialog(this.shadowRoot, t, {
          title: fill(c.ring.dropTitle, { name: from.name || c.box }),
          body: fill(c.ring.dropBody, { seconds: Math.round(ring.seconds), size: formatBytes(ring.bytes, this._hass?.language) }),
          ok: c.ring.dropOk,
          danger: true,
        });
        if (!ok) return;
        await this._ws("capture/ring_stop", { ...(ds.source ? { source: ds.source } : {}), discard: true });
        showToast(this.shadowRoot, c.ring.toastDropped);
        await this._loadCapture();
      } else if (ds.act === "cap-ring-save") {
        state.capture = await this._ws("capture/ring_save", ds.source ? { source: ds.source } : {});
        showToast(this.shadowRoot, c.ring.toastSaved);
        this._update();
      } else if (ds.act === "cap-stop") {
        await this._ws("capture/stop", ds.source ? { source: ds.source } : {});
        await this._loadCapture();
      } else if (ds.act === "cap-dismiss") {
        await this._ws("capture/dismiss", { failure: ds.id });
        await this._loadCapture();
      } else if (ds.act === "cap-del") {
        const ok = await openDialog(this.shadowRoot, t, { title: c.deleteTitle, body: c.deleteBody, list: [ds.name], ok: c.delete, danger: true });
        if (!ok) return;
        await this._ws("capture/delete", { name: ds.name });
        if (state.captureSummary?.name === ds.name) state.captureSummary = null;
        await this._loadCapture();
      } else if (ds.act === "cap-dl") {
        const response = await this._hass.fetchWithAuth(`${state.capture.url}${encodeURIComponent(ds.name)}`);
        if (!response.ok) throw new Error(String(response.status));
        const link = document.createElement("a");
        link.href = URL.createObjectURL(await response.blob());
        link.download = downloadName(state.capture.files.find((f) => f.name === ds.name) ?? { name: ds.name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
      }
    } catch (err) {
      const busy = err?.code === "busy";
      let message = fill(t.toastFailed, { error: err?.message ?? err });
      if (busy) message = ds.act.startsWith("cap-ring") ? c.ring.toastBusy : c.toastBusy;
      else if (err?.code === "invalid" && ds.act.startsWith("cap-ring-trigger")) message = c.ring.toastTriggerInvalid;
      else if (err?.code === "invalid_filter") message = c.filter.toast;
      else if (err?.code === "ring_total") message = fill(c.ring.toastTotal, { mb: state.capture?.limits?.ring_max_mb ?? 500 });
      showToast(this.shadowRoot, message);
    }
  }

  /** Ends a ring buffer, which saves it, and starts it with the settings as they are now. */
  async _restartRing(source) {
    const c = this._t.inet.capture.ring;
    const from = source ? { source } : {};
    await this._ws("capture/ring_stop", from);
    try {
      this._state.capture = await this._ws("capture/ring_start", from);
    } catch (err) {
      // it is ended now: show that, and why it did not come back
      await this._loadCapture();
      showToast(this.shadowRoot, fill(c.toastRestartFailed, { error: err?.message ?? err }));
      return;
    }
    showToast(this.shadowRoot, c.toastRestarted);
    this._update();
  }

  /** Whether the ring buffers are saved on a reload and a stop; kept at once. */
  async _setRingSaveOnEnd(enabled) {
    const c = this._t.inet.capture.ring;
    this._state.ringSaveOnEnd = enabled;
    this._update();
    try {
      this._state.capture = await this._ws("capture/ring_save_on_end", { enabled });
      showToast(this.shadowRoot, enabled ? c.toastSaveOnEndOn : c.toastSaveOnEndOff);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
    this._state.ringSaveOnEnd = null;
    this._update();
  }

  async _loadFilter() {
    this._state.filterFailed = false;
    try {
      const result = await this._ws("filter/preview");
      this._state.filterPage = {
        current: result.options,
        draft: { ...result.options, filter_devices: [...result.options.filter_devices] },
        preview: result,
        search: "",
      };
      this._update();
    } catch (err) {
      // a refused right is the panel's own screen; any other failure stays on this page, the navigation remains
      if (err?.code === "unauthorized") return this._fail(err);
      this._state.filterPage = null;
      this._state.filterFailed = true;
      this._update();
    }
  }

  _schedulePreview() {
    clearTimeout(this._previewTimer);
    this._previewTimer = setTimeout(() => this._runPreview(), 150);
  }

  async _runPreview() {
    const page = this._state.filterPage;
    if (!page) return;
    const seq = (this._previewSeq = (this._previewSeq ?? 0) + 1);
    try {
      const result = await this._ws("filter/preview", { options: page.draft });
      if (seq !== this._previewSeq) return; // a newer choice has been sent since
      page.preview = result;
      this._renderFilter();
    } catch (err) {
      this._fail(err);
    }
  }

  _stop() {
    this._boxRun += 1;
    this._resubscribing = false;
    this._dropSubscription();
    this._started = false;
  }

  /** "Try again" on the note of a failed read: start over where it failed, or read the open page again. */
  async _retry() {
    this._error = null;
    this._update();
    if (!this._entryId) {
      this._started = false;
      return this._start();
    }
    if (!this._unsub) {
      if (await this._subscribe()) this._enterTab();
      return;
    }
    this._enterTab();
  }

  _fail(err) {
    this._error = err?.code === "unauthorized" ? "admin" : "failed";
    this._update();
  }

  /** Another box was chosen: start over with its data. */
  async _switchBox(entryId, choose = null) {
    this._entryId = entryId;
    remember(entryId);
    this._boxRun += 1;
    this._resubscribing = false;
    this._dropSubscription();
    clearTimeout(this._captureTimer);
    clearTimeout(this._latencyTimer);
    this._state.data = null;
    this._state.sel = null;
    // everything read from the old box, and the marks of reads still on their way
    Object.assign(this._state, {
      history: null, traffic: null, trafficYear: null, trend: null, ip: null,
      vpnHistory: null, addr: addrState(), capture: null, captureSummary: null,
      check: null, latency: null, boxHistory: null, boxSpark: null, log: null, routesSel: null, routesFixed: {}, wlanError: "", devPick: null,
    });
    // a device chosen for a capture belongs to the old box, and so does every mark of a running action
    Object.assign(this._state, {
      captureForm: captureDefaults(null), ringForm: ringDefaults(null), triggerForm: triggerDefaults(null), captureDetecting: false,
      routesAdding: false, routesBusy: new Set(), vpnBusy: new Set(), phoneRinging: false,
    });
    for (const busy of ["_overviewBusy", "_historyBusy", "_boxSparkBusy", "_rescanBusy", "_trafficYearBusy", "_vpnHistoryBusy", "_trendBusy", "_ipBusy", "_fixedBusy"]) this[busy] = false;
    this._historyAt = null;
    this._boxSparkAt = null;
    this._vpnHistoryAt = null;
    this._overviewAt = null;
    this._state.enabling = new Set();
    this._state.ents = null;
    this._entsBusy = false;
    this._state.cleanup = null;
    this._state.cleanupFailed = false;
    this._state.cleanupDays = null;
    this._state.picked = new Set();
    this._state.filterPage = null;
    this._state.ports = null;
    this._state.routes = null;
    this._state.routesDraft = null;
    clearTimeout(this._restartTimer);
    this._dropSecret();
    Object.assign(this._state, { box: null, boxRestart: null, boxReconnect: null, wlan: null, wlanBusy: new Set(), migrate: null, migrateFailed: [], migrateFailedKind: "run", migrateFilter: "all", migrateHidden: false });
    this._setMigrateFailed([], "run");
    this._phoneStop();
    this._phoneClearTimers();
    this._state.phone = phoneUi();
    this._readPhone();
    choose?.();
    this._update();
    if (await this._subscribe()) {
      this._enterTab();
      if (this._state.tab !== "migrate") this._loadMigrate({ quiet: true });
    }
  }

  _onHass() {
    const enabling = this._state.enabling;
    // the entities just switched on are back once Home Assistant shows their state after the reload
    if (enabling.size && [...enabling].every((id) => this._hass.states?.[id])) this._enabled();
    // the switches of the open device and of a group move on their own: draw them again when one did
    const signature = this._actionStates();
    if (signature !== this._signature) {
      this._signature = signature;
      this._renderDetail();
      if (this._state.data && this._state.tab === "net") {
        this._set("groupbar", renderGroupBar(this._state, this._t, this._hass));
      }
    }
    if (this._state.tab === "gpon") this._renderGponPage();
  }

  _selected() {
    return (this._state.data?.clients ?? []).find((c) => c.id === this._state.sel) ?? null;
  }

  _actionStates() {
    const state = this._state;
    const clients = [this._selected()];
    if (state.filter.startsWith("label:")) {
      clients.push(...(state.data?.clients ?? []).filter((c) => c.labels?.includes(state.filter.slice(6))));
    }
    return clients
      .flatMap((c) => Object.values(c?.actions ?? {}))
      .map((id) => `${id}=${this._hass?.states?.[id]?.state ?? "-"}`)
      .join(",");
  }

  _build() {
    const t = this._t;
    const state = this._state;
    this.shadowRoot.innerHTML = `
      <style>${PANEL_CSS}
        [hidden] { display: none !important; }
        .busyText { color: var(--warn); }
        .warnIcon { color: var(--warn); display: inline-flex; }
        .hint { margin: 12px 0 0; font-size: 12px; color: var(--muted); }
        .field { display: grid; gap: 4px; margin-top: 12px; }
        .field input { height: 42px; border-radius: 10px; border: 1px solid var(--input-line); background: var(--surface); padding: 0 12px; font: inherit; color: inherit; }
        .tile.wide { grid-column: 1 / -1; }
        .action select { width: auto; max-width: 55%; }
        .note.big { margin: 16px 0; }
        #box { width: auto; max-width: 220px; height: 36px; }
        .btn-row.tight { margin-top: 0; }
        .muted.spaced { margin: 12px 0 0; }
        .note.bad { background: var(--bad-soft); color: var(--bad); }
        .seg-wrap { margin: 8px 0; }
        .picker { max-height: 360px; overflow: auto; margin-top: 4px; }
        label.row { cursor: pointer; }
        .pickhead { margin-top: 16px; }
        .groupbar { margin-top: 16px; display: flex; align-items: center; gap: 12px; padding: 12px 16px; }
        .groupbar .ico { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--accent-soft); color: var(--accent-hover); flex: none; }
        .groupbar .who { flex: 1; min-width: 0; }
        .groupbar .who b { display: block; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .groupbar .who small { color: var(--muted); font-size: 12px; }
        .fchip svg.i { width: 14px; height: 14px; }
        label.search { display: block; }
        .tools.map .list-only { display: none; }
      </style>
      <div class="app">
        <header class="header">
          <div class="brand">
            <ha-menu-button></ha-menu-button>
            <img class="logo" src="${ICON_URL}" alt="" width="40" height="40">
            <div><b>${t.title}</b><small class="subline"><span id="sub"></span><span class="fresh" id="live-chip" hidden><span class="dot on"></span><span class="t" id="live"></span></span></small></div>
          </div>
          <nav role="tablist" id="nav" aria-label="${t.navLabel}"></nav>
          <div class="header-end">
            <select id="box" aria-label="${t.box}" hidden></select>
            <button class="iconbtn" id="palbtn" data-act="palette" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="${escapeHtml(t.palette.open)}" aria-label="${escapeHtml(t.palette.open)}" hidden>${ic("search")}</button>
            <span id="managehost"></span>
            <a class="iconbtn intlink" href="/config/integrations/integration/${DOMAIN}" data-act="integration" title="${escapeHtml(t.integrationTitle)}" aria-label="${escapeHtml(t.integrationTitle)}">${ic("external")}</a>
          </div>
        </header>
        <div id="callbar"></div>
        <main>
          <div id="migbanner"></div>
          <div id="note"></div>
          <div id="subtabs"></div>
          <div id="overview-view" hidden></div>
          <div id="net-view" hidden>
            <h1 class="sr" id="ltitle" tabindex="-1">${t.tabs.netDevices}</h1>
            <div id="hints"></div>
            <div class="card toolbar">
              <div class="tools" id="tools">
                <label class="search"><span class="sr">${t.search}</span>${ic("search")}<input type="search" id="q" placeholder="${t.search}" title="${t.searchTitle}" aria-label="${t.searchTitle}" aria-describedby="meta" value="${escapeHtml(state.query)}"><kbd aria-hidden="true">/</kbd></label>
                <label class="list-only"><span class="sr">${t.sort}</span><select id="sort">${Object.entries(t.sorts).map(([k, v]) => `<option value="${k}" ${k === state.sort ? "selected" : ""}>${v}</option>`).join("")}</select></label>
                <label class="list-only"><span class="sr">${t.group}</span><select id="group">${Object.entries(t.groups).map(([k, v]) => `<option value="${k}" ${k === state.group ? "selected" : ""}>${v}</option>`).join("")}</select></label>
                <div class="seg viewsw" role="group" aria-label="${t.viewLabel}">${VIEWS.map((v) => `<button data-view="${v}" aria-pressed="${state.view === v}">${ic(v)}${t.views[v]}</button>`).join("")}</div>
              </div>
              <div class="chipwrap">
                <div class="chips" id="chips" role="group" aria-label="${t.filterGroup}"></div>
                <div id="menuhost"></div>
              </div>
              <div class="sr" id="meta" aria-live="polite"></div>
            </div>
            <div id="groupbar"></div>
            <div id="body"></div>
          </div>
          <div id="device-view" hidden></div>
          <div id="internet-view" hidden></div>
          <div id="volume-view" hidden></div>
          <div id="ports-view" hidden></div>
          <div id="vpn-view" hidden></div>
          <div id="check-view" hidden></div>
          <div id="log-view" hidden></div>
          <div id="capture-view" hidden></div>
          <div id="addresses-view" hidden></div>
          <div id="routes-view" hidden></div>
          <div id="box-view" hidden></div>
          <div id="gpon-view" hidden></div>
          <div id="phone-view" hidden></div>
          <div id="wlan-view" hidden></div>
          <div id="migrate-view" hidden></div>
          <div class="col" id="look-view" hidden></div>
          <div class="col" id="cleanup-view" hidden>
            <div class="phead"><h1 class="sr">${t.cleanup.title}</h1></div>
            <section class="card pad">
              <div class="range"><span id="days-head">${t.cleanup.since}</span><div id="days-seg"></div></div>
              <label class="search"><span class="sr">${t.cleanup.search}</span>${ic("search")}<input type="search" id="c-search" placeholder="${t.cleanup.search}" aria-label="${t.cleanup.search}"></label>
              <div id="stale"></div>
            </section>
            <section class="card pad" id="hidden"></section>
          </div>
          <div class="col" id="filter-view" hidden>
            <div class="phead"><h1 class="sr">${t.filter.title}</h1></div>
            <div id="f-controls"></div>
            <section class="card pad" id="f-picker-wrap" hidden>
              <h2>${t.filter.pickTitle}</h2>
              <label class="search"><span class="sr">${t.filter.pickSearch}</span>${ic("search")}<input type="search" id="f-search" placeholder="${t.filter.pickSearch}" aria-label="${t.filter.pickSearch}"></label>
              <div class="selhead" id="f-picker-head"></div>
              <div id="f-picker"></div>
            </section>
            <div id="f-preview"></div>
          </div>
        </main>
      </div>
      <nav role="tablist" id="bnav" aria-label="${t.navLabel}"></nav>
      <div class="backdrop" id="backdrop"><div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-title" id="dialog"></div></div>
      <div class="palscrim" id="palscrim" hidden></div>
      <div class="toast" id="toast" role="status"></div>`;
    const menu = this.shadowRoot.querySelector("ha-menu-button");
    if (menu) {
      menu.hass = this._hass;
      menu.narrow = this._narrow;
    }
    const style = this.shadowRoot.querySelector("style");
    style.textContent = scaleFonts(style.textContent);
    this._html = {};
    this._pal = null;
    this._resize?.observe(this.shadowRoot.querySelector("#body"));
    this._renderBox();
    this._update();
  }

  /**
   * Writes HTML into a part only when it changed, so a poll does not flicker or lose the scroll.
   * A control that had the focus gets it back in the new HTML.
   */
  _set(id, html) {
    const el = this.shadowRoot.querySelector(`#${id}`);
    if (!el || this._html[id] === html) return;
    const active = this.shadowRoot.activeElement;
    const ds = active && el.contains(active) ? active.dataset : null;
    // a character being composed would be written into the field again and again: wait for its end
    if (this._composing && ds?.devpick) return void (this._deferred = true);
    // the title of the page keeps the focus too: it was put there on arriving and the page may be drawn anew soon after
    // a button without a key of its own is found again by its action and the data it carries (page-next, route-delete of one network)
    const sameData = ds?.act ? Object.entries(ds).map(([k, v]) => `[data-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${CSS.escape(v)}"]`).join("") : null;
    const again = ds?.k ? `[data-k="${CSS.escape(ds.k)}"]` : ds?.dev ? `[data-dev="${CSS.escape(ds.dev)}"]` : active?.id === "dtitle" && ds ? "#dtitle" : sameData;
    // the open list of a device field stays where it was scrolled to
    const list = el.querySelector?.(".clist");
    const scrolled = list ? [list.id, list.scrollTop] : null;
    // a tip that is open on a chart stays open: the pointer has not moved, only the drawing was renewed
    const hadTip = Boolean(this._pointer && el.querySelector(".plot .tip:not([hidden]), .vbar .tip:not([hidden])"));
    // a text field keeps the caret too: it may be written anew while someone types in it
    // a button that was pressed and is gone while the page loads or the work runs (retry, run) gets the focus once it is back
    const refocus = this._refocusKey && (!active || ds) ? `[data-k="${CSS.escape(this._refocusKey)}"]` : null;
    const caret = again && typeof active.selectionStart === "number" ? [active.selectionStart, active.selectionEnd] : null;
    // what was folded open stays open
    const open = [...(el.querySelectorAll?.("details[data-keep][open]") ?? [])].map((d) => d.dataset.keep);
    this._html[id] = html;
    // taking the focused element away tells of a lost focus: that is not the reader leaving
    this._drawing = true;
    el.innerHTML = html;
    for (const keep of open) el.querySelector(`details[data-keep="${CSS.escape(keep)}"]`)?.setAttribute("open", "");
    const back = again ? el.querySelector(again) : null;
    back?.focus({ preventScroll: true });
    const returned = refocus && !back ? el.querySelector(refocus) : null;
    if (returned) {
      returned.focus({ preventScroll: true });
      if (this.shadowRoot.activeElement === returned) this._refocusKey = null;
    }
    this._drawing = false;
    if (caret) back?.setSelectionRange?.(...caret);
    const redrawn = scrolled?.[0] ? el.querySelector(`#${scrolled[0]}`) : null;
    if (redrawn) redrawn.scrollTop = scrolled[1];
    if (hadTip) {
      const hit = this.shadowRoot.elementFromPoint?.(this._pointer.x, this._pointer.y);
      if (hit?.closest?.(".plot, .vbar")) this._onPlot({ target: hit, clientX: this._pointer.x });
    }
  }

  /** The parsed data of a chart, kept per element: the pointer moves far more often than a chart is drawn. */
  _chartData(el, key) {
    this._chartCache ??= new WeakMap();
    let cached = this._chartCache.get(el);
    if (!cached || cached.raw !== el.dataset[key]) {
      cached = { raw: el.dataset[key], value: JSON.parse(el.dataset[key]) };
      this._chartCache.set(el, cached);
    }
    return cached.value;
  }

  /** The switch between the pages, for a page that carries it in its own head. */
  _subTabs(tab) {
    return renderSubTabs(tab, this._t, this._state);
  }

  /** In a narrow panel the row of pages scrolls: bring the chosen one into it, without moving the page. */
  _showSubTab() {
    // the page of another tab may still hold its own row, hidden
    const row = [...this.shadowRoot.querySelectorAll(".subtabs")].find((el) => el.offsetParent !== null);
    const chosen = row?.querySelector('[aria-selected="true"]');
    if (!chosen?.getBoundingClientRect) return;
    const outer = row.getBoundingClientRect();
    const inner = chosen.getBoundingClientRect();
    if (inner.right > outer.right) row.scrollLeft += inner.right - outer.right;
    else if (inner.left < outer.left) row.scrollLeft -= outer.left - inner.left;
  }

  _renderBox() {
    const box = this.shadowRoot.querySelector("#box");
    if (!box) return;
    box.hidden = this._entries.length < 2;
    box.innerHTML = this._entries
      .map(
        (e) =>
          `<option value="${escapeHtml(e.entry_id)}" ${e.entry_id === this._entryId ? "selected" : ""}>${escapeHtml(e.title)}</option>`
      )
      .join("");
  }

  /** The running seconds of a call, in the card, the list row and the bar. */
  _tickCall() {
    const els = this.shadowRoot?.querySelectorAll("[data-ph-since]");
    if (!els?.length) return;
    const now = new Date();
    for (const el of els) {
      const text = sinceText(el.dataset.phSince, now);
      if (text && el.textContent !== text) el.textContent = text;
    }
  }

  /** Counts the running captures of the overview down in place: nothing else is drawn anew for it. */
  _tickRecording(now = Date.now()) {
    if (this._state.tab !== "overview") return;
    for (const row of this.shadowRoot.querySelectorAll("[data-rec-ends]")) {
      const { left, percent } = captureProgress(row.dataset.recEnds, Number(row.dataset.recSeconds), now);
      const text = row.querySelector(".recleft");
      const bar = row.querySelector(".recline i");
      if (text) text.textContent = fill(this._t.overview.issues.recording.left, { n: left });
      if (bar) bar.style.width = `${percent}%`;
    }
  }

  _tick() {
    const live = this.shadowRoot.querySelector("#live");
    if (!live || !this._updatedAt) return;
    const n = Math.round((Date.now() - this._updatedAt) / 1000);
    live.textContent = fill(this._t.liveShort, { n });
    live.parentElement.title = fill(this._t.live, { n });
  }

  _update() {
    const root = this.shadowRoot;
    const t = this._t;
    const state = this._state;
    // without a box there is nothing to try again; a failed read or missing rights may change
    const note = this._error ? errorCard(t, t[this._error], { retry: this._error === "noBox" ? "" : "retry" }) : "";
    const ready = Boolean(state.data) && !this._error;
    this._set("note", note || (state.data ? "" : loadingCard(t)));
    const netView = root.querySelector("#net-view");
    if (!netView) return;
    this._readPhone();
    this._renderCallBar(ready);
    const tab = state.tab;
    if (tab !== "capture") state.devPick = null; // an open list does not wait on another page
    state.lastPage[groupOf(tab)] = tab;
    const onDevice = tab === "net" && Boolean(state.sel);
    netView.hidden = !ready || tab !== "net" || onDevice;
    root.querySelector("#device-view").hidden = !ready || !onDevice;
    for (const page of ["overview", "internet", "volume", "ports", "vpn", "box", "gpon", "check", "log", "capture", "phone", "wlan", "addresses", "routes", "cleanup", "filter", "migrate", "look"]) {
      root.querySelector(`#${page}-view`).hidden = !ready || tab !== page;
    }
    root.querySelector("#live-chip").hidden = !ready;
    root.querySelector("#palbtn").hidden = !ready;
    if (!ready && this._pal) this._closePalette(false);
    const stale = ready ? panelCounts(state.data, Date.now(), state.threshold).stale : 0;
    this._set("nav", ready ? renderNav(state, t, { icons: true }) : "");
    this._set("bnav", ready ? renderNav(state, t, { icons: true, bottom: true, stale }) : "");
    this._set("managehost", ready ? renderManage(state, t, stale) : "");
    const drawn = this._html.subtabs;
    this._set("subtabs", ready && !onDevice && !SUBTABS_IN_HEAD.has(tab) ? renderSubTabs(tab, t, state) : "");
    if (drawn !== this._html.subtabs) this._showSubTab();
    this._set("migbanner", ready ? renderBanner(state.migrate, { t, hidden: state.migrateHidden, tab }) : "");
    if (!ready) return;
    const now = Date.now();
    const master = (state.data.nodes ?? []).find((n) => n.role === "master");
    root.querySelector("#sub").textContent = boxSubline(master);
    this._tick();
    if (tab === "overview") return this._renderOverview();
    if (tab === "internet" || tab === "volume" || tab === "ports") return this._renderInternet();
    if (tab === "vpn") return this._renderVpn();
    if (tab === "check" || tab === "log" || tab === "capture") return this._renderDiagnose();
    if (tab === "addresses") return this._renderAddresses();
    if (tab === "routes") return this._renderRoutes();
    if (tab === "box") return this._renderBoxPage();
    if (tab === "gpon") return this._renderGponPage();
    if (tab === "phone") return this._renderPhone();
    if (tab === "wlan") return this._renderWlan();
    if (tab === "migrate") return this._renderMigrate();
    if (tab === "look") return this._set("look-view", renderLookPage(this._look, t));
    if (tab === "cleanup") return this._renderCleanup();
    if (tab === "filter") return this._renderFilter();
    if (onDevice) return this._renderDetail();
    const map = state.view === "map";
    root.querySelector("#tools").classList.toggle("map", map);
    for (const button of root.querySelectorAll(".viewsw [data-view]")) {
      button.setAttribute("aria-pressed", String(button.dataset.view === state.view));
    }
    state.language = this._hass?.language;
    for (const [id, value] of [["sort", state.sort], ["group", state.group]]) {
      const select = root.querySelector(`#${id}`);
      if (select && select.value !== value) select.value = value;
    }
    const listKey = [state.filter, state.query, state.sort, state.sortDesc, state.group, state.pageSize].join("|");
    if (this._listKey !== listKey) state.page = 0;
    this._listKey = listKey;
    const shown = visibleClients(state, now);
    this._set("hints", renderHints(state.data, t));
    this._set("chips", renderChips(state, t, now, shown.length));
    this._set("menuhost", renderFilterMenu(state, t, now));
    this._placeFilterMenu();
    this._set("meta", renderMeta(state, t, shown.length));
    this._set("groupbar", renderGroupBar(state, t, this._hass));
    this._set("body", map ? renderMap(state, t, now, shown) : state.group === "flat" ? renderTable(state, t, now, shown) : renderGroups(state, t, now));
    this._drawLinks();
  }

  /** The lines of the map follow the islands: after each drawing and when the width changes. */
  /** The menu behind "More" hangs under that button, not at the left end of the row of filters. */
  _placeFilterMenu() {
    const root = this.shadowRoot;
    const menu = root.querySelector("#fmenu");
    const button = root.querySelector("#morebtn");
    const row = root.querySelector(".chipwrap");
    if (!menu || !button || !row || typeof getComputedStyle !== "function") return;
    // in a narrow panel the menu is a sheet from the bottom and needs no place
    if (getComputedStyle(menu).position !== "absolute") {
      menu.style.left = "";
      return;
    }
    const r = row.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    menu.style.left = `${menuLeft(r.width, b.left - r.left, b.right - r.left, menu.offsetWidth)}px`;
  }

  _drawLinks() {
    const state = this._state;
    if (state.view !== "map" || state.sel || state.tab !== "net") return;
    drawLinks(this.shadowRoot);
  }

  /** The page of the internet tab that is open: the connection, the data volume or the port forwardings. */
  _renderInternet() {
    const state = this._state;
    const ctx = {
      t: this._t,
      language: this._hass?.language,
      now: Date.now(),
      canWrite: Boolean(state.data?.can_write),
      reconnect: state.boxReconnect,
      traffic: state.trafficRange === 365 ? (state.trafficYear ?? state.traffic) : state.traffic,
      trafficRange: state.trafficRange,
      portsFilter: state.portsFilter,
      clients: state.data?.clients ?? [],
    };
    if (state.tab === "volume") return this._set("volume-view", renderVolume(ctx));
    if (state.tab === "ports") return this._set("ports-view", renderPortsPage(state.ports, ctx));
    this._set("internet-view", renderInternet(state.data?.internet ?? null, ctx));
  }

  _renderVpn() {
    const state = this._state;
    this._set("vpn-view", renderVpn(state.data, { t: this._t, now: Date.now() / 1000, language: this._hass?.language, vpnRange: state.vpnRange, vpnHistory: state.vpnHistory, canWrite: Boolean(state.data?.can_write), busy: state.vpnBusy }));
  }

  /** Switches a WireGuard connection; the button waits until the box shows the new state. */
  async _switchVpn(key, enabled) {
    const state = this._state;
    state.vpnBusy = new Set([...(state.vpnBusy ?? []), key]);
    this._renderVpn();
    const name = state.data?.vpn?.find((c) => c.key === key)?.name ?? "";
    try {
      await this._ws("vpn/switch", { key, enabled });
      showToast(this.shadowRoot, fill(enabled ? this._t.vpnPage.toastOn : this._t.vpnPage.toastOff, { name }));
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    } finally {
      state.vpnBusy = new Set([...state.vpnBusy].filter((id) => id !== key));
      this._renderVpn();
    }
  }

  /** The pages of the box tab that came from the diagnosis: the connection test, the event log, the capture. */
  _renderDiagnose() {
    const t = this._t;
    const state = this._state;
    const language = this._hass?.language;
    if (state.tab === "check") {
      return this._set(
        "check-view",
        diagHead("check", t) +
          renderConnection(state.check, state.latency, { t, language, now: Date.now() / 1000, range: state.latencyRange }) +
          renderRadioVerdict(state.data, { t })
      );
    }
    if (state.tab === "log") return this._set("log-view", diagHead("log", t) + renderLog(state.log, { t, group: state.logGroup, kind: state.logKind }));
    this._set(
      "capture-view",
      diagHead("capture", t) +
        renderCapture(state.capture, {
          t,
          language,
          canWrite: Boolean(state.data?.can_write),
          form: state.captureForm,
          ringForm: state.ringForm,
          triggerForm: state.triggerForm,
          entities: this._entityList(),
          stateText: (id, value) => this._stateText(id, value),
          saveOnEnd: state.ringSaveOnEnd,
          detecting: state.captureDetecting,
          clients: state.data?.clients ?? [],
          nodes: state.data?.nodes ?? [],
          devPick: state.devPick,
          summary: state.captureSummary,
        })
    );
  }

  /** The entities of Home Assistant by name, sorted anew only when their states changed. */
  _entityList() {
    const states = this._hass?.states ?? {};
    if (this._entities?.states !== states) {
      const list = Object.entries(states)
        .map(([id, s]) => ({ id, name: String(s?.attributes?.friendly_name ?? id), state: s?.state, attributes: s?.attributes }))
        .sort((a, b) => a.name.localeCompare(b.name));
      this._entities = { states, list };
    }
    return this._entities.list;
  }

  /** A state of an entity in the words of Home Assistant; the value itself where it has none. */
  _stateText(id, value) {
    const known = this._hass?.states?.[id];
    try {
      return (known && this._hass.formatEntityState?.(known, value)) || value;
    } catch {
      return value;
    }
  }

  _renderCleanup() {
    const state = this._state;
    const t = this._t;
    const days = state.cleanupDays ?? 30;
    this._set(
      "days-seg",
      `<div class="seg" role="radiogroup" aria-labelledby="days-head">${STALE_STEPS.map(
        (n) => `<button role="radio" aria-checked="${n === days}" data-days="${n}">${escapeHtml(fill(t.cleanup[n === 365 ? "year" : "days"], { n }))}</button>`
      ).join("")}</div>`
    );
    this._set("stale", state.cleanupFailed && !state.cleanup
      ? `<div class="empty"><span class="bad-ico">${ic("alert")}</span><b role="alert">${escapeHtml(t.cleanup.loadFailed)}</b><div class="btn-row"><button class="btn p" data-act="cleanup-retry" data-k="cleanup-retry">${escapeHtml(t.retry)}</button></div></div>`
      : renderStale(state, t));
    this._set("hidden", renderHidden(state, t));
  }

  _renderFilter() {
    const page = this._state.filterPage;
    const t = this._t;
    const failed = !page && this._state.filterFailed;
    this._set("f-controls", failed
      ? `<section class="card"><div class="empty"><span class="bad-ico">${ic("alert")}</span><b role="alert">${escapeHtml(t.filter.loadFailed)}</b><div class="btn-row"><button class="btn p" data-act="filter-retry" data-k="filter-retry">${escapeHtml(t.retry)}</button></div></div></section>`
      : renderFilterControls(page, t));
    const wrap = this.shadowRoot.querySelector("#f-picker-wrap");
    if (wrap) wrap.hidden = !page || page.draft.filter_mode === "all";
    this._set("f-picker-head", renderPickerHead(page, t));
    this._set("f-picker", renderPicker(page, t));
    this._set("f-preview", failed ? "" : renderPreview(page, t));
  }

  /** The devices in the order of the view the device was opened from: the order for paging. */
  _order() {
    const state = this._state;
    const now = Date.now();
    return state.view === "map" ? mapOrder(state.data, visibleClients(state, now)) : listOrder(state, now);
  }

  _renderDetail() {
    const state = this._state;
    if (!state.sel || !state.data) return;
    this._set(
      "device-view",
      renderDevice(this._selected(), {
        t: this._t,
        now: Date.now(),
        data: state.data,
        hass: this._hass,
        threshold: state.threshold,
        pager: pagerFor(this._order(), state.sel),
        view: state.view,
        enabling: state.enabling,
        ents: state.ents,
        trend: state.trend,
        ip: state.ip,
        language: this._hass?.language,
      })
    );
    this._maybeLoadTrend();
    this._maybeLoadIp();
    this._maybeLoadEntities();
  }

  /**
   * What Home Assistant knows of the open device: the entities of the integration on it (also the
   * ones that are off), where each is used, and the names of the labels. Read when the page opens
   * and now and then; the registry list is the whole registry, so it is read once per page.
   */
  async _maybeLoadEntities() {
    const client = this._selected();
    const known = this._state.ents;
    if (!client?.device_id || this._entsBusy || !this._hass?.callWS) return;
    if (known?.mac === client.mac && Date.now() - known.at < HISTORY_REFRESH_MS) return;
    this._entsBusy = true;
    const mac = client.mac;
    let ents = { mac, at: Date.now(), rows: null, related: {}, labels: [] };
    try {
      const [registry, labels] = await Promise.all([
        this._hass.callWS({ type: "config/entity_registry/list" }),
        this._hass.callWS({ type: "config/label_registry/list" }).catch(() => []),
      ]);
      const rows = deviceEntities(registry, client);
      const related = {};
      await Promise.all(
        rows.map(async (row) => {
          try {
            related[row.entity_id] = await this._hass.callWS({ type: "search/related", item_type: "entity", item_id: row.entity_id });
          } catch {
            // an entity whose uses cannot be read just shows none
          }
        })
      );
      ents = { mac, at: Date.now(), rows, related, labels };
    } catch {
      // the card says it could not read; the rest of the page is not affected
    } finally {
      this._entsBusy = false;
    }
    this._state.ents = ents;
    if (this._selected()?.mac === mac) this._renderDetail();
  }

  /** Turns one entity of the device on or off in Home Assistant; off asks first, and names where it is used. */
  async _toggleEntity(entityId) {
    const t = this._t;
    const state = this._state;
    const row = state.ents?.rows?.find((r) => r.entity_id === entityId);
    if (!row) return;
    if (row.disabled_by) return this._enable(entityId);
    const uses = usesOf(state.ents.related, entityId);
    const names = uses.map((id) => this._hass.states?.[id]?.attributes?.friendly_name ?? id);
    const ok = await openDialog(this.shadowRoot, t, {
      title: fill(t.ents.offTitle, { name: row.name }),
      body: uses.length ? fill(t.ents.offBodyUsed, { n: uses.length }) : t.ents.offBody,
      list: names.length ? names : null,
      ok: t.ents.offOk,
      danger: true,
    });
    if (!ok) return;
    try {
      const result = await this._hass.callWS({ type: "config/entity_registry/update", entity_id: entityId, disabled_by: "user" });
      row.disabled_by = "user";
      showToast(this.shadowRoot, fill(t.ents.toastOff, { s: typeof result?.reload_delay === "number" ? result.reload_delay : 30 }));
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
    this._renderDetail();
  }

  /** Whether the box always gives the open device the same address: read once when its page opens. */
  async _maybeLoadIp() {
    const client = this._selected();
    const known = this._state.ip;
    if (!client || this._ipBusy || (known?.mac === client.mac && Date.now() - known.at < HISTORY_REFRESH_MS)) return;
    this._ipBusy = true;
    const generation = this._ipGeneration;
    let reservation = null;
    try {
      ({ reservation } = await this._ws("device/ip", { mac: client.mac }));
    } catch {
      // the box did not tell: the page shows no state
    }
    // asked before the address was changed: the answer is old, and a newer read has its own mark
    if (generation !== this._ipGeneration) return;
    this._ipBusy = false;
    this._state.ip = { mac: client.mac, reservation, at: Date.now() };
    if (this._selected()?.mac === client.mac) this._renderDetail();
  }

  /** The history of the open device, read when it is opened and now and then while it stays open. */
  async _maybeLoadTrend() {
    const client = this._selected();
    const trend = this._state.trend;
    if (!client || this._trendBusy) return;
    if (trend?.mac === client.mac && Date.now() - trend.at < HISTORY_REFRESH_MS) return;
    this._trendBusy = true;
    try {
      const data = await this._ws("history/device", { mac: client.mac });
      this._state.trend = { mac: client.mac, data, at: Date.now(), range: trend?.mac === client.mac ? trend.range : "day" };
    } catch {
      this._state.trend = { mac: client.mac, data: null, at: Date.now() - HISTORY_REFRESH_MS + 30000, range: "day" };
    } finally {
      this._trendBusy = false;
    }
    if (this._selected()?.mac === client.mac) this._renderDetail();
  }

  /** A device page was opened or paged to: from the top, with the focus on its name. */
  _showDevicePage() {
    const scroller = scrollerOf(this);
    if (scroller) scroller.scrollTop = 0;
    pageTitle(this.shadowRoot)?.focus({ preventScroll: true });
  }

  /** Back from a device: the list or the map where it was, the focus on the device last open. */
  _backToList(was) {
    const root = this.shadowRoot;
    if (this._reveal) {
      const node = root.querySelector(`.nd[data-dev="${CSS.escape(this._reveal)}"]`);
      this._reveal = null;
      node?.scrollIntoView?.({ block: "center" });
      node?.focus({ preventScroll: true });
      return;
    }
    const scroller = scrollerOf(this);
    if (scroller) scroller.scrollTop = this._listScroll;
    if (this._afterBack === "search") {
      this._afterBack = null;
      root.querySelector("#q")?.focus();
      return;
    }
    root.querySelector(`#body [data-dev="${CSS.escape(was)}"]`)?.focus({ preventScroll: true });
  }

  _openDevice(id) {
    this._listScroll = scrollerOf(this)?.scrollTop ?? 0;
    this._state.hl = null;
    this._openedHere = true;
    globalThis.location.hash = `#/device/${id}`;
  }

  /** Esc closes the menu or the device, the arrows go through the menu and the tab lists, j and k page, / searches. */
  _onPress(event) {
    this._pressAt = Date.now();
    if (event.target?.tagName === "SELECT") this._selectAt = Date.now();
  }

  /** Whether the user is just using a control that drawing anew would take away from under them. */
  _inUse(now = Date.now()) {
    if (this._state.devPick && this._state.tab === "capture") return true;
    if (this._pressAt && now - this._pressAt < 5000) return true;
    return this.shadowRoot.activeElement?.tagName === "SELECT" && now - (this._selectAt ?? 0) < 30000;
  }

  /** Opens the list of a field that picks a device, or takes what is typed into it. */
  _openDevPick(id, query = "", at = 0) {
    this._state.devPick = { id, query, at };
    this._update();
    this.shadowRoot.querySelector(`#${id}-list [aria-selected="true"]`)?.scrollIntoView?.({ block: "nearest" });
  }

  /** Takes what is typed into a device field: only the list is written, the field stays as it is. */
  _typeDevPick(input) {
    const pick = { id: input.id, query: input.value, at: 0 };
    this._state.devPick = pick;
    const box = input.closest?.(".combo");
    if (!box?.insertAdjacentHTML) return this._update();
    const adds = pick.id.endsWith("-bpf-add");
    const form = pick.id.startsWith("rg-") ? this._state.ringForm : this._state.captureForm;
    const data = this._state.data;
    const added = new Set(cleanBpf(form?.bpf).split(" or ").map((part) => part.replace(/^host /, "")));
    const list = renderPickList(
      { ...pick, label: input.getAttribute("aria-label"), clients: data?.clients ?? [], nodes: adds ? (data?.nodes ?? []) : [], adds, added },
      this._t
    );
    box.querySelector(".clist")?.remove();
    box.insertAdjacentHTML("beforeend", list.html);
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", `${pick.id}-list`);
    if (list.active) input.setAttribute("aria-activedescendant", list.active);
    else input.removeAttribute("aria-activedescendant");
    // the page as drawn last is no longer what is there: the next drawing writes it anew
    if (this._html) delete this._html["capture-view"];
  }

  /** A composed character is complete: what waited to be drawn is drawn now. */
  _endComposition() {
    this._composing = false;
    if (!this._deferred) return;
    this._deferred = false;
    this._update();
  }

  /** The focus leaves a device field, for whatever reason: its list goes. */
  _onDevBlur(event) {
    if (this._drawing || !this._state.devPick) return;
    const combo = event.target?.closest?.(".combo");
    if (!combo || combo.contains(event.relatedTarget)) return;
    this._composing = false;
    this._closeDevPick();
  }

  /** The list of a device field goes away; the page need not be drawn for that. */
  _closeDevPick() {
    const pick = this._state.devPick;
    if (!pick) return;
    this._state.devPick = null;
    const input = this.shadowRoot.querySelector(`#${pick.id}`);
    this.shadowRoot.querySelector(`#${pick.id}-list`)?.remove?.();
    if (input) {
      input.value = input.dataset?.label ?? "";
      input.setAttribute("aria-expanded", "false");
    }
    // the page as drawn last is no longer what is there: the next drawing writes it anew
    if (this._html) delete this._html["capture-view"];
  }

  /** What the list of a device field offers, as it is drawn. */
  _devOptions(pick) {
    const adds = pick.id.endsWith("-bpf-add");
    const data = this._state.data;
    return pickOptions({ clients: data?.clients ?? [], nodes: adds ? (data?.nodes ?? []) : [], query: pick.query, adds }, this._t);
  }

  /** A device chosen in one of the fields: the one to narrow to, or one more address for the filter. */
  _pickDevice(id, value) {
    const ring = id.startsWith("rg-");
    const form = ring ? this._state.ringForm : this._state.captureForm;
    if (id.endsWith("-bpf-add")) form.bpf = addHost(form.bpf, value);
    else form.mac = value;
    if (ring) form.dirty = true;
    this._state.devPick = null;
    this._rememberForms();
    this._update();
  }

  /** The keys of a device field: the arrows go through the list, Enter picks, Escape and Tab close it. */
  _onDevKey(event) {
    const id = event.target.id;
    const pick = this._state.devPick?.id === id ? this._state.devPick : null;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!pick) return this._openDevPick(id);
      const n = this._devOptions(pick).length;
      return n ? this._openDevPick(id, pick.query, (pick.at + (event.key === "ArrowDown" ? 1 : -1) + n) % n) : undefined;
    }
    if (!pick) return;
    if (event.key === "Enter") {
      event.preventDefault();
      const option = this._devOptions(pick)[pick.at];
      return option ? this._pickDevice(id, option.value) : undefined;
    }
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault();
      this._closeDevPick();
    }
  }

  /** The list below the field of the trigger goes away; the page need not be drawn for that. */
  _closePicks() {
    if (!this._state.triggerForm?.open) return;
    this._state.triggerForm = { ...this._state.triggerForm, open: false };
    this.shadowRoot.querySelector(".rgpicks")?.remove();
    this.shadowRoot.querySelector("#rg-trig")?.setAttribute("aria-expanded", "false");
  }

  _onKey(event) {
    const root = this.shadowRoot;
    const state = this._state;
    if (event.target?.tagName === "SELECT") this._selectAt = Date.now();
    if (event.target?.dataset?.devpick && !event.ctrlKey && !event.metaKey && !event.altKey) return this._onDevKey(event);
    if (event.key === "Escape" && state.tab === "capture" && state.triggerForm?.open) {
      if (event.target?.classList?.contains("rgpick")) root.querySelector("#rg-trig")?.focus();
      return this._closePicks();
    }
    if (state.tab === "capture" && (event.key === "ArrowDown" || event.key === "ArrowUp") && (event.target?.id === "rg-trig" || event.target?.classList?.contains("rgpick"))) {
      // from the field down into the entities offered, and back up into the field
      const picks = [...root.querySelectorAll(".rgpick")];
      const at = picks.indexOf(event.target);
      if (!picks.length || (at < 0 && event.key === "ArrowUp")) return;
      event.preventDefault();
      const to = event.key === "ArrowDown" ? Math.min(at + 1, picks.length - 1) : at - 1;
      (to < 0 ? root.querySelector("#rg-trig") : picks[to])?.focus();
      return;
    }
    if (this._pal) return this._onPalKey(event);
    if (root.querySelector("#backdrop")?.classList.contains("open")) return;
    if (event.key === "Escape" && state.addr?.entryOpen) return this._closeEntry();
    if (event.key === "Escape" && state.addr?.groupsOpen) return this._closeGroups();
    if (event.key === "Escape" && state.tab === "addresses" && state.addr?.sel !== null && state.addr?.sel !== undefined) return this._closeDetail();
    const target = event.target;
    if (target?.classList?.contains("plot") && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (this._onPlotKey(target, event)) return;
    }
    const menu = root.querySelector("#fmenu");
    if (state.menu && menu?.contains(target)) {
      const items = [...menu.querySelectorAll('[role="menuitemradio"]')];
      const at = items.indexOf(target);
      const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
      if (to !== undefined && items.length) {
        event.preventDefault();
        items[(to + items.length) % items.length].focus();
        return;
      }
      if (event.key === "Tab") {
        this._setMenu(false, false);
        return;
      }
    }
    if (event.key === "Escape") {
      if (state.tab === "phone") this._phoneTip(null);
      const more = root.querySelector("details.moremenu[open]");
      if (more) {
        event.preventDefault();
        more.open = false;
        more.querySelector("summary")?.focus();
        return;
      }
      if (state.menu) {
        event.preventDefault();
        this._setMenu(false);
        return;
      }
      if ((state.sel && state.tab === "net") && !/SELECT/.test(target.tagName)) {
        event.preventDefault();
        this._leaveDevice();
        return;
      }
    }
    if (target.getAttribute?.("role") === "tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const list = target.closest?.('[role="tablist"]');
      const next = list && tabKeyTarget([...list.querySelectorAll('[role="tab"]')], target, event.key);
      if (next) {
        event.preventDefault();
        // the focus moves, Enter or Space opens the page: the bar is drawn anew on a click
        next.focus();
        return;
      }
    }
    if (event.key === "ArrowDown" && target.id === "morebtn") {
      event.preventDefault();
      this._setMenu(true);
      return;
    }
    if (/INPUT|SELECT|TEXTAREA/.test(target.tagName) || event.ctrlKey || event.metaKey || event.altKey) return;
    // "/" searches the devices from every page: elsewhere it opens the list first
    if (event.key === "/" && state.data && !this._error) {
      event.preventDefault();
      if (state.tab !== "net") {
        this._afterNav = "search";
        globalThis.location.hash = pageHash("net");
      } else if (state.sel) {
        this._afterBack = "search";
        this._leaveDevice();
      } else root.querySelector("#q")?.focus();
      return;
    }
    if (state.sel && (event.key === "j" || event.key === "k")) {
      const button = root.querySelector(`#device-view [data-k="${event.key === "j" ? "next" : "prev"}"]`);
      if (button && !button.disabled) {
        event.preventDefault();
        globalThis.location.replace(`#/device/${button.dataset.go}`);
      }
    }
  }

  /** Opens or closes the "More" menu; open, the focus goes to the chosen item or the first. */
  _setMenu(open, focus = true) {
    this._state.menu = open;
    this._update();
    if (!focus) return;
    const root = this.shadowRoot;
    if (open) {
      (root.querySelector('#fmenu [aria-checked="true"]') ?? root.querySelector('#fmenu [role="menuitemradio"]'))?.focus();
    } else root.querySelector("#morebtn")?.focus();
  }

  _onChange(event) {
    const el = event.target;
    if (el.dataset?.devpick) return; // what is typed there only searches
    if (el.dataset?.aown) return this._onAddressOwn(el);
    if (el.id === "a-net") return this._onAddressBlock(el);
    if (el.dataset?.act === "ph-dialsel") return this._phoneDialSelect(el.dataset.phEnt, el.value);
    if (el.name === "color" && el.closest("#a-blockform")) return this._onGroupInput(el);
    if (el.name === "kind" && el.closest("#a-entryform")) return this._onEntryInput(el);
    if (el.dataset?.aopt) {
      this._state.addr.exportOpts = { ...this._state.addr.exportOpts, [el.dataset.aopt]: el.checked };
      return this._update();
    }
    if (el.id === "cap-src") {
      const form = this._state.captureForm;
      form.source = el.value;
      form.interface = defaultInterface(captureSource(this._state.capture, el.value).interfaces);
      this._rememberForms();
      return this._update();
    }
    if (["cap-bpf", "rg-bpf", "rg-min", "rg-mb", "rg-trig", "rg-trig-state", "rg-trig-after"].includes(el.id)) return; // taken while typing
    this._selectAt = 0; // the choice is made: the page may be drawn again
    if (el.id === "rg-trig-pick") {
      const custom = el.value === "__custom";
      this._state.triggerForm = { ...this._state.triggerForm, state: custom ? "" : el.value, custom, dirty: true, open: false };
      return this._update();
    }
    if (el.id === "cap-if" || el.id === "cap-sec" || el.id === "cap-mb") {
      const form = this._state.captureForm;
      if (el.id === "cap-if") form.interface = el.value;
      else form[el.id === "cap-sec" ? "seconds" : "mb"] = Number(el.value);
      this._rememberForms();
      // the filter field depends on the interface
      return el.id === "cap-if" ? this._update() : undefined;
    }
    if (el.id === "rg-save-end") return this._setRingSaveOnEnd(el.checked);
    if (el.id === "rg-src") {
      this._state.ringForm = ringDefaults(this._state.capture, el.value);
      return this._update();
    }
    if (el.id === "rg-if") {
      Object.assign(this._state.ringForm, { interface: el.value, dirty: true });
      return this._update();
    }
    if (el.id === "sort") {
      this._state.sort = el.value;
      this._state.sortDesc = false;
    } else if (el.id === "pagesize") {
      this._state.pageSize = Number(el.value);
      rememberPageSize(this._state.pageSize);
    } else if (el.id === "group") this._state.group = el.value;
    else if (el.id === "box") return this._switchBox(el.value);
    else if (el.id === "ph-entry") return this._phoneChooseEntry(el.value);
    else if (el.matches("[data-profile]")) return this._deviceAction("filter_profile", el.value, this._t.toastProfile);
    else if (el.dataset.pick) {
      const picked = this._state.picked;
      if (picked.has(el.dataset.pick)) picked.delete(el.dataset.pick);
      else picked.add(el.dataset.pick);
    } else if (el.dataset.fpick) {
      const page = this._state.filterPage;
      page.draft.filter_devices = toggleMac(page.draft.filter_devices, el.dataset.fpick);
      this._schedulePreview();
    }
    this._update();
  }

  _onInput(event) {
    const el = event.target;
    if (el.id === "pal-q") return this._palSearch(el.value);
    if (el.dataset?.devpick) return this._typeDevPick(el);
    if (el.id === "cap-bpf") {
      this._state.captureForm.bpf = el.value;
      this._rememberForms();
      return this._update();
    }
    const ringField = { "rg-bpf": "bpf", "rg-min": "minutes", "rg-mb": "mb" }[el.id];
    if (ringField) {
      Object.assign(this._state.ringForm, { [ringField]: el.value, dirty: true });
      return this._update();
    }
    const triggerField = { "rg-trig": "entity", "rg-trig-state": "state", "rg-trig-after": "after" }[el.id];
    if (triggerField) {
      const other = triggerField === "entity" ? { state: "", custom: false } : {}; // the states belong to the entity
      this._state.triggerForm = { ...this._state.triggerForm, ...other, [triggerField]: el.value, dirty: true, open: triggerField === "entity" };
      return this._update();
    }
    if (el.id === "q") {
      this._state.query = el.value;
      this._update();
    } else if (el.id === "a-q" || el.id === "a-pf" || el.id === "a-pt") {
      const addr = this._state.addr;
      if (el.id === "a-q") addr.query = el.value;
      else {
        const draft = addr.poolDraft ?? this._currentPool();
        addr.poolDraft = { ...draft, [el.id === "a-pf" ? "first" : "last"]: el.value };
      }
      this._renderAddresses();
      const box = this.shadowRoot.querySelector(`#${el.id}`);
      box?.focus({ preventScroll: true });
      box?.setSelectionRange?.(el.value.length, el.value.length);
    } else if (el.id === "a-bn" || el.id === "a-br") {
      this._onGroupInput(el);
    } else if (el.id === "a-en" || el.id === "a-er" || el.id === "a-eno") {
      this._onEntryInput(el);
    } else if (el.id === "r-net" || el.id === "r-gw" || el.id === "r-metric") {
      this._onRouteInput(el);
    } else if (el.id === "ph-q" || el.id === "ph-bq" || el.id === "ph-seek") {
      this._onPhoneInput(el);
    } else if (el.id === "c-search") {
      this._state.cleanupQuery = el.value;
      this._renderCleanup();
    } else if (el.id === "f-search" && this._state.filterPage) {
      this._state.filterPage.search = el.value;
      this._renderFilter();
    }
  }

  _onClick(event) {
    const t = this._t;
    const pressed = event.target.closest?.("button[data-k]");
    if (pressed) this._refocusKey = /-retry$|^check-run$/.test(pressed.dataset.act ?? "") ? pressed.dataset.k : null;
    if (this._state.triggerForm?.open && !event.target.closest?.(".rgentity")) this._closePicks();
    const option = event.target.closest?.("[data-dp-value]");
    if (option) return this._pickDevice(option.dataset.dp, option.dataset.dpValue);
    const cleared = event.target.closest?.("[data-dp-clear]");
    if (cleared) return this._pickDevice(cleared.dataset.dpClear, "");
    if (event.target.dataset?.devpick) {
      if (this._state.devPick?.id !== event.target.id) this._openDevPick(event.target.id);
      return;
    }
    if (this._state.devPick && !event.target.closest?.(".combo")) this._closeDevPick();
    // the "⋯" menu of the device closes on a click outside it and once an entry is chosen
    for (const more of this.shadowRoot.querySelectorAll("details.moremenu[open]")) {
      if (!more.contains(event.target) || event.target.closest?.(".mitem")) more.open = false;
    }
    if (this._pal) {
      // a click on an option runs it, one beside the palette closes it
      const option = event.target.closest?.("[data-pal]");
      if (option) return this._palRun(Number(option.dataset.pal));
      if (event.target.id === "palscrim" || event.target.closest?.('[data-act="pal-close"]')) return this._closePalette();
      return;
    }
    // a link to a page of the panel: Home Assistant would push the address without a hashchange, so go there ourselves
    const link = event.target.closest?.('a[href^="#/"]');
    if (link && !event.defaultPrevented && !(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) {
      event.preventDefault();
      return this._go(link.getAttribute("href"));
    }
    if (event.target.id === "a-groups") return this._closeGroups();
    if (event.target.id === "a-entries") return this._closeEntry();
    if (event.target.id === "a-detail") return this._closeDetail();
    const target = event.target.closest("button, a[data-act], [data-filter], [data-ap], [data-dev], [data-act], [data-aip]");
    if (!target || target.disabled) return;
    const ds = target.dataset;
    const state = this._state;
    if (ds.filter) {
      const fromMenu = Boolean(target.closest("#fmenu"));
      state.filter = ds.filter;
      state.menu = false;
      this._update();
      const root = this.shadowRoot;
      (fromMenu ? root.querySelector("#morebtn") : root.querySelector(`#chips [data-k="f-${CSS.escape(ds.filter)}"]`))?.focus();
      return;
    } else if (ds.range) {
      if (state.trend) state.trend.range = ds.range;
      this._update();
      this.shadowRoot.querySelector(`[data-range="${ds.range}"]`)?.focus();
      return;
    } else if (ds.vrange) {
      state.vpnRange = ds.vrange;
      this._renderVpn();
      this.shadowRoot.querySelector(`[data-vrange="${ds.vrange}"]`)?.focus();
      return;
    } else if (ds.trange) {
      state.trafficRange = Number(ds.trange);
      if (state.trafficRange === 365) this._loadTrafficYear();
      this._update();
      this.shadowRoot.querySelector(`[data-trange="${ds.trange}"]`)?.focus();
      return;
    } else if (ds.sort) {
      state.sortDesc = state.sort === ds.sort ? !state.sortDesc : false;
      state.sort = ds.sort;
      this._update();
      this.shadowRoot.querySelector(`[data-sort="${ds.sort}"]`)?.focus();
      return;
    } else if (ds.act === "page-prev" || ds.act === "page-next") {
      state.page += ds.act === "page-next" ? 1 : -1;
      this._update();
      this.shadowRoot.querySelector(`[data-act="${ds.act}"]:not([disabled])`)?.focus();
      return;
    } else if (ds.act === "menu") {
      return this._setMenu(!state.menu);
    } else if (ds.act === "menu-close") {
      return this._setMenu(false);
    } else if (ds.look) {
      this._look = { ...this._look, [ds.look]: ds.value };
      rememberLook(this._look);
      this._applyLook();
      this._update();
      this.shadowRoot.querySelector(`#look-view [data-look="${ds.look}"][data-value="${ds.value}"]`)?.focus();
      return;
    } else if (ds.view) {
      state.view = ds.view;
      state.hl = null;
      state.menu = false;
      rememberView(ds.view);
      this._update();
      this.shadowRoot.querySelector(`.viewsw [data-view="${ds.view}"]`)?.focus();
      return;
    } else if (ds.days) {
      state.cleanupDays = Number(ds.days);
      this._update();
      this.shadowRoot.querySelector(`#days-seg [data-days="${ds.days}"]`)?.focus();
      return;
    } else if (ds.act === "names") {
      state.names = !state.names;
    } else if (ds.ap) {
      if (state.closed.has(ds.ap)) state.closed.delete(ds.ap);
      else state.closed.add(ds.ap);
    } else if (ds.dev) {
      return this._openDevice(ds.dev);
    } else if (ds.go) {
      globalThis.location.replace(`#/device/${ds.go}`);
      return;
    } else if (ds.enable) {
      return this._enable(ds.enable);
    } else if (ds.entToggle) {
      return this._toggleEntity(ds.entToggle);
    } else if (ds.act === "show-map") {
      return this._showInMap();
    } else if (state.tab === "addresses" && this._onAddressClick(ds, target)) {
      return;
    } else if (ds.act === "internet") {
      globalThis.location.hash = "#/internet";
      return;
    } else if (ds.act === "palette") {
      return this._openPalette();
    } else if (ds.act === "ov-traffic") {
      state.ovTrafficDays = [7, 30].includes(Number(ds.ovdays)) ? Number(ds.ovdays) : 1;
      this._renderOverview();
      this.shadowRoot.querySelector(`[data-act="ov-traffic"][data-ovdays="${ds.ovdays}"]`)?.focus();
      return;
    } else if (ds.act === "ov-rescan") {
      return this._rescan();
    } else if (ds.act === "ov-check") {
      return this._checkConnection();
    } else if (ds.act === "integration") {
      // the settings of the integration, inside Home Assistant and without loading it again
      event.preventDefault();
      globalThis.history.pushState(null, "", target.getAttribute("href"));
      globalThis.dispatchEvent(new CustomEvent("location-changed", { composed: true }));
      return;
    } else if (ds.logKind) {
      state.logKind = state.logKind === ds.logKind ? null : ds.logKind;
      this._update();
      return;
    } else if (ds.logGroup !== undefined) {
      state.logGroup = ds.logGroup;
      state.logKind = null;
      state.log = null;
      this._update();
      this._loadLog();
      return;
    } else if (ds.act === "vpn-switch") {
      return this._switchVpn(ds.key, ds.on === "1");
    } else if (ds.act === "ports-filter") {
      state.portsFilter = ds.f;
      return this._renderInternet();
    } else if (ds.act === "retry") {
      return this._retry();
    } else if (ds.act === "ports-retry") {
      return this._loadPorts();
    } else if (ds.act === "addr-retry") {
      return this._loadAddresses();
    } else if (ds.act === "routes-retry") {
      return this._loadRoutes();
    } else if (ds.act === "log-retry") {
      state.log = null;
      this._update();
      return this._loadLog();
    } else if (ds.act === "cap-retry") {
      state.capture = null;
      this._update();
      return this._loadCapture();
    } else if (ds.act === "route-pick") {
      state.routesSel = ds.network;
      return this._renderRoutes();
    } else if (ds.act === "route-new") {
      state.routesDraft = { network: "", gateway: "", metric: "10" };
      this._renderRoutes();
      this.shadowRoot.querySelector("#r-net")?.focus();
      return;
    } else if (ds.act === "route-cancel") {
      state.routesDraft = null;
      return this._renderRoutes();
    } else if (ds.act === "route-add") {
      return this._addRoute();
    } else if (ds.act === "route-delete") {
      return this._deleteRoute(ds.network);
    } else if (ds.act === "route-switch") {
      return this._switchRoute(ds.network, ds.on === "1");
    } else if (ds.act === "latency-switch") {
      return this._switchLatency(ds.on === "1");
    } else if (ds.act === "latency-range") {
      this._state.latencyRange = ds.range === "days3" ? "days3" : "day";
      return this._update();
    } else if (ds.act === "check-run") {
      return this._runCheck();
    } else if (ds.act?.startsWith("cap-")) {
      return this._onCapture(ds);
    } else if (ds.act === "copy-value") {
      return this._copyValue(ds.value);
    } else if (ds.act === "reconnect" || ds.act === "reboot") {
      return this._interrupt(ds.act);
    } else if (ds.act?.startsWith("box-")) {
      return this._onBoxClick(ds.act, ds);
    } else if (ds.act?.startsWith("wlan-")) {
      return this._onWlanClick(ds);
    } else if (ds.act?.startsWith("mig-")) {
      return this._onMigrateClick(ds);
    } else if (ds.act === "ph-hide" || ds.act === "ph-show") {
      state.phoneHidden = ds.act === "ph-hide";
      rememberPhoneHidden(state.phoneHidden);
      if (state.phoneHidden) {
        globalThis.location.hash = "#/box";
        showToast(this.shadowRoot, this._t.phone.hint.hiddenToast);
      }
      this._update();
      return;
    } else if (ds.act?.startsWith("ph-")) {
      return this._onPhoneClick(ds);
    } else if (ds.act === "back") {
      this._leaveDevice();
      return;
    } else if (ds.sw) {
      return this._toggle(ds.sw);
    } else if (ds.act === "wol") {
      return this._deviceAction("wake_on_lan", undefined, t.toastWol);
    } else if (ds.act === "rename") {
      return this._rename();
    } else if (ds.act === "res-set" || ds.act === "res-lift") {
      return this._changeReservation(ds.act === "res-lift");
    } else if (ds.act === "remove") {
      return this._removeDevice();
    } else if (ds.act === "remove-row") {
      return this._removeDevice((state.data?.clients ?? []).find((c) => c.id === ds.rid));
    } else if (ds.act === "rename-row") {
      return this._rename((state.data?.clients ?? []).find((c) => c.id === ds.rid));
    } else if (ds.act === "ha") {
      return this._openInHa();
    } else if (ds.label) {
      return this._toggleLabel(ds.label);
    } else if (ds.act === "new-group") {
      return this._newGroup();
    } else if (ds.act === "group-bulk") {
      return this._groupBulk();
    } else if (ds.act === "logbook" || ds.act === "history") {
      return this._navigate(`/${ds.act}?entity_id=${encodeURIComponent(this._selected()?.entity_id ?? "")}`);
    } else if (ds.tab) {
      // a tab opens the page of it that was open last, a switch of pages the page itself
      let page = ds.tab;
      if (target.closest("#nav, #bnav, #managehost")) {
        const offered = pagesOf(ds.tab, state);
        page = offered.includes(state.lastPage[ds.tab]) ? state.lastPage[ds.tab] : (offered[0] ?? ds.tab);
      }
      return this._go(pageHash(page));
    } else if (ds.act === "filter-retry") {
      return this._loadFilter();
    } else if (ds.act === "cleanup-retry") {
      state.cleanupFailed = false;
      this._update();
      return this._loadCleanup();
    } else if (ds.act === "pick-all") {
      for (const d of visibleStale(state)) state.picked.add(d.mac);
    } else if (ds.act === "pick-none") {
      state.picked.clear();
    } else if (ds.act === "toggle-hidden") {
      state.hiddenOpen = !state.hiddenOpen;
    } else if (ds.act === "fpick-all") {
      const page = state.filterPage;
      const chosen = new Set(page.draft.filter_devices);
      for (const d of pickable(page)) chosen.add(d.mac);
      page.draft.filter_devices = [...chosen];
      this._schedulePreview();
    } else if (ds.act === "fpick-none") {
      state.filterPage.draft.filter_devices = [];
      this._schedulePreview();
    } else if (ds.act === "hide") {
      return this._hide();
    } else if (ds.unhide) {
      return this._unhide(ds.unhide);
    } else if (ds.mode) {
      state.filterPage.draft.filter_mode = ds.mode;
      this._schedulePreview();
    } else if (ds.ft) {
      state.filterPage.draft[ds.ft] = !state.filterPage.draft[ds.ft];
      this._schedulePreview();
    } else if (ds.act === "apply") {
      return this._applyFilter();
    } else {
      return;
    }
    this._update();
  }

  /** An action that interrupts the network: it asks first and says what the box answered. */
  async _interrupt(kind) {
    const t = this._t;
    const state = this._state;
    const a = t.boxPage.actions;
    const ok = await openDialog(this.shadowRoot, t, {
      title: a[`${kind}Title`],
      body: a[`${kind}Body`],
      list: kind === "reboot" ? a.rebootList : null,
      ok: a[`${kind}Ok`],
      danger: true,
    });
    if (!ok) return;
    // the button is locked while the box restarts and loses the focus: it gets it back when it is free again
    this._refocusKey = kind;
    const before = state.data?.internet?.external_ipv4 ?? null;
    try {
      await this._ws(kind === "reconnect" ? "internet/reconnect" : "box/reboot");
      if (kind === "reconnect") state.boxReconnect = { before, at: Date.now() };
      else {
        state.boxReconnect = null;
        state.boxRestart = { phase: "down", requestedAt: Date.now(), unreachableAt: null, backAt: null };
        this._pollRestart();
      }
      showToast(this.shadowRoot, a[kind === "reconnect" ? "toastReconnect" : "toastReboot"]);
      this._update();
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** What box/info tells about the box; while it restarts the questions of the restart keep it fresh. */
  async _loadBox() {
    const state = this._state;
    if (state.boxRestart?.phase === "down") return;
    if (state.box === "failed") state.box = null;
    this._update();
    try {
      state.box = await this._ws("box/info");
    } catch {
      state.box = "failed";
    }
    this._update();
    if (state.box !== "failed") this._loadBoxHistory();
  }

  /** The course of load, temperature and RAM of the span chosen: the day from the box, week and month recorded. */
  async _loadBoxHistory() {
    const state = this._state;
    const range = state.boxHistoryRange;
    try {
      const history = await this._ws("box/history", { range });
      if (state.boxHistoryRange === range) state.boxHistory = history;
    } catch {
      if (state.boxHistoryRange === range) state.boxHistory = "failed";
    }
    this._update();
  }

  async _switchBoxHistory(enabled) {
    try {
      await this._ws("box/history/switch", { enabled });
      await this._loadBoxHistory();
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  async _loadGpon() {
    const entryId = this._entryId;
    if (this._state.gponEntitiesEntry === entryId && Array.isArray(this._state.gponEntities)) return;
    if (this._state.gponBusy && this._state.gponLoadingEntry === entryId) return;
    this._state.gponEntities = null;
    this._state.gponBusy = true;
    this._state.gponLoadingEntry = entryId;
    try {
      const registry = await this._hass.callWS({ type: "config/entity_registry/list" });
      if (this._entryId !== entryId) return;
      const prefix = `${entryId}_gpon_`;
      this._state.gponEntitiesEntry = entryId;
      this._state.gponEntities = registry
        .filter((entity) => entity.platform === DOMAIN && entity.unique_id.startsWith(prefix))
        .map((entity) => ({
          key: entity.unique_id.slice(prefix.length),
          entity_id: entity.entity_id,
          name: entity.name || entity.original_name || entity.entity_id,
        }));
      this._state.gponError = "";
    } catch (err) {
      this._state.gponError = err?.message ?? String(err);
      this._state.gponEntitiesEntry = entryId;
      this._state.gponEntities = [];
    } finally {
      if (this._state.gponLoadingEntry === entryId) {
        this._state.gponBusy = false;
        this._state.gponLoadingEntry = null;
        if (this._entryId === entryId) {
          if (this._state.tab === "gpon") this._renderGponPage();
          else if (this._state.tab === "overview") this._renderOverview();
        }
      }
    }
  }

  _renderGponPage() {
    this._set(
      "gpon-view",
      renderGponPage(this._state.gponEntities ?? [], this._hass, {
        language: this._hass?.language,
        loading: Boolean(this._state.gponBusy),
        error: this._state.gponError,
      })
    );
  }

  _renderBoxPage() {
    const state = this._state;
    this._set(
      "box-view",
      renderBoxPage(state.box, {
        t: this._t,
        language: this._hass?.language,
        now: Date.now(),
        internet: state.data?.internet ?? null,
        restart: state.boxRestart,
        history: state.boxHistory,
        historyRange: state.boxHistoryRange,
      })
    );
  }

  /** During a restart: asks the box every few seconds until it answers as restarted, or gives up after ten minutes. */
  _pollRestart() {
    clearTimeout(this._restartTimer);
    this._restartTimer = setTimeout(async () => {
      const state = this._state;
      const restart = state.boxRestart;
      if (restart?.phase !== "down") return;
      let info = null;
      try {
        info = await this._ws("box/info");
      } catch {
        info = null;
      }
      if (state.boxRestart !== restart) return; // another box was chosen or the band was hidden meanwhile
      const next = nextRestart(restart, info, Date.now());
      state.boxRestart = next;
      if (info) state.box = info;
      if (next.phase === "back") showToast(this.shadowRoot, fill(this._t.boxPage.restart.back, { time: minSec(next.backAt - next.requestedAt) }));
      this._update();
      if (next.phase === "down") this._pollRestart();
    }, RESTART_POLL_MS);
  }

  async _onBoxClick(act, ds = {}) {
    const state = this._state;
    if (act === "box-history-range") {
      if (["day", "week", "month"].includes(ds.range) && ds.range !== state.boxHistoryRange) {
        state.boxHistoryRange = ds.range;
        state.boxHistory = null;
        this._update();
        this._loadBoxHistory();
      }
      return;
    }
    if (act === "box-history-switch") return this._switchBoxHistory(ds.on === "1");
    if (act === "box-retry") {
      state.box = null;
      return this._loadBox();
    }
    if (act === "box-restart-clear") state.boxRestart = null;
    else if (act === "box-reconnect-clear") state.boxReconnect = null;
    else if (act === "box-check" && state.boxRestart) {
      const restart = state.boxRestart;
      let info = null;
      try {
        info = await this._ws("box/info");
      } catch {
        info = null;
      }
      if (info && restarted(info, restart, Date.now())) {
        state.box = info;
        state.boxRestart = { ...restart, phase: "back", backAt: Date.now() };
        showToast(this.shadowRoot, fill(this._t.boxPage.restart.back, { time: minSec(state.boxRestart.backAt - restart.requestedAt) }));
      } else showToast(this.shadowRoot, this._t.boxPage.restart.late);
    }
    this._update();
    // the check stays where the finger was while the box is still away; once it is back the note offers "Hide"
    const next = this.shadowRoot.querySelector('#box-view [data-k="box-check"], #box-view [data-k="box-restart-clear"]');
    (next ?? pageTitle(this.shadowRoot))?.focus({ preventScroll: true });
  }

  /** The radio networks of the box, read when the page opens. */
  async _loadWlan() {
    const state = this._state;
    state.wlanError = "";
    if (state.wlan === "failed") state.wlan = null;
    this._update();
    try {
      state.wlan = await this._ws("wlan/list");
    } catch (err) {
      state.wlan = "failed";
      state.wlanError = err?.message ?? "";
    }
    this._update();
  }

  _renderWlan() {
    const state = this._state;
    const t = this._t;
    // the radio check reads what the subscription brings: it is there even where wlan/list failed
    this._set(
      "wlan-view",
      renderWlan(state.wlan, { t, busy: state.wlanBusy, secret: state.wlanSecret, reveal: state.wlanReveal, error: state.wlanError, clients: state.data?.clients ?? [] }) +
        renderRadio(state.data, { t, language: this._hass?.language })
    );
  }

  /** Forgets the guest password and draws the page without it, so that it is not kept in the page either. */
  _dropSecret() {
    clearTimeout(this._secretTimer);
    const state = this._state;
    if (state.wlanSecret === null && !state.wlanReveal) return;
    state.wlanSecret = null;
    state.wlanReveal = false;
    this._qrDialog?.close?.();
    this._renderWlan();
  }

  /** Switches a network or the guest access; switching a main network off asks first, the last one says what is lost. */
  async _switchWlan(key, enabled) {
    const t = this._t;
    const w = t.wlan;
    const state = this._state;
    const wlan = state.wlan;
    if (!wlan || typeof wlan !== "object") return;
    const net = key === "guest" ? wlan.guest : (wlan.networks ?? []).find((n) => n.key === key);
    if (!net) return;
    const ssid = net.ssid || (key === "guest" ? w.guest.name : w.noName);
    const name = key === "guest" ? ssid : `${ssid} (${fill(w.band, { band: net.band })})`;
    if (!enabled && key !== "guest") {
      const last = isLastNetwork(wlan, key);
      const ok = await openDialog(this.shadowRoot, t, {
        title: fill(w.offTitle, { ssid, band: net.band }),
        body: last ? w.offLastBody : w.offBody,
        list: last ? w.offLast : null,
        ok: w.offOk,
        danger: true,
      });
      if (!ok) return;
    }
    state.wlanBusy = new Set([...state.wlanBusy, key]);
    this._renderWlan();
    if (state.tab === "overview") this._renderOverview();
    try {
      state.wlan = await this._ws("wlan/switch", { key, enabled });
      if (key === "guest" && !enabled) this._dropSecret();
      showToast(this.shadowRoot, fill(enabled ? w.toastOn : w.toastOff, { name }));
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    } finally {
      state.wlanBusy = new Set([...state.wlanBusy].filter((k) => k !== key));
      this._renderWlan();
      if (state.tab === "overview") this._renderOverview();
      // the switch was locked while the box switched: the focus goes back to it
      const active = this.shadowRoot.activeElement;
      if (!active || active === this) this.shadowRoot.querySelector(`[data-k="wl-${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
    }
  }

  /** The guest password with its QR code, on request only, and forgotten after five minutes at the latest. */
  async _loadSecret() {
    const state = this._state;
    state.wlanSecret = "loading";
    this._renderWlan();
    try {
      const secret = await this._ws("wlan/guest/secret");
      if (state.wlanSecret !== "loading" || state.tab !== "wlan") return;
      state.wlanSecret = secret;
      state.wlanReveal = false;
      clearTimeout(this._secretTimer);
      this._secretTimer = setTimeout(() => this._dropSecret(), 300000);
      this._renderWlan();
      this._showQrDialog();
      return;
    } catch (err) {
      if (state.wlanSecret === "loading") state.wlanSecret = null;
      const text = err?.code === "unauthorized" ? this._t.wlan.guest.qrLocked : fill(this._t.toastFailed, { error: err?.message ?? err });
      showToast(this.shadowRoot, text);
    }
    this._renderWlan();
  }

  /** The QR code and the password in a dialog; closing it, or leaving the page, forgets them. */
  _showQrDialog() {
    const t = this._t;
    const state = this._state;
    const g = t.wlan.guest;
    const draw = (dialog) => {
      const secret = state.wlanSecret;
      if (!secret || secret === "loading") return;
      dialog.querySelector(".dlg-body").innerHTML = qrContent(secret, state.wlanReveal, g, state.wlan?.guest?.ssid ?? "");
      dialog.querySelectorAll("[data-act]").forEach((button) => {
        button.onclick = async (event) => {
          // the dialog is inside the panel: the click would also reach the handler of the panel and act twice
          event.stopPropagation();
          const key = button.dataset.k;
          await this._onWlanClick({ act: button.dataset.act });
          draw(dialog);
          dialog.querySelector(`[data-k="${key}"]`)?.focus?.();
        };
      });
    };
    const controller = {};
    this._qrDialog = controller;
    const ssid = state.wlanSecret?.ssid ?? state.wlan?.guest?.ssid ?? "";
    openFormDialog(this.shadowRoot, t, { title: fill(g.qrTitle, { ssid }), close: g.close, onOpen: draw, controller }).then(() => {
      if (this._qrDialog === controller) this._qrDialog = null;
      this._dropSecret();
    });
  }

  async _onWlanClick(ds) {
    const state = this._state;
    const act = ds.act;
    if (act === "wlan-retry") return this._loadWlan();
    if (act === "wlan-switch") return this._switchWlan(ds.key, ds.on === "1");
    if (act === "wlan-qr") return this._loadSecret();
    if (act === "wlan-reveal") {
      if (!state.wlanSecret?.password) return;
      state.wlanReveal = !state.wlanReveal;
      return;
    }
    if (act === "wlan-copy") {
      const password = state.wlanSecret?.password;
      if (!password) return;
      try {
        await copyText(password);
        showToast(this.shadowRoot, this._t.wlan.guest.copied);
      } catch (err) {
        showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
      }
      return;
    }
    if (act === "wlan-pw") return this._changeGuestPassword();
  }

  /** Puts a value (an address) on the clipboard and says so. */
  async _copyValue(value) {
    if (!value) return;
    try {
      await copyText(value);
      showToast(this.shadowRoot, fill(this._t.inet.copied, { value }));
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** The dialog for a new guest password; the password goes to the box and is forgotten right after. */
  async _changeGuestPassword() {
    const t = this._t;
    const p = t.wlan.pw;
    const ssid = this._state.wlan?.guest?.ssid || t.wlan.guest.name;
    const ok = await openPasswordDialog(this.shadowRoot, t, {
      title: p.title,
      lead: fill(p.lead, { ssid }),
      warn: p.kick,
      rules: passwordRules,
      generate: () => randomPassword(),
      submit: async (password) => {
        await this._ws("wlan/guest/password", { password });
      },
    });
    if (!ok) return;
    // the old QR code no longer works
    this._dropSecret();
    showToast(this.shadowRoot, p.done);
  }

  /** Whether FRITZ!Box Tools is set up for this box, and what switching over would take over; only reads. */
  async _loadMigrate({ quiet = false } = {}) {
    const state = this._state;
    if (!quiet) {
      state.migrate = null;
      this._update();
    }
    try {
      state.migrate = await this._ws("migrate/scan");
    } catch {
      // a failure on the way is no reason for a note; on the page it says so
      state.migrate = quiet ? null : "failed";
    }
    state.migrateHidden = hasCore(state.migrate) && bannerHidden(state.migrate.core.entry_id);
    this._update();
  }

  /** Takes over the entities of FRITZ!Box Tools after a confirmation; the list shown is the one the server checks. */
  async _runMigrate() {
    const t = this._t;
    const m = t.migrate;
    const scan = this._state.migrate;
    if (!scan || typeof scan !== "object") return;
    const rows = (scan.rows ?? []).filter((r) => r.status === "migrate");
    if (!rows.length) return;
    const ok = await openDialog(this.shadowRoot, t, {
      title: fill(m.runTitle, { n: rows.length }),
      body: m.runBody,
      list: rows.map((r) => r.core_name || r.core_entity_id),
      ok: m.runOk,
      danger: true,
    });
    if (!ok) return;
    try {
      const result = await this._ws("migrate/run", { token: scan.token });
      // one message: a second toast would replace the first, and "of them" would name nothing
      this._setMigrateFailed(result.failed ?? [], "run");
      const done = fill(m.toastDone, { n: result.updated });
      showToast(this.shadowRoot, result.failed.length ? `${done} ${fill(m.toastFailed, { n: result.failed.length })}` : done);
    } catch (err) {
      showToast(this.shadowRoot, m.errors[err?.code] ?? fill(t.toastFailed, { error: err?.message ?? err }));
    }
    await this._loadMigrate();
    this._focusMigrate("mig-undo", "mig-run");
  }

  /** The button that was pressed may be gone with the new state: the focus goes to the one that took its place, or stays on the one that is still there (after a failure). */
  _focusMigrate(...keys) {
    const root = this.shadowRoot;
    if (root.activeElement) return;
    const button = keys.map((key) => root.querySelector(`#migrate-view [data-k="${key}"]`)).find(Boolean);
    (button ?? pageTitle(root))?.focus({ preventScroll: true });
  }

  /** Keeps the entities that failed, with what was tried, for this tab: a reload would otherwise lose which ones they were. */
  _setMigrateFailed(list, kind) {
    // the undo answers with plain IDs, the take-over with {entity_id, reason}
    list = list.map((f) => (typeof f === "string" ? { entity_id: f, reason: "error" } : f));
    this._state.migrateFailed = list;
    this._state.migrateFailedKind = kind;
    try {
      if (list.length) sessionStorage.setItem(MIGRATE_FAILED_KEY, JSON.stringify({ kind, list }));
      else sessionStorage.removeItem(MIGRATE_FAILED_KEY);
    } catch {
      // storage can be blocked; the list then lives as long as the panel
    }
  }

  /** Gives the entities taken over back to FRITZ!Box Tools, from the journal of the move. */
  async _undoMigrate() {
    const t = this._t;
    const m = t.migrate;
    const ok = await openDialog(this.shadowRoot, t, { title: m.undoTitle, body: m.undoBody, ok: m.undoOk, danger: true });
    if (!ok) return;
    try {
      const result = await this._ws("migrate/undo");
      this._setMigrateFailed(result.failed ?? [], "undo");
      const back = fill(m.toastUndone, { n: result.back });
      showToast(this.shadowRoot, result.failed?.length ? `${back} ${fill(m.toastUndoFailed, { n: result.failed.length })}` : back);
    } catch (err) {
      showToast(this.shadowRoot, m.errors[err?.code] ?? fill(t.toastFailed, { error: err?.message ?? err }));
    }
    await this._loadMigrate();
    this._focusMigrate("mig-run", "mig-undo");
  }

  _renderMigrate() {
    this._set("migrate-view", renderMigrate(this._state.migrate, { t: this._t, filter: this._state.migrateFilter, failed: this._state.migrateFailed, failedKind: this._state.migrateFailedKind }));
  }

  _onMigrateClick(ds) {
    const state = this._state;
    if (ds.act === "mig-open") {
      globalThis.location.hash = "#/migrate";
      return;
    }
    if (ds.act === "mig-later") {
      if (hasCore(state.migrate)) hideBanner(state.migrate.core.entry_id);
      state.migrateHidden = true;
      showToast(this.shadowRoot, this._t.migrate.banner.toastLater);
      this._update();
      (pageTitle(this.shadowRoot) ?? this.shadowRoot.querySelector("#q"))?.focus({ preventScroll: true });
      return;
    }
    if (ds.act === "mig-rescan") return this._loadMigrate().then(() => this._focusMigrate("mig-rescan"));
    if (ds.act === "mig-run") return this._runMigrate();
    if (ds.act === "mig-undo") return this._undoMigrate();
    if (ds.act === "mig-filter") {
      state.migrateFilter = ds.f;
      this._renderMigrate();
    }
  }

  async _hide() {
    const t = this._t;
    const state = this._state;
    const macs = pickedMacs(state);
    if (!macs.length) return;
    const names = staleList(state).filter((d) => macs.includes(d.mac)).map((d) => d.name);
    const ok = await openDialog(this.shadowRoot, t, {
      title: fill(t.cleanup.hideTitle, { n: macs.length }),
      body: t.cleanup.hideBody,
      list: names,
      ok: fill(t.cleanup.hide, { n: macs.length }),
      danger: true,
    });
    if (!ok) return;
    try {
      const result = await this._ws("devices/hide", { macs });
      for (const mac of result.hidden) state.picked.delete(mac);
      // one message: a second toast would replace the first and hide how many were removed
      const done = fill(t.cleanup.toastHidden, { n: result.hidden.length });
      showToast(this.shadowRoot, result.refused.length ? `${done}. ${fill(t.cleanup.toastRefused, { n: result.refused.length })}` : done);
      await this._loadCleanup();
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
    // the button that was pressed is disabled now (nothing is picked): the focus goes to the list or the page
    this._focusFirst("#stale input[type=checkbox]", "#c-search");
  }

  /** Where the focus goes when the control that had it is gone or disabled: the first selector that matches, else the page title. */
  _focusFirst(...selectors) {
    const root = this.shadowRoot;
    if (root.activeElement) return;
    const target = selectors.map((sel) => root.querySelector(sel)).find(Boolean);
    (target ?? pageTitle(root))?.focus({ preventScroll: true });
  }

  /** Sets, changes or lifts the fixed address of the open device in the box; asks first. */
  async _changeReservation(lift) {
    const t = this._t;
    const r = t.reservation;
    const client = this._selected();
    if (!client?.ip) return;
    const fixed = Boolean(this._state.ip?.reservation?.fixed);
    const answer = await openDialog(
      this.shadowRoot,
      t,
      lift
        ? { title: fill(r.liftTitle, { name: client.name }), body: r.liftBody, ok: r.liftOk, danger: true }
        : { title: fill(r.setTitle, { name: client.name }), body: r.setBody, field: { label: r.field, value: client.ip }, ok: r.setOk }
    );
    if (!answer) return;
    const ip = lift ? client.ip : answer;
    if (!lift && fixed && ip === client.ip) return;
    if (!isIpv4(ip)) {
      showToast(this.shadowRoot, r.result.invalid);
      return;
    }
    try {
      const { result } = await this._ws("device/reservation", { mac: client.mac, expected_ip: client.ip, ip, fixed: !lift });
      if (result === "saved") {
        showToast(this.shadowRoot, lift ? r.result.lifted : ip === client.ip ? r.result.saved : fill(r.result.savedNew, { ip }));
      } else {
        showToast(this.shadowRoot, r.result[result] ?? r.result.failed);
      }
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
    // whatever came of it, ask the box again how the address is now
    this._state.ip = null;
    this._ipGeneration = (this._ipGeneration ?? 0) + 1;
    this._ipBusy = false;
    delete this._state.routesFixed[client.mac];
    if (this._state.addr?.fixed) delete this._state.addr.fixed[client.mac];
    this._renderDetail();
  }

  /** Removes one offline device from Home Assistant (the same as on the tidy-up page): the one of the list row, else the open one. */
  async _removeDevice(row) {
    const t = this._t;
    const client = row ?? this._selected();
    if (!client) return;
    if (client.online) {
      showToast(this.shadowRoot, t.removeOnline);
      return;
    }
    const d = t.boxDelete;
    const ok = await openDialog(this.shadowRoot, t, {
      title: t.removeDeviceTitle,
      body: t.removeDeviceBody,
      list: [client.name],
      option: {
        label: d.label,
        hint: d.checking,
        checked: { body: d.body, ok: d.ok },
        check: this._ws("devices/box_state", { mac: client.mac }).then(
          (answer) => ({ enabled: answer?.state === "ok", hint: d.state[answer?.state] ?? d.state.failed }),
          () => ({ enabled: false, hint: d.state.failed })
        ),
      },
      ok: t.removeDevice,
      danger: true,
    });
    if (!ok) return;
    if (ok === "option") return this._deleteInBox(client);
    try {
      const result = await this._ws("devices/hide", { macs: [client.mac] });
      if (result.refused.length) {
        showToast(this.shadowRoot, fill(t.cleanup.toastRefused, { n: result.refused.length }));
        return;
      }
      showToast(this.shadowRoot, t.toastRemoved);
      if (this._state.sel === client.id) this._leaveDevice();
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** Deletes an offline device in the box and, only if that worked, in Home Assistant. */
  async _deleteInBox(client) {
    const t = this._t;
    try {
      const { result } = await this._ws("devices/box_delete", { mac: client.mac });
      if (result !== "deleted") {
        showToast(this.shadowRoot, t.boxDelete.result[result] ?? t.boxDelete.result.failed);
        return;
      }
      showToast(this.shadowRoot, t.boxDelete.done);
      if (this._state.sel === client.id) this._leaveDevice();
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  async _unhide(mac) {
    const t = this._t;
    try {
      await this._ws("devices/unhide", { macs: [mac] });
      showToast(this.shadowRoot, t.cleanup.toastUnhidden);
      // the entry reloads: the subscription must be taken up again before the list is read
      if (await this._resubscribeAfterReload()) await this._loadCleanup();
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  async _applyFilter() {
    const t = this._t;
    const page = this._state.filterPage;
    if (!page?.preview || !filterChanged(page.current, page.draft)) return;
    const { remove, add } = page.preview;
    const ok = await openDialog(this.shadowRoot, t, {
      title: t.filter.applyTitle,
      body: fill(t.filter.applyBody, { remove: remove.length, add: add.length }),
      list: remove.map((d) => d.name),
      ok: t.filter.apply,
      danger: remove.length > 0,
    });
    if (!ok) return;
    try {
      await this._ws("filter/apply", { options: page.draft, expected_remove: remove.map((d) => d.mac) });
    } catch (err) {
      if (err?.code === "changed") {
        showToast(this.shadowRoot, t.filter.toastChanged);
        await this._runPreview();
      } else {
        showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
      }
      return;
    }
    showToast(this.shadowRoot, t.filter.toastApplied);
    if (await this._resubscribeAfterReload()) await this._loadFilter();
    // the apply button is disabled again (nothing differs): the focus goes to the chosen mode
    this._focusFirst('#f-controls [data-mode][aria-pressed="true"]', "#f-controls [data-mode]");
  }

  /**
   * What a route asks to have chosen on its page: the device of a capture ("#/capture?mac=…"), the
   * filter or the search of the list ("#/net?filter=new", "#/net?q=nas"). Unknown values are left alone.
   */
  _applyParams(tab, params) {
    const state = this._state;
    if (tab === "capture" && params.mac) {
      const interfaces = state.capture && typeof state.capture === "object" ? captureSource(state.capture, state.captureForm.source).interfaces : null;
      state.captureForm = captureForDevice(state.captureForm, params.mac, interfaces);
    }
    if (tab === "net") {
      const filter = params.filter;
      if (filter && (PANEL_FILTERS.includes(filter) || filter.startsWith("label:"))) state.filter = filter;
      if (typeof params.q === "string") {
        state.query = params.q;
        const q = this.shadowRoot?.querySelector("#q");
        if (q) q.value = params.q;
      }
    }
  }

  /**
   * What the overview needs beyond the subscription: the box (uptime, load), the routes and the port
   * forwardings, the same reads their pages make. Read when the overview opens, at most every five
   * minutes, or at once with "Refresh"; a read that fails leaves what was there.
   */
  async _loadOverview({ force = false } = {}) {
    const state = this._state;
    if (this._overviewBusy || (!force && this._overviewAt && Date.now() - this._overviewAt < OVERVIEW_REFRESH_MS)) return;
    this._overviewBusy = true;
    this._overviewAt = Date.now();
    if (force) this._update();
    const keep = () => {};
    const reads = [
      this._ws("ports/list").then((ports) => (state.ports = ports), keep),
      this._ws("wlan/list").then((wlan) => (state.wlan = wlan), keep),
      // a route being typed keeps the list it was typed against
      state.routesDraft ? null : this._ws("routes/list").then((routes) => (state.routes = routes), keep),
      // during a restart the restart asks the box itself
      state.boxRestart?.phase === "down" ? null : this._ws("box/info").then((info) => (state.box = info), keep),
    ];
    try {
      await Promise.all(reads.filter(Boolean));
    } finally {
      this._overviewBusy = false;
    }
    this._update();
  }

  _renderOverview() {
    const state = this._state;
    const language = this._hass?.language;
    const readGpon = (key) => {
      const entity = state.gponEntities?.find((item) => item.key === key);
      const value = entity ? this._hass?.states?.[entity.entity_id] : null;
      if (!value || ["unknown", "unavailable"].includes(value.state)) return null;
      const number = Number(value.state);
      const formatted = value.state.trim() !== "" && Number.isFinite(number)
        ? new Intl.NumberFormat(language?.startsWith("de") ? "de-DE" : undefined, { maximumFractionDigits: 2 }).format(number)
        : value.state;
      return { value: formatted, unit: value.attributes?.unit_of_measurement ?? "" };
    };
    const rx = readGpon("rx_power");
    const tx = readGpon("tx_power");
    const down = readGpon("connection_rate_down");
    const up = readGpon("connection_rate_up");
    const utilization = readGpon("utilization_total_download_pct");
    const gpon = rx || down ? {
      primary: rx ?? down,
      tx: tx ? [tx.value, tx.unit].filter(Boolean).join(" ") : "",
      down: down ? [down.value, down.unit].filter(Boolean).join(" ") : "",
      up: up ? [up.value, up.unit].filter(Boolean).join(" ") : "",
      utilization: utilization ? Number(utilization.value.replace(",", ".")) : null,
    } : null;
    this._set(
      "overview-view",
      renderOverview(state, { t: this._t, language, gpon, now: Date.now(), canWrite: Boolean(state.data?.can_write), rescanBusy: this._rescanBusy, guestBusy: state.wlanBusy.has("guest") })
    );
  }

  /** "Read the devices again": the box is asked now, not at the next poll; the list comes through the subscription. */
  async _rescan() {
    if (this._rescanBusy) return;
    this._rescanBusy = true;
    this._renderOverview();
    try {
      const result = await this._ws("refresh");
      if (result?.ok === false) throw new Error(this._t.overview.quick.rescanFailed);
      await this._loadOverview({ force: true });
      showToast(this.shadowRoot, this._t.overview.quick.rescanned);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    } finally {
      this._rescanBusy = false;
      this._renderOverview();
      this.shadowRoot.querySelector('[data-k="ov-rescan"]')?.focus({ preventScroll: true });
    }
  }

  /** "Check the connection" of the overview and the palette: the connection test opens and runs. */
  _checkConnection() {
    this._afterNav = "page";
    if (this._state.tab === "check") this._afterNav = null;
    globalThis.location.hash = pageHash("check");
    if (this._state.check !== "running") this._runCheck();
  }

  /** The focus on the title of the page open now, as after a click on a tab. */
  _focusPage() {
    const state = this._state;
    const root = this.shadowRoot;
    const view = state.tab === "net" ? root.querySelector("#ltitle") : root.querySelector(`#${state.tab}-view h1`);
    (view ?? root.querySelector(`#${state.tab}-view`))?.focus?.({ preventScroll: true });
  }

  /** Opens the command palette; the focus goes into its search and comes back where it was when it closes. */
  _openPalette() {
    const root = this.shadowRoot;
    const host = root.querySelector("#palscrim");
    if (!host || !this._state.data || this._error) return;
    if (this._state.menu) this._setMenu(false, false);
    this._pal = { query: "", sel: 0, groups: [], back: root.activeElement ?? null };
    host.innerHTML = renderPalette(this._t);
    host.hidden = false;
    this._palSearch("");
    host.querySelector("#pal-q")?.focus();
  }

  /** Closes the palette; restore: the focus goes back where it was before. */
  _closePalette(restore = true) {
    const pal = this._pal;
    if (!pal) return;
    this._pal = null;
    const root = this.shadowRoot;
    const host = root.querySelector("#palscrim");
    if (host) {
      host.hidden = true;
      host.innerHTML = "";
    }
    if (!restore) return;
    const back = pal.back?.isConnected ? pal.back : root.querySelector("#palbtn");
    back?.focus?.({ preventScroll: true });
  }

  /** The results for the text in the search of the palette, the first one chosen. */
  _palSearch(query) {
    const pal = this._pal;
    if (!pal) return;
    const state = this._state;
    const pages = TABS.flatMap((group) => pagesOf(group, state).map((id) => ({ id, group })));
    const entries = paletteEntries(
      { clients: state.data?.clients ?? [], pages, canWrite: Boolean(state.data?.can_write), internet: Boolean(state.data?.internet) },
      this._t
    );
    pal.query = query;
    pal.groups = searchPalette(query, entries);
    pal.sel = 0;
    this._palDraw();
  }

  /** Draws the list of the palette and tells the search field (and a screen reader) which option is chosen. */
  _palDraw() {
    const pal = this._pal;
    const root = this.shadowRoot;
    const list = root.querySelector("#pal-list");
    if (!pal || !list) return;
    const t = this._t;
    list.innerHTML = renderPaletteList(pal.groups, { t, query: pal.query, sel: pal.sel });
    const total = pal.groups.reduce((n, g) => n + g.items.length, 0);
    const input = root.querySelector("#pal-q");
    if (total) input?.setAttribute("aria-activedescendant", `pal-o-${pal.sel}`);
    else input?.removeAttribute("aria-activedescendant");
    const count = root.querySelector("#pal-count");
    if (count) count.textContent = total ? fill(total === 1 ? t.palette.resultsOne : t.palette.results, { n: total }) : fill(t.palette.none, { q: pal.query.trim() });
    root.querySelector(`#pal-o-${pal.sel}`)?.scrollIntoView?.({ block: "nearest" });
  }

  /** The keys of the open palette: the arrows choose, Tab goes to the next group, Enter runs, Esc closes; the focus stays in it. */
  _onPalKey(event) {
    const pal = this._pal;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this._closePalette();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      this._palRun(pal.sel);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Tab") {
      // Tab never leaves the dialog: it moves between the groups
      event.preventDefault();
      pal.sel = paletteMove(pal.groups, pal.sel, event.key, event.shiftKey);
      this._palDraw();
    }
  }

  /** Runs an option of the palette: opens its page (a device, a page with a device chosen) or does its action. */
  _palRun(index) {
    const item = paletteItem(this._pal?.groups ?? [], index);
    if (!item) return;
    const state = this._state;
    if (item.hash) {
      const same = item.hash === globalThis.location.hash;
      this._closePalette(same);
      if (same) return;
      if (item.hash.startsWith("#/device/")) {
        // back from the device leads to the list, not out of the panel
        this._listScroll = 0;
        this._openedHere = false;
      } else this._afterNav = "page";
      globalThis.location.hash = item.hash;
      return;
    }
    this._closePalette();
    if (item.act === "check") return this._checkConnection();
    if (item.act === "reconnect" || item.act === "reboot") return this._interrupt(item.act);
    if (item.act?.startsWith("look-")) {
      this._look = { ...this._look, mode: item.act.slice(5) };
      rememberLook(this._look);
      this._applyLook();
      this._update();
    }
  }

  _leaveDevice() {
    // without a history entry of our own (opened by link) back would leave the panel
    if (this._openedHere) globalThis.history.back();
    else globalThis.location.hash = pageHash("net");
  }

  /** Back to the map with the device marked; a filter that hides it is lifted first. */
  _showInMap() {
    const state = this._state;
    const id = state.sel;
    if (!id) return;
    state.view = "map";
    rememberView("map");
    state.hl = id;
    if (!visibleClients(state, Date.now()).some((c) => c.id === id)) {
      state.filter = "all";
      state.query = "";
      const q = this.shadowRoot.querySelector("#q");
      if (q) q.value = "";
    }
    this._reveal = id;
    this._leaveDevice();
  }

  /**
   * Switches entities of the device on in the registry. Home Assistant reloads the integration
   * after a short delay; until their state shows, the rows say so, then the panel subscribes again.
   */
  async _enable(which) {
    const t = this._t;
    const state = this._state;
    const client = this._selected();
    // "all" turns on what the integration made but left off; read from the registry once the card has it
    const known = state.ents?.mac === client?.mac ? offRows(state.ents.rows, state.enabling).map((r) => r.entity_id) : null;
    const entities =
      which === "all"
        ? known ?? enablePlan(client, this._hass, Boolean(state.data?.can_write), state.enabling)
        : [which];
    if (!entities.length) return;
    for (const entity of entities) state.enabling.add(entity);
    this._renderDetail();
    let delay = 30;
    try {
      for (const entity of entities) {
        const result = await this._hass.callWS({
          type: "config/entity_registry/update",
          entity_id: entity,
          disabled_by: null,
        });
        if (typeof result?.reload_delay === "number") delay = result.reload_delay;
      }
    } catch (err) {
      for (const entity of entities) state.enabling.delete(entity);
      this._renderDetail();
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
      return;
    }
    showToast(this.shadowRoot, fill(t.toastEnabled, { s: delay }));
    // should the states never show, the panel still takes up the subscription again
    clearTimeout(this._enableTimer);
    this._enableTimer = setTimeout(() => this._enabled(), (delay + 60) * 1000);
  }

  /** The integration is back after switching entities on: the subscription of the old one is gone. */
  _enabled() {
    clearTimeout(this._enableTimer);
    this._state.enabling = new Set();
    if (this._state.ents) this._state.ents.at = 0; // read again: what was off is on now
    this._signature = null;
    this._resubscribeAfterReload();
    this._renderDetail();
  }

  async _toggle(kind) {
    const t = this._t;
    const client = this._selected();
    if (!client) return;
    const turnOff = kind === "internet_access" ? !isBlocked(client) : Boolean(client.priority);
    const done =
      kind === "internet_access"
        ? fill(turnOff ? t.toastBlocked : t.toastAllowed, { name: client.name })
        : turnOff
          ? t.toastPriorityOff
          : t.toastPriorityOn;
    await this._deviceAction(kind, !turnOff, done);
  }

  /** Changes the open device at the box itself; a refusal shows as a toast with what the box says. */
  async _deviceAction(action, value, success) {
    const client = this._selected();
    if (!client) return;
    try {
      await this._ws("device/action", { mac: client.mac, action, ...(value === undefined ? {} : { value }) });
      showToast(this.shadowRoot, success);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** Renames a device: the one of the list row, else the open one. */
  async _rename(row) {
    const t = this._t;
    const client = row ?? this._selected();
    if (!client?.entity_id) return;
    const name = await openDialog(this.shadowRoot, t, {
      title: t.renameTitle,
      body: t.renameBody,
      field: { label: t.renameField, value: client.name },
      ok: t.renameOk,
    });
    if (name === null || name === client.name) return;
    await this._call(DOMAIN, "set_name", { name }, client.entity_id, t.toastRenamed);
  }

  _openInHa() {
    const client = this._selected();
    if (client?.device_id) this._navigate(`/config/devices/device/${client.device_id}`);
  }

  /** Opens a page by its address; the same address again still draws the page anew. */
  _go(hash) {
    if (globalThis.location.hash === hash) this._onHash();
    else globalThis.location.hash = hash;
  }

  _navigate(path) {
    globalThis.history.pushState(null, "", path);
    globalThis.dispatchEvent(new CustomEvent("location-changed"));
  }

  /** Puts the device in a group or takes it out: the label on its "Internet access" entity. */
  async _toggleLabel(labelId) {
    const client = this._selected();
    const entity = client?.actions?.internet_access;
    if (!entity) return;
    await this._setLabels(entity, toggleMac(client.labels ?? [], labelId), this._t.toastGroupChanged);
  }

  async _setLabels(entityId, labels, success) {
    try {
      await this._hass.callWS({ type: "config/entity_registry/update", entity_id: entityId, labels });
      showToast(this.shadowRoot, success);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }

  async _newGroup() {
    const t = this._t;
    const client = this._selected();
    const entity = client?.actions?.internet_access;
    if (!entity) return;
    const name = await openDialog(this.shadowRoot, t, {
      title: t.newGroupTitle,
      body: t.newGroupBody,
      field: { label: t.newGroupField, value: "" },
      ok: t.newGroupOk,
    });
    if (name === null) return;
    try {
      const label = await this._hass.callWS({ type: "config/label_registry/create", name });
      await this._setLabels(entity, toggleMac(client.labels ?? [], label.label_id), fill(t.toastGroupCreated, { name }));
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** Blocks or allows every device of the group at once, after naming them. */
  async _groupBulk() {
    const t = this._t;
    const state = this._state;
    if (!state.filter.startsWith("label:")) return;
    const plan = groupPlan(state.data, state.filter.slice(6), this._hass);
    if (!plan.entities.length) return;
    const n = plan.entities.length;
    const ok = await openDialog(this.shadowRoot, t, {
      title: fill(plan.block ? t.bulkBlockTitle : t.bulkAllowTitle, { n }),
      body: plan.block ? t.bulkBlockBody : t.bulkAllowBody,
      list: plan.names,
      ok: plan.block ? t.groupBlockAll : t.groupAllowAll,
      danger: plan.block,
    });
    if (!ok) return;
    try {
      await this._hass.callService("switch", plan.block ? "turn_off" : "turn_on", {
        entity_id: plan.entities,
      });
      showToast(this.shadowRoot, fill(plan.block ? t.toastBulkBlocked : t.toastBulkAllowed, { n }));
    } catch (err) {
      showToast(this.shadowRoot, fill(t.toastFailed, { error: err?.message ?? err }));
    }
  }

  /** One call to Home Assistant; a refusal shows as a toast with what Home Assistant says. */
  async _call(domain, service, data, entityId, success) {
    try {
      await this._hass.callService(domain, service, data, { entity_id: entityId });
      showToast(this.shadowRoot, success);
    } catch (err) {
      showToast(this.shadowRoot, fill(this._t.toastFailed, { error: err?.message ?? err }));
    }
  }
}

mixin(FritzboxNetworkPanel, AddressMethods);
mixin(FritzboxNetworkPanel, ChartMethods);
mixin(FritzboxNetworkPanel, PhoneMethods);

if (typeof customElements !== "undefined" && !customElements.get("fritzbox-network-panel")) {
  customElements.define("fritzbox-network-panel", FritzboxNetworkPanel);
}

export { FritzboxNetworkPanel };
