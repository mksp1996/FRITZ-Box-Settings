import assert from "node:assert/strict";
import test from "node:test";

globalThis.HTMLElement = class {};

const base = "../../custom_components/fritz_box_settings/frontend/";
const network = await import(`${base}panel-network.js`);
const device = await import(`${base}panel-device.js`);
const entities = await import(`${base}panel-entities.js`);
const texts = await import(`${base}texts.js`);
const cleanup = await import(`${base}panel-cleanup.js`);
const filter = await import(`${base}panel-filter.js`);
const panel = await import(`${base}fritzbox-network-panel.js`);
const map = await import(`${base}panel-map.js`);
const shared = await import(`${base}shared.js`);

const t = texts.panelTexts("de");
const NOW = Date.parse("2026-11-01T12:00:00Z");
const day = (n) => new Date(NOW - n * 86400000).toISOString();

const data = {
  can_write: true,
  nodes: [
    { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 100, utilization: 85, noise_dbm: -95 } } },
    { mac: "bb", name: "Repeater", role: "slave", radios: {} },
  ],
  clients: [
    {
      mac: "01", id: "000000000001", name: "tv <b>", ip: "192.0.2.1", vendor: "ACME", online: true, ap_mac: "aa",
      link_type: "lan", rate_download: 1000, rate_upload: 1000, wan_access: false, created_at: day(100),
      entity_id: "device_tracker.tv", device_id: "d1",
      actions: { internet_access: "switch.tv_i", priority: "switch.tv_p", wake_on_lan: "button.tv_w", access_profile: "select.tv_s" },
    },
    { mac: "02", id: "000000000002", name: "old", ip: null, online: false, ap_mac: null, link_type: null, last_online: day(3), actions: {} },
  ],
};
const state = { data, filter: "all", query: "", sort: "name", group: "ap", closed: new Set(), sel: null, threshold: -75 };
const hass = {
  states: {
    "switch.tv_i": { state: "off" },
    "switch.tv_p": { state: "on" },
    "button.tv_w": { state: "unknown" },
    "select.tv_s": { state: "Kinder", attributes: { options: ["Standard", "Kinder"] } },
  },
};

test("the when text says today, yesterday, days or unknown", () => {
  assert.equal(network.whenText(day(0), NOW, t), "heute");
  assert.equal(network.whenText(day(1), NOW, t), "gestern");
  assert.equal(network.whenText(day(5), NOW, t), "vor 5 Tagen");
  assert.equal(network.whenText(null, NOW, t), "unbekannt");
  // calendar days, not periods of 24 hours: yesterday late is yesterday early in the morning
  const morning = new Date(2026, 10, 1, 8, 0).getTime();
  assert.equal(network.whenText(new Date(2026, 9, 31, 22, 0).toISOString(), morning, t), "gestern");
  assert.equal(network.whenText(new Date(2026, 10, 1, 0, 30).toISOString(), morning, t), "heute");
});

test("the time with the clock says today or yesterday with the time, else the date", () => {
  const morning = new Date(2026, 10, 1, 8, 0).getTime();
  assert.equal(network.whenAt(new Date(2026, 10, 1, 7, 5).toISOString(), morning, t, "de"), "heute, 07:05");
  assert.equal(network.whenAt(new Date(2026, 9, 31, 22, 0).toISOString(), morning, t, "de"), "gestern, 22:00");
  assert.equal(network.whenAt(new Date(2026, 9, 3, 12, 0).toISOString(), morning, t, "de"), "3. Okt.");
  assert.equal(network.whenAt(new Date(2025, 9, 3, 12, 0).toISOString(), morning, t, "de"), "3. Okt. 2025");
  assert.equal(network.whenAt(null, morning, t, "de"), "unbekannt");
});

test("in the filter new a row says since when the device is known", () => {
  const fresh = { ...data.clients[0], created_at: day(2) };
  const html = network.renderGroups({ ...state, language: "de", filter: "new", data: { ...data, clients: [fresh] } }, t, NOW);
  assert.match(html, /neu seit 30\. Okt\. · 192\.0\.2\.1 · ACME/);
  assert.doesNotMatch(network.renderGroups({ ...state, language: "de", data: { ...data, clients: [fresh] } }, t, NOW), /neu seit/);
});

test("the filter row has three fixed chips with a number and the button for the menu", () => {
  const html = network.renderChips(state, t, NOW);
  assert.match(html, /data-filter="all"[^>]*>Alle<b>2<\/b>/);
  assert.match(html, /data-filter="online"[^>]*>Online<b>1<\/b>/);
  assert.match(html, /data-filter="offline"[^>]*>Offline<b>1<\/b>/);
  // the number shown is only a word of its own while a search narrows the list
  assert.doesNotMatch(network.renderChips(state, t, NOW, 2), /class="shown"/);
  assert.match(network.renderChips({ ...state, query: "tv" }, t, NOW, 1), /<span class="shown" aria-hidden="true">1 von 2 angezeigt<\/span>/);
  assert.doesNotMatch(html, /data-filter="blocked"/);
  // LAN, blocked, no access point; "new" needs a time on record, which "old" lacks
  assert.match(html, /id="morebtn"[^>]*aria-expanded="false"[^>]*aria-label="Weitere Filter, 3 verfügbar"/);
  assert.equal(network.renderFilterMenu(state, t, NOW), "");
});

test("the menu offers the other filters with something to show, and the chosen one", () => {
  const html = network.renderFilterMenu({ ...state, menu: true }, t, NOW);
  assert.match(html, /role="menu"/);
  assert.match(html, /role="menuitemradio" aria-checked="false" data-filter="blocked"[^>]*>.*Gesperrt<\/span><b>1<\/b>/);
  assert.match(html, /data-filter="guest"[^>]*>.*Gast<\/span><b>0<\/b>/);
  assert.doesNotMatch(html, /data-filter="private"/);
  assert.doesNotMatch(html, /data-filter="online"/);
  const chosen = network.renderFilterMenu({ ...state, menu: true, filter: "guest" }, t, NOW);
  assert.match(chosen, /aria-checked="true" data-filter="guest"/);
});

test("a chosen other filter stands as a chip with ×, which goes back to all", () => {
  const html = network.renderChips({ ...state, filter: "blocked" }, t, NOW);
  assert.match(html, /data-filter="all" data-k="f-active" aria-pressed="true" aria-label="Filter Gesperrt entfernen">Gesperrt<b>1<\/b><span class="x">/);
  assert.match(html, /data-filter="all" data-k="f-all" aria-pressed="false"/);
});

test("the menu logic counts what is on offer and keeps a chosen group without devices", () => {
  const menu = shared.filterMenu(groupData, "label:gone", NOW);
  assert.deepEqual(menu.primary.map((f) => f.id), ["all", "online", "offline"]);
  // "guest" is always offered, with none to show too
  assert.deepEqual(menu.others.map((f) => f.id), ["lan", "guest", "blocked", "unassigned"]);
  assert.equal(menu.active, "label:gone");
  assert.deepEqual(menu.labels.map((l) => [l.id, l.count]), [["kids", 1]]);
  assert.equal(menu.available, 4);
  const kept = shared.filterMenu({ ...groupData, labels: [...groupData.labels, { id: "gone", name: "Gone" }] }, "label:gone", NOW);
  assert.deepEqual(kept.labels.map((l) => [l.id, l.count]), [["kids", 1], ["gone", 0]]);
  assert.equal(kept.available, 4);
  assert.equal(shared.filterMenu(groupData, "online", NOW).active, null);
});

test("the groups show access points with radios, names are escaped", () => {
  const html = network.renderGroups({ ...state, language: "de" }, t, NOW);
  assert.match(html, /Box/);
  assert.match(html, /1 LAN/);
  assert.match(html, /Kanal 100/);
  assert.match(html, /85 % Auslastung/);
  assert.match(html, /tv &lt;b&gt;/);
  assert.doesNotMatch(html, /tv <b>/);
  assert.match(html, /Nicht zugeordnet/);
  assert.match(html, /zuletzt online 29\. Okt\./);
});

test("nothing to show gives an empty state", () => {
  const html = network.renderGroups({ ...state, query: "zzz" }, t, NOW);
  assert.match(html, /Keine passenden Geräte/);
});

test("a closed access point shows no devices", () => {
  const html = network.renderGroups({ ...state, closed: new Set(["aa"]) }, t, NOW);
  assert.match(html, /ap closed/);
});

test("an action needs the right, an IP address and its entity", () => {
  const client = data.clients[0];
  assert.equal(device.actionStatus(client, "internet_access", hass, false).reason, "noRights");
  assert.equal(device.actionStatus({ ...client, ip: null }, "internet_access", hass, true).reason, "noIp");
  // the device has the entity, Home Assistant shows no state: it is switched off in the registry
  assert.equal(device.actionStatus(client, "priority", { states: {} }, true).reason, "disabled");
  assert.equal(device.actionStatus(client, "priority", { states: { "switch.tv_p": { state: "unavailable" } } }, true).reason, "noEntity");
  assert.equal(device.actionStatus({ ...client, actions: {} }, "priority", hass, true).reason, "noEntity");
  assert.equal(device.actionStatus(client, "priority", hass, true).reason, null);
  assert.equal(
    device.actionStatus({ ...client, ip: null }, "wake_on_lan", hass, true, { needsIp: false }).reason,
    null
  );
  assert.equal(device.entityState({ states: { x: { state: "unavailable" } } }, "x"), null);
});

test("the device page shows the data and the actions", () => {
  const withProfiles = { ...data, profiles: [{ id: "filtprof1", name: "Standard" }, { id: "filtprof2", name: "Kinder" }] };
  const client = { ...data.clients[0], filter_profile_id: "filtprof2", priority: true };
  const html = device.renderDevice(client, { t, now: NOW, data: withProfiles, hass, threshold: -75 });
  assert.match(html, /<h1 id="dtitle" tabindex="-1">tv &lt;b&gt;<\/h1>/);
  assert.match(html, /Internet gesperrt/);
  assert.match(html, /aria-checked="false"[^>]*data-sw="internet_access"/);
  assert.match(html, /aria-checked="true"[^>]*data-sw="priority"/);
  assert.match(html, /<option value="filtprof2" selected>Kinder<\/option>/);
  assert.match(html, /<option value="filtprof1" >Standard<\/option>/);
});

test("without the right the actions are off and say why", () => {
  const html = device.renderDevice(data.clients[0], {
    t, now: NOW, data: { ...data, can_write: false }, hass, threshold: -75,
  });
  assert.match(html, /FRITZ!Box Einstellungen/);
  assert.match(html, /role="switch"[^>]*disabled/);
});

test("only an offline device can be woken", () => {
  const ctx = { t, now: NOW, data, hass, threshold: -75 };
  assert.match(device.renderDevice(data.clients[0], ctx), /data-act="wol"[^>]*disabled/);
  const offline = { ...data.clients[0], online: false, ip: null };
  assert.doesNotMatch(device.renderDevice(offline, ctx), /data-act="wol"[^>]*disabled/);
});

test("an unknown device shows a hint and the way back", () => {
  const html = device.renderDevice(null, { t, now: NOW, data, hass, view: "map" });
  assert.match(html, /Gerät nicht gefunden/);
  assert.match(html, /data-act="back"[^>]*>.*Netzkarte<\/button>/);
});

test("the device page is a page of its own: back to where it came from, paging, the connection path", () => {
  const pager = shared.pagerFor(data.clients, "000000000001");
  const html = device.renderDevice(data.clients[0], { t, now: NOW, data, hass, threshold: -75, pager, view: "list" });
  assert.match(html, /data-act="back"[^>]*>.*Liste<\/button>/);
  assert.match(html, /<span aria-hidden="true">1 \/ 2<\/span>/);
  assert.match(html, /data-go="" data-k="prev"[^>]*disabled/);
  assert.match(html, /data-go="000000000002" data-k="next" aria-label="Nächstes Gerät: old"/);
  assert.match(html, /class="path" role="img" aria-label="Verbindungsweg: Internet, Box, tv &lt;b&gt; über LAN"/);
  assert.match(html, /data-act="show-map"/);
});

test("the connection path goes through the repeater with the line of its uplink", () => {
  const nodes = [data.nodes[0], { ...data.nodes[1], uplink: { type: "wlan", band: "5ghz", signal_dbm: -58 } }];
  const client = { ...data.clients[0], ap_mac: "bb", link_type: "wlan", band: "2_4ghz", signal_dbm: -70 };
  const steps = device.connectionPath(client, { nodes }, t, -75);
  assert.deepEqual(steps.filter((s) => s.kind).map((s) => s.name), ["Internet", "Box", "Repeater", "tv <b>"]);
  assert.deepEqual(steps.filter((s) => !s.kind).map((s) => [s.style, s.text]), [
    ["plain", ""],
    ["wlan", "WLAN 5 GHz · -58 dBm"],
    ["wlan", "WLAN 2,4 GHz · -70 dBm"],
  ]);
  const unknown = device.connectionPath(client, data, t, -75);
  assert.deepEqual(unknown[3], { style: "unknown", text: "unbekannt" });
  const offline = device.connectionPath({ ...client, online: false }, data, t, -75);
  assert.equal(offline.at(-2).text, "offline");
});

test("the controls work without entities", () => {
  const off = { states: { "switch.tv_i": { state: "off" } } };
  const html = device.renderDevice(data.clients[0], { t, now: NOW, data, hass: off, threshold: -75 });
  assert.match(html, /data-sw="priority"[^>]*>/);
  assert.doesNotMatch(html, /data-sw="priority"[^>]*disabled/);
  // the card "In Home Assistant" is read after the page opens; until then it says so
  assert.match(html, /entcard" aria-busy="true"[^>]*>[\s\S]*Liest, was Home Assistant von diesem Gerät kennt/);
  assert.doesNotMatch(html, /entities-note/);
});

test("the plan to switch on lists only what is off, can be written and is not under way", () => {
  const client = data.clients[0];
  const off = { states: { "switch.tv_i": { state: "off" } } };
  assert.deepEqual(device.enablePlan(client, off, true), ["switch.tv_p", "select.tv_s", "button.tv_w"]);
  assert.deepEqual(device.enablePlan(client, off, true, new Set(["switch.tv_p"])), ["select.tv_s", "button.tv_w"]);
  assert.deepEqual(device.enablePlan(client, hass, true), []);
  // without the right of the box user nothing would work after switching on
  assert.deepEqual(device.enablePlan(client, off, false), []);
  // without an IPv4 address only Wake on LAN is left
  assert.deepEqual(device.enablePlan({ ...client, ip: null }, off, true), ["button.tv_w"]);
  assert.deepEqual(device.enablePlan(null, off, true), []);
});

test("the texts are complete in both languages", () => {
  const keys = (o, p = "") => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
  assert.deepEqual(keys(texts.TEXTS.de).sort(), keys(texts.TEXTS.en).sort());
  assert.equal(texts.panelTexts("de-AT"), texts.TEXTS.de);
  assert.equal(texts.panelTexts("fr"), texts.TEXTS.en);
  assert.equal(texts.fill("{n} Geräte", { n: 3 }), "3 Geräte");
});

test("the panel element is defined for Home Assistant", () => {
  assert.equal(typeof panel.FritzboxNetworkPanel, "function");
});

const cleanupState = {
  cleanup: {
    days: 30,
    devices: [
      { mac: "a", name: "old <i>", vendor: "ACME", last_online: day(200), days: 200 },
      { mac: "b", name: "mid", vendor: null, last_online: day(60), days: 60 },
      { mac: "c", name: "fresh", vendor: null, last_online: day(35), days: 35 },
    ],
    hidden: [{ mac: "z", name: "gone" }],
  },
  cleanupDays: 50,
  picked: new Set(["a", "c"]),
};

test("the clean-up page offers the devices gone for long enough, names are escaped", () => {
  const html = cleanup.renderStale(cleanupState, t, NOW);
  assert.match(html, /old &lt;i&gt;/);
  assert.match(html, /mid/);
  assert.doesNotMatch(html, /fresh/);
  assert.match(html, /1 ausgewählt/);
  assert.match(html, /1 Geräte entfernen/);
  assert.match(html, /2 Geräte sind seit mindestens 50 Tagen offline/);
  assert.ok(html.indexOf("old") < html.indexOf("mid"), "the device gone for longest comes first");
});

test("a device that fell out of the offer is no longer picked", () => {
  assert.deepEqual(cleanup.pickedMacs(cleanupState), ["a"]);
  assert.match(cleanup.renderStale({ ...cleanupState, picked: new Set() }, t, NOW), /data-act="hide"[^>]*disabled/);
});

test("the clean-up page says when all is tidy, and lists the hidden devices", () => {
  assert.match(cleanup.renderStale({ ...cleanupState, cleanupDays: 365 }, t, NOW), /Alles aufgeräumt/);
  assert.match(cleanup.renderStale({ cleanup: null, picked: new Set() }, t, NOW), /Lädt/);
  assert.doesNotMatch(cleanup.renderHidden(cleanupState, t), /data-unhide/);
  assert.match(cleanup.renderHidden(cleanupState, t), /aria-expanded="false"/);
  assert.match(cleanup.renderHidden({ ...cleanupState, hiddenOpen: true }, t), /data-unhide="z"/);
  assert.match(cleanup.renderHidden({ cleanup: { hidden: [] } }, t), /Noch nichts entfernt/);
});

const page = {
  current: { filter_mode: "all", filter_devices: [], ignore_guests: false, ignore_private_macs: false },
  draft: { filter_mode: "include", filter_devices: ["x"], ignore_guests: false, ignore_private_macs: false },
  preview: {
    keep: [{ mac: "x", name: "kept" }],
    add: [],
    remove: [{ mac: "y", name: "lost <b>" }],
    devices: [
      { mac: "x", name: "kept" },
      { mac: "y", name: "lost <b>" },
    ],
  },
  search: "",
};

test("the filter page shows the mode and the picker only when needed", () => {
  assert.match(filter.renderFilterControls(page, t), /data-mode="include" aria-pressed="true"/);
  assert.match(filter.renderPicker(page, t), /data-fpick="x" checked/);
  assert.match(filter.renderPicker(page, t), /lost &lt;b&gt;/);
  assert.equal(filter.renderPicker({ ...page, draft: { ...page.draft, filter_mode: "all" } }, t), "");
  assert.doesNotMatch(filter.renderPicker({ ...page, search: "zzz" }, t), /data-fpick/);
});

test("the preview says what is removed, and applying needs a change", () => {
  const html = filter.renderPreview(page, t);
  assert.match(html, /Wird samt Entitäten entfernt: lost &lt;b&gt;/);
  assert.match(html, /data-act="apply">/);
  // nothing changes: the bar says so alone, with no numbers, no warning and no red button, even if the preview lists removals
  const same = filter.renderPreview({ ...page, draft: page.current }, t);
  assert.match(same, /Mit diesem Filter ändert sich nichts/);
  assert.match(same, /class="btn p" data-act="apply" disabled/);
  assert.doesNotMatch(same, /werden entfernt|Wird samt Entitäten|note bad|danger/);
  assert.match(filter.renderPreview({ ...page, preview: null }, t), /Lädt/);
});

const groupData = {
  ...data,
  labels: [{ id: "kids", name: "Kinder <i>" }],
  clients: [
    { ...data.clients[0], labels: ["kids"] },
    { ...data.clients[1], labels: [] },
  ],
};
const groupState = { ...state, data: groupData, filter: "label:kids" };

test("a group shows in the menu with its count, and as a chip and a bar when it is the filter", () => {
  const menu = network.renderFilterMenu({ ...groupState, menu: true }, t, NOW);
  assert.match(menu, /aria-checked="true" data-filter="label:kids"/);
  assert.match(menu, /Kinder &lt;i&gt;<\/span><b>1<\/b>/);
  const chips = network.renderChips(groupState, t, NOW);
  assert.match(chips, /aria-label="Filter Kinder &lt;i&gt; entfernen">/);
  assert.match(chips, /Kinder &lt;i&gt;<b>1<\/b>/);
  const bar = network.renderGroupBar(groupState, t, hass);
  assert.match(bar, /Kinder &lt;i&gt;/);
  assert.match(bar, /1 Geräte/);
  assert.equal(network.renderGroupBar({ ...groupState, filter: "all" }, t, hass), "");
});

test("the group button blocks when every device may go online, else allows", () => {
  const allowed = { states: { "switch.tv_i": { state: "on" } } };
  assert.match(network.renderGroupBar(groupState, t, allowed), /class="btn d" data-act="group-bulk">Alle sperren/);
  assert.match(network.renderGroupBar(groupState, t, hass), /class="btn p" data-act="group-bulk">Alle freigeben/);
  const plan = network.groupPlan(groupData, "kids", hass);
  assert.equal(plan.block, false);
  assert.deepEqual(plan.entities, ["switch.tv_i"]);
  assert.deepEqual(plan.names, ["tv <b>"]);
  assert.deepEqual(network.groupPlan(groupData, "kids", { states: {} }).entities, []);
});

test("the device page offers the groups and the links to the history", () => {
  const html = device.renderDevice(groupData.clients[0], { t, now: NOW, data: groupData, hass, threshold: -75 });
  assert.match(html, /data-label="kids" aria-pressed="true"/);
  assert.match(html, /data-act="new-group"/);
  assert.match(html, /data-act="logbook"[^>]*>.*Logbuch in HA</);
  assert.match(html, /data-act="history"[^>]*>.*Verlauf in HA</);
  // the explanations of the groups and of the history are one note
  assert.equal((html.match(/<details class="explain"/g) ?? []).length, 1);
  assert.match(html, /<summary>Hinweis<\/summary><p class="hint">Eine Gruppe[^<]*<\/p><p class="hint">[^<]*Logbuch/);
  const bare = { ...groupData.clients[0], actions: {} };
  const without = device.renderDevice(bare, { t, now: NOW, data: groupData, hass, threshold: -75 });
  assert.match(without, /Gruppen brauchen die Entität/);
  assert.doesNotMatch(without, /data-label=/);
  const noTracker = { ...groupData.clients[0], entity_id: null };
  assert.doesNotMatch(device.renderDevice(noTracker, { t, now: NOW, data: groupData, hass, threshold: -75 }), /data-act="logbook"/);
});

test("the actions of the device stand next to its name, the rare ones behind the menu", () => {
  const html = device.renderDevice(groupData.clients[0], { t, now: NOW, data: groupData, hass, threshold: -75 });
  const head = html.slice(html.indexOf('<div class="dtitlerow">'), html.indexOf('<div class="chips-row">'));
  for (const act of ["rename", "show-map", "cap-device", "ha", "logbook", "history", "remove"]) assert.match(head, new RegExp(`data-act="${act}"`));
  assert.match(head, /<h1 id="dtitle" tabindex="-1">[^<]*<\/h1><div class="dacts">/);
  assert.match(head, /<details class="moremenu" data-note="dev-more"><summary class="icon-btn" title="Weitere Aktionen" aria-label="Weitere Aktionen">/);
  // nothing of it is left in a card at the end of the page
  assert.equal(html.match(/data-act="rename"/g).length, 1);
  assert.doesNotMatch(html, /class="label">Gerät</);
});

test("the groups are a way to group the list", () => {
  const html = network.renderGroups({ ...groupState, filter: "all", group: "label" }, t, NOW);
  assert.match(html, /Kinder &lt;i&gt;/);
  assert.match(html, /Ohne Gruppe/);
});

const mapData = {
  can_write: true,
  nodes: [
    { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 80 } } },
    { mac: "bb", name: "Repeater", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -58 } },
    { mac: "cc", name: "Garden", role: "slave", radios: {}, uplink: null },
  ],
  labels: [],
  clients: [
    { id: "000000000011", mac: "11", name: "Zeta TV", online: true, ap_mac: "aa", link_type: "lan" },
    { id: "000000000012", mac: "12", name: "alpha phone", online: false, ap_mac: "aa", link_type: "wlan", band: "5ghz", last_online: day(2) },
    { id: "000000000013", mac: "13", name: "Beta phone", online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", signal_dbm: -78, rate_download: 10, rate_max_download: 400 },
    { id: "000000000014", mac: "14", name: "Plug", online: true, ap_mac: "bb", link_type: "wlan", band: "2_4ghz", signal_dbm: -60, wan_access: false },
    { id: "000000000015", mac: "15", name: "Mystery", online: false, ap_mac: null, link_type: null },
    { id: "000000000016", mac: "16", name: "Odd", online: true, ap_mac: "aa", link_type: "wlan", band: null },
  ],
};
const mapState = { data: mapData, filter: "all", query: "", sort: "name", group: "ap", closed: new Set(), threshold: -75, names: true, view: "map" };

test("an access point has a line for the cable and each band, online devices first", () => {
  const atBox = mapData.clients.filter((c) => c.ap_mac === "aa");
  const buses = shared.mapBuses(atBox);
  assert.deepEqual(buses.map((b) => [b.key, b.type]), [["lan", "lan"], ["5ghz", "wlan"], ["wlan", "wlan"]]);
  assert.deepEqual(buses[1].clients.map((c) => c.name), ["Beta phone", "alpha phone"]);
  assert.equal(shared.busOf({ link_type: "wlan", band: "6ghz" }), "6ghz");
  assert.equal(shared.busOf({ link_type: null }), "none");
});

test("the islands keep their access point and count what the filter hides", () => {
  const shown = mapData.clients.filter((c) => c.online);
  const islands = shared.mapIslands(mapData, shown);
  assert.deepEqual(islands.map((i) => [i.key, i.shown, i.hidden]), [["aa", 3, 1], ["bb", 1, 0], ["cc", 0, 0], ["none", 0, 1]]);
  // nobody without an access point at all: no island for them
  const placed = { ...mapData, clients: mapData.clients.filter((c) => c.ap_mac) };
  assert.deepEqual(shared.mapIslands(placed, placed.clients).map((i) => i.key), ["aa", "bb", "cc"]);
});

test("paging follows the order of the view and skips nothing, each device once", () => {
  const order = map.mapOrder(mapData, mapData.clients).map((c) => c.name);
  assert.deepEqual(order, ["Zeta TV", "Beta phone", "alpha phone", "Odd", "Plug", "Mystery"]);
  const list = network.listOrder({ ...mapState, group: "label", data: { ...mapData, labels: [{ id: "a", name: "A" }, { id: "b", name: "B" }], clients: mapData.clients.map((c, i) => ({ ...c, labels: i < 2 ? ["a", "b"] : [] })) } }, NOW);
  assert.equal(list.length, mapData.clients.length);
  const pager = shared.pagerFor(map.mapOrder(mapData, mapData.clients), "000000000012");
  assert.equal(pager.index, 2);
  assert.equal(pager.prev.name, "Beta phone");
  assert.equal(pager.next.name, "Odd");
  assert.deepEqual(shared.pagerFor([], "x"), { index: -1, total: 0, prev: null, next: null });
});

test("the line to a repeater is drawn by its uplink, and neutral without one", () => {
  assert.equal(shared.uplinkStyle(mapData.nodes[1]), "wlan");
  assert.equal(shared.uplinkStyle({ uplink: { type: "lan" } }), "lan");
  assert.equal(shared.uplinkStyle(mapData.nodes[2]), "unknown");
  assert.equal(shared.uplinkStyle({}), "unknown");
});

test("a node has initials and says everything for a screen reader", () => {
  assert.equal(shared.initials("iPad Ben"), "IB");
  assert.equal(shared.initials("Ökö-Gerät 2"), "ÖG");
  assert.equal(shared.initials("NAS"), "N");
  assert.equal(shared.initials(""), "");
  assert.equal(map.nodeLabel(mapData.clients[2], t, NOW, -75), "Beta phone, online, WLAN 5 GHz, -78 dBm, schwache Verbindung");
  assert.equal(map.nodeLabel(mapData.clients[1], t, NOW, -75), "alpha phone, offline, zuletzt online vor 2 Tagen, WLAN 5 GHz");
  assert.equal(map.nodeLabel(mapData.clients[3], t, NOW, -75), "Plug, online, WLAN 2,4 GHz, -60 dBm, Internet gesperrt");
});

test("the map draws islands with real buttons, the uplink, hidden devices and the legend", () => {
  const shown = mapData.clients.filter((c) => c.online);
  const html = map.renderMap({ ...mapState, hl: "000000000013" }, t, NOW, shown);
  assert.match(html, /class="isle root" data-node="aa" data-up=""/);
  assert.match(html, /class="isle " data-node="bb" data-up="wlan"/);
  assert.match(html, /class="isle " data-node="cc" data-up="unknown"/);
  assert.match(html, /Angebunden per WLAN 5 GHz, -58 dBm/);
  assert.match(html, /<button class="nd lan" data-dev="000000000011" aria-label="Zeta TV, online, LAN"/);
  assert.match(html, /class="nd weak hl" data-dev="000000000013"/);
  assert.match(html, /class="nd blk" data-dev="000000000014"[^>]*><span class="c" aria-hidden="true">P<span class="bd">⦸/);
  assert.match(html, /1 durch den Filter ausgeblendet/);
  assert.match(html, /5 GHz · Kanal 36 · 80 %/);
  assert.match(html, /class="load busy"/);
  assert.match(html, /Legende/);
  assert.match(html, /data-act="names"[^>]*>Namen ausblenden/);
  assert.match(map.renderMap({ ...mapState, names: false }, t, NOW, shown), /class="isl compact"/);
});

const internetPage = await import(`${base}panel-internet.js`);
const sharedHelpers = await import(`${base}shared.js`);

test("rates read as kbit/s, Mbit/s with one place and, from 100, without", () => {
  assert.equal(sharedHelpers.formatRate(56316, "en"), "56.3 Mbit/s");
  assert.equal(sharedHelpers.formatRate(56316, "de"), "56,3 Mbit/s");
  assert.equal(sharedHelpers.formatRate(250000, "en"), "250 Mbit/s");
  assert.equal(sharedHelpers.formatRate(640, "en"), "640 kbit/s");
  assert.equal(sharedHelpers.formatRate(null, "en"), "–");
});

test("a duration shows its two largest units", () => {
  const units = { d: "d", h: "h", m: "min" };
  assert.equal(sharedHelpers.formatDuration(65439, units), "18 h 10 min");
  assert.equal(sharedHelpers.formatDuration(3 * 86400 + 4 * 3600 + 59, units), "3 d 4 h");
  assert.equal(sharedHelpers.formatDuration(90, units), "1 min");
  assert.equal(sharedHelpers.formatDuration(null, units), "–");
});

test("the chart needs two samples and puts the larger rate at the top", () => {
  assert.equal(sharedHelpers.sparkPaths([[0, 1, 1]], 100, 50), null);
  assert.equal(sharedHelpers.sparkPaths(null, 100, 50), null);
  const paths = sharedHelpers.sparkPaths([[0, 0, 0], [60, 100, 50]], 100, 50);
  assert.equal(paths.top, 100);
  assert.equal(paths.seconds, 60);
  // download ends at the top of the box (y = 1), upload at half of it
  assert.match(paths.down, /^M0\.0 49\.0 L100\.0 1\.0$/);
  assert.match(paths.up, /L100\.0 25\.0$/);
});

test("the load is the share of the line rate, at most 100", () => {
  assert.equal(sharedHelpers.usedPercent(28000, 56000), 50);
  assert.equal(sharedHelpers.usedPercent(90000, 56000), 100);
  assert.equal(sharedHelpers.usedPercent(null, 56000), null);
  assert.equal(sharedHelpers.usedPercent(100, 0), null);
});

test("the internet page is a route of its own", () => {
  assert.deepEqual(sharedHelpers.routeFromHash("#/internet"), { tab: "internet", device: null });
  assert.deepEqual(sharedHelpers.routeFromHash("#/volume"), { tab: "volume", device: null });
  assert.deepEqual(sharedHelpers.routeFromHash("#/ports"), { tab: "ports", device: null });
  // the diagnosis lives in the box now
  assert.deepEqual(sharedHelpers.routeFromHash("#/diagnose"), { tab: "check", device: null });
});

const internet = {
  connected: true,
  uptime: 65439,
  last_error: "ERROR_NONE",
  access_type: "DSL",
  rate_down: 56316,
  rate_up: 11260,
  external_ipv4: "203.0.113.7",
  external_ipv6: "2001:db8::1",
  ipv6_prefix: "2001:db8:1::",
  ipv6_prefix_length: 56,
  dns: ["198.51.100.1", "198.51.100.2", "2001:db8::53"],
  dsl: {
    modulation: "VDSL",
    profile: "17a",
    rate_down: 56316,
    rate_up: 11260,
    max_rate_down: 96347,
    max_rate_up: 34957,
    noise_margin_down: 17,
    noise_margin_up: 22,
    attenuation_down: 7,
    attenuation_up: 7,
    fec_errors: 96,
    crc_errors: 0,
  },
  throughput: { down: 38200, up: 4100 },
  samples: [[1000, 10, 5], [1030, 20000, 100]],
  events: [{ time: "2026-11-01T01:00:00Z", kind: "ip_changed", detail: "203.0.113.9" }],
  addresses: {
    ipv4: [
      { value: "203.0.113.9", since: "2026-11-01T01:00:00Z", until: null },
      { value: "203.0.113.7", since: "2026-10-01T01:00:00Z", until: "2026-11-01T01:00:00Z" },
    ],
  },
};

test("the internet page shows the connection, the load, the line and the events", () => {
  const t = texts.panelTexts("en");
  const html = internetPage.renderInternet(internet, { t, language: "en", now: Date.parse("2026-11-01T12:00:00Z") });
  assert.match(html, /203\.0\.113\.7/);
  assert.match(html, /2001:db8:1::\/56/);
  assert.match(html, /198\.51\.100\.1/);
  assert.match(html, /38\.2 Mbit\/s/);
  assert.match(html, /of 56\.3 Mbit\/s line rate/);
  assert.match(html, /18 h 10 min/);
  assert.match(html, /VDSL, profile 17a/);
  assert.match(html, /FEC errors since sync<\/span><b>96<\/b>/);
  assert.match(html, /CRC errors since sync<\/span><b>0<\/b>/);
  assert.match(html, /External IPv4 changed to 203\.0\.113\.9/);
  assert.match(html, /aria-valuenow="68"/);
  assert.match(html, /<svg class="spark"/);
  // every DNS server is listed, and the addresses that were in use before
  assert.match(html, /<code>198\.51\.100\.2<\/code>/);
  assert.match(html, /<code>2001:db8::53<\/code>/);
  assert.match(html, /Address history/);
  assert.match(html, /<code>203\.0\.113\.7<\/code>/);
  assert.match(html, /<span class="badge">current<\/span>/);
});

test("the address history is one row per dial-in, the kinds that changed together side by side", () => {
  const rows = internetPage.addressRows({
    ipv4: [
      { value: "2.2.2.2", since: "2026-11-04T01:00:05Z", until: null },
      { value: "1.1.1.1", since: "2026-11-03T01:00:02Z", until: "2026-11-04T01:00:05Z" },
    ],
    ipv6: [
      { value: "b::1", since: "2026-11-04T01:00:09Z", until: null },
      { value: "a::1", since: "2026-11-03T01:00:00Z", until: "2026-11-04T01:00:09Z" },
    ],
  });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].ipv4.value, "2.2.2.2");
  assert.equal(rows[0].ipv6.value, "b::1");
  assert.equal(rows[1].ipv4.value, "1.1.1.1");
  assert.equal(rows[1].ipv6.value, "a::1");
});

test("without a line, a rate or a history the page still draws and says what is missing", () => {
  const t = texts.panelTexts("de");
  const bare = { ...internet, dsl: null, throughput: null, samples: [], events: [], addresses: {}, connected: false };
  const html = internetPage.renderInternet(bare, { t, language: "de", now: Date.now() });
  assert.doesNotMatch(html, /Leitungsqualität/);
  assert.match(html, /Getrennt/);
  assert.match(html, /nach der nächsten/);
  assert.match(html, /Der Verlauf erscheint/);
  assert.match(html, /Noch nichts vermerkt/);
  assert.match(html, /Noch kein Wechsel/);
  assert.match(internetPage.renderInternet(null, { t, language: "de", now: 0 }), /meldet ihre Internetverbindung nicht/);
});

test("a hostile value from the box is escaped", () => {
  const t = texts.panelTexts("en");
  const html = internetPage.renderInternet({ ...internet, external_ipv4: "<img src=x>" }, { t, language: "en", now: 0 });
  assert.doesNotMatch(html, /<img src=x>/);
});

test("the node of the map reads out the state and the rates", () => {
  const t = texts.panelTexts("en");
  assert.equal(internetPage.nodeLabel(internet, t, "en"), "Internet, connected, 38.2 Mbit/s Download, 4.1 Mbit/s Upload");
  assert.equal(internetPage.nodeLabel({ ...internet, connected: false, throughput: null }, t, "en"), "Internet, disconnected");
  assert.equal(internetPage.nodeRates({ throughput: null }, "en"), null);
});

test("the internet page points out what stands out, the most serious first", () => {
  const now = Date.parse("2026-11-01T12:00:00Z");
  const calm = internetPage.internetHints(internet, now);
  assert.deepEqual(calm, []);
  const keys = (changes) => internetPage.internetHints({ ...internet, ...changes }, now).map((h) => [h.level, h.key]);
  assert.deepEqual(keys({ connected: false }), [["bad", "down"]]);
  const margin = (db) => ({ dsl: { ...internet.dsl, noise_margin_down: db } });
  assert.deepEqual(keys(margin(5)), [["bad", "noiseVeryLow"]]);
  assert.deepEqual(keys(margin(9)), [["warn", "noiseLow"]]);
  assert.deepEqual(keys(margin(10)), []);
  assert.deepEqual(keys({ ...margin(9), connected: false }), [["bad", "down"], ["warn", "noiseLow"]]);
});

test("several new connections in a day are one hint, an old one does not count", () => {
  const now = Date.parse("2026-11-01T12:00:00Z");
  const at = (hours) => new Date(now - hours * 3600000).toISOString();
  const events = (kinds) => kinds.map(([kind, hours]) => ({ kind, time: at(hours), detail: null }));
  const hints = (list) => internetPage.internetHints({ ...internet, events: events(list) }, now).map((h) => h.key);
  assert.deepEqual(hints([["reconnected", 1], ["reconnected", 5], ["reconnected", 9], ["reconnected", 12], ["reconnected", 15]]), ["reconnects"]);
  assert.deepEqual(hints([["reconnected", 1], ["reconnected", 5], ["reconnected", 9], ["reconnected", 12], ["reconnected", 30]]), []);
  // a loss and its new connection are one interruption
  assert.deepEqual(hints([["disconnected", 2], ["reconnected", 1], ["disconnected", 4], ["reconnected", 3]]), []);
  assert.deepEqual(internetPage.internetHints(null, now), []);
});

test("a line that is full for the last samples is noted", () => {
  const now = Date.now();
  const full = [[1, 51000, 100], [2, 52000, 100], [3, 53000, 100]];
  assert.deepEqual(internetPage.internetHints({ ...internet, samples: full }, now).map((h) => h.key), ["saturatedDown"]);
  assert.deepEqual(internetPage.internetHints({ ...internet, samples: full.slice(1) }, now), []);
});

test("the hints show on the page and in both languages", () => {
  const html = internetPage.renderInternet({ ...internet, connected: false }, { t: texts.panelTexts("de"), language: "de", now: Date.now() });
  assert.match(html, /Die Box hat keine Internetverbindung/);
});

test("the line quality shows the spectrum only when the box gave one", () => {
  const t = texts.panelTexts("en");
  const ctx = { t, language: "en", now: Date.now() };
  const withSpectrum = { ...internet, dsl: { ...internet.dsl, spectrum_down: [0, 50, 100, 0], spectrum_up: [20, 40] } };
  const html = internetPage.renderInternet(withSpectrum, ctx);
  assert.match(html, /Signal to noise over the frequency/);
  assert.equal((html.match(/<figure class="spec s[du]">/g) ?? []).length, 2);
  // a gap draws no bar: two of four bars of the download, both of the upload
  assert.equal((html.replace(/<button class="copybtn".*?<\/button>/g, "").match(/<rect /g) ?? []).length, 4);
  assert.doesNotMatch(internetPage.renderInternet(internet, ctx), /Signal to noise over the frequency/);
  assert.doesNotMatch(
    internetPage.renderInternet({ ...internet, dsl: { ...internet.dsl, spectrum_down: [0, 0], spectrum_up: [] } }, ctx),
    /Signal to noise over the frequency/
  );
});

test("the spectrum has axes, average and the dips named by frequency, and the tip reads a point", () => {
  const t = texts.panelTexts("en");
  const ctx = { t, language: "en", now: Date.now() };
  const down = Array(100).fill(300);
  down[10] = down[11] = 100;
  const line = { ...internet, dsl: { ...internet.dsl, profile: "17a", spectrum_down: down, spectrum_up: [] } };
  const html = internetPage.renderInternet(line, ctx);
  assert.match(html, /average 29\.6 dB/);
  assert.match(html, /<em>MHz<\/em>/);
  assert.equal((html.match(/class="dip"/g) ?? []).length, 2);
  assert.match(html, /Download: dips at 1\.[89]–2\.0 MHz/);
  assert.match(html, /class="savg"/);
  assert.equal(shared.plotText([1.93, 30, "DS1"], { fmt: "spec" }, "en"), "1.9 MHz · 30.0 dB · DS1");
  assert.equal(shared.plotText([5.0, null, ""], { fmt: "spec", unused: "not used" }, "en"), "5.0 MHz · not used");
  // an unknown profile has no frequency axis and no named dips
  const unknown = internetPage.renderInternet({ ...line, dsl: { ...line.dsl, profile: null } }, ctx);
  assert.doesNotMatch(unknown, /<em>MHz<\/em>|dips at/);
});

test("the access type is named in the language of the page, an unknown one as the box says it", () => {
  const de = texts.panelTexts("de");
  const en = texts.panelTexts("en");
  assert.equal(internetPage.accessLabel("DSL", de), "DSL");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Fiber", de), "Glasfaser");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Cable", en), "Cable");
  assert.equal(internetPage.accessLabel("Ethernet", en), "Ethernet");
  assert.equal(internetPage.accessLabel("X_AVM-DE_Satellite", en), "X_AVM-DE_Satellite");
  assert.equal(internetPage.accessLabel(null, en), "");
  const html = internetPage.renderInternet({ ...internet, access_type: "X_AVM-DE_Fiber", dsl: null }, { t: de, language: "de", now: Date.now() });
  assert.match(html, /Glasfaser/);
  assert.doesNotMatch(html, /Leitungsqualität/);
});

test("the internet page offers to reconnect in the corner of the first card, and says why it cannot", () => {
  const t = texts.panelTexts("en");
  const page = (canWrite) => internetPage.renderInternet(internet, { t, language: "en", now: Date.now(), canWrite });
  const allowed = page(true);
  assert.match(allowed, /data-act="reconnect" data-k="reconnect">Reconnect/);
  assert.doesNotMatch(allowed, /data-act="reboot"/);
  assert.match(allowed, /hero-foot"><button class="btn" data-act="reconnect"/);
  const refused = page(false);
  assert.match(refused, /data-act="reconnect"[^>]*disabled/);
  assert.match(refused, /may not change settings/);
});

test("the events of the internet page show the clock time, the relative wording is the tooltip", () => {
  const t = texts.panelTexts("en");
  const now = new Date(2026, 10, 13, 18, 0).getTime();
  const at = (d, h, m) => new Date(2026, 10, d, h, m).toISOString();
  const events = [{ kind: "reconnected", time: at(13, 14, 32) }, { kind: "reconnected", time: at(12, 3, 5) }, { kind: "reconnected", time: at(9, 7, 8) }];
  const html = internetPage.renderInternet({ ...internet, events }, { t, language: "en", now, canWrite: true });
  assert.match(html, /title="today">Today, 02:32 PM|title="today">Today, 14:32/);
  assert.match(html, /Yesterday, (03:05 AM|03:05)/);
  assert.match(html, /Mon, Nov 9, (07:08 AM|07:08)|Mon, 9 Nov, 07:08/);
});

const hintsModule = await import(`${base}panel-hints.js`);

test("the network points out a busy radio and a weak repeater link", () => {
  const t = texts.panelTexts("en");
  const data = {
    nodes: [
      { name: "Box", role: "master", radios: { "5ghz": { utilization: 85 }, "2_4ghz": { utilization: 30 } }, uplink: null },
      { name: "Keller", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -80 } },
      { name: "Garten", role: "slave", radios: {}, uplink: { type: "wlan", band: "5ghz", signal_dbm: -60 } },
      { name: "Dach", role: "slave", radios: {}, uplink: { type: "lan", signal_dbm: null } },
    ],
  };
  const hints = hintsModule.networkHints(data, t);
  assert.deepEqual(hints.map((h) => [h.key, h.values.name]), [["radioBusy", "Box"], ["uplinkWeak", "Keller"]]);
  assert.equal(hints[0].values.percent, 85);
  assert.deepEqual(hintsModule.networkHints({ nodes: [] }, t), []);
  assert.deepEqual(hintsModule.networkHints(null, t), []);
  assert.equal(hintsModule.renderHints({ nodes: [] }, t), "");
  assert.match(hintsModule.renderHints(data, t), /5 GHz radio is 85 % busy/);
  // folded to the first hint and how many more; a hint about the radios leads to the Wi-Fi page
  const html = hintsModule.renderHints(data, t);
  assert.match(html, /^<details class="card sec hints hintsum" data-note="net-hints" aria-label="Notes on the network">/);
  assert.match(html, /<summary class="hintline warn">[\s\S]*<span class="one">Box: the 5 GHz radio[^<]*<\/span>[\s\S]*<span class="chip">\+1 more<\/span>/);
  assert.equal((html.match(/data-tab="wlan"/g) ?? []).length, 2);
});

test("a new firmware is a hint only when it differs from the installed one", () => {
  const t = texts.panelTexts("de");
  const data = (installed, latest) => ({ nodes: [], firmware: { installed, latest } });
  assert.match(hintsModule.renderHints(data("8.25", "8.30"), t), /neue Firmware: 8\.30/);
  assert.equal(hintsModule.renderHints(data("8.25", "8.25"), t), "");
  assert.equal(hintsModule.renderHints(data("8.25", null), t), "");
});

const portsPage = await import(`${base}panel-ports.js`);

const forwarding = (over) => ({ uid: null, description: "Web", protocol: "TCP", external_port: 443, external_port_end: null, internal_port: 443, internal_port_end: null, client: "192.0.2.10", family: "ipv4", enabled: true, lease: 0, source: "manual", device_id: "000000000001", device_name: "NAS", device_online: true, ...over });

test("the port forwarding page lists them by device, and says when there are none or they cannot be read", () => {
  const t = texts.panelTexts("en");
  const page = (ports) => internetPage.renderPortsPage(ports, { t });
  // the connection page itself no longer carries them
  assert.doesNotMatch(internetPage.renderInternet(internet, { t, language: "en", now: Date.now(), canWrite: true }), /pfcard/);
  const entries = [
    forwarding({ internal_port: 8443 }),
    forwarding({ description: null, protocol: "UDP", external_port: 5000, internal_port: 5000, client: "192.0.2.250", device_id: null, device_name: null, device_online: null, enabled: false, lease: 3600, source: "upnp" }),
  ];
  const html = page({ entries, manual_known: true });
  assert.match(html, /<button class="linklike" data-dev="000000000001">NAS<\/button>/);
  assert.match(html, /<span class="mono">443<\/span><span class="arrow" aria-hidden="true">→<\/span><span class="mono">8443<\/span>/);
  assert.match(html, /Without a name/);
  assert.match(html, /UPnP · ends after 1 h 0 min/);
  // a device the box does not list is shown by its address, without the online chip
  assert.match(html, /<b>192\.0\.2\.250<\/b>/);
  assert.match(html, /class="pfstate open"><i class="dot warn" aria-hidden="true"><\/i>open/);
  assert.match(page({ entries: [], manual_known: true }), /No ports are open to the internet/);
  assert.match(page("failed"), /did not tell its port forwardings[\s\S]*data-act="ports-retry"[^>]*>Try again/);
  assert.match(page(null), /class="card skel" aria-busy="true"><span class="sr">Loading/);
  // a hostile description is escaped
  assert.doesNotMatch(page({ entries: [{ ...entries[0], description: "<b>x</b>" }], manual_known: true }), /<b>x<\/b>/);
});

test("IPv4 and IPv6 of one forwarding are one row, open only where both are on", () => {
  const rows = portsPage.mergePortRules([
    forwarding({ description: "Tracker", protocol: "UDP", external_port: 5027, internal_port: 5027 }),
    forwarding({ description: "Tracker", protocol: "UDP", external_port: 5027, internal_port: 5027, client: "2001:db8::1", family: "ipv6" }),
    forwarding({ description: "Server", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015 }),
    forwarding({ description: "Server", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015, family: "ipv6", enabled: false }),
    forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false }),
    forwarding({ description: "Other", external_port: 80, internal_port: 80, device_id: "000000000002", device_name: "Pi" }),
  ]);
  assert.deepEqual(rows.map((r) => [r.description, r.families.map((f) => f.family).join("+"), r.state]), [
    ["Tracker", "ipv4+ipv6", "open"],
    ["Server", "ipv4+ipv6", "part"],
    ["VPN", "ipv4", "closed"],
    ["Other", "ipv4", "open"],
  ]);
  // two rules of one family that say the same stay two rows
  assert.equal(portsPage.mergePortRules([forwarding({}), forwarding({})]).length, 2);
});

test("the port forwardings are counted, grouped by device with the open ones first, and filtered", () => {
  const entries = [
    forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false }),
    forwarding({ description: "Web", source: "manual" }),
    forwarding({ description: "Game", external_port: 3074, internal_port: 3074, device_id: "000000000002", device_name: "Console", client: "192.0.2.60", source: "upnp", lease: 600 }),
    forwarding({ description: "Game", external_port: 3074, internal_port: 3074, device_id: "000000000002", device_name: "Console", client: "2001:db8::2", family: "ipv6", source: "upnp", lease: 600 }),
  ];
  const all = portsPage.portsModel(entries);
  assert.deepEqual([all.open, all.closed, all.devices], [2, 1, 2]);
  assert.deepEqual(all.counts, { all: 3, open: 2, closed: 1, ipv6: 1, upnp: 1 });
  assert.deepEqual(all.groups.map((g) => [g.name, g.rows.map((r) => r.description)]), [["NAS", ["Web", "VPN"]], ["Console", ["Game"]]]);
  // the address of a group is the IPv4 one, not that of IPv6
  assert.equal(all.groups[1].address, "192.0.2.60");
  assert.deepEqual(portsPage.portsModel(entries, "closed").groups.map((g) => g.name), ["NAS"]);
  assert.deepEqual(portsPage.portsModel(entries, "upnp").groups.map((g) => g.name), ["Console"]);
  assert.deepEqual(portsPage.portsModel(entries, "ipv6").groups.map((g) => g.name), ["Console"]);
});

test("the port forwardings card shows tiles and filters, and what the box did not tell", () => {
  const t = texts.panelTexts("de");
  const entries = [forwarding({ description: "Games", external_port: 27015, external_port_end: 27030, internal_port: 27000, internal_port_end: 27015 }), forwarding({ description: "VPN", external_port: 1194, internal_port: 1194, enabled: false })];
  const html = portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "all" });
  assert.match(html, /class="pftile open"><small>offen aus dem Internet<\/small><b>1<\/b>/);
  assert.match(html, /<span class="mono">27015–27030<\/span><span class="arrow" aria-hidden="true">→<\/span><span class="mono">27000–27015<\/span>/);
  assert.match(html, /<span class="mono">1194<\/span><small>von außen und am Gerät/);
  assert.match(html, /data-act="ports-filter" data-f="open" data-k="pf-open" aria-pressed="false">Offen<em>1<\/em>/);
  assert.match(html, /data-f="all"[^>]*aria-pressed="true"/);
  assert.match(portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "ipv6" }), /Keine Freigabe passt zum Filter/);
  assert.doesNotMatch(html, /nicht genannt/);
  const gap = portsPage.renderPorts({ entries, manual_known: false }, { t, filter: "all" });
  assert.match(gap, /class="pfnote warn">Die Box hat die von Hand gesetzten Freigaben nicht genannt, nur die per UPnP/);
  assert.match(portsPage.renderPorts({ entries: [], manual_known: false }, { t }), /Kein Gerät hat per UPnP einen Port geöffnet\. Die Box hat die von Hand gesetzten nicht genannt/);
  assert.match(portsPage.renderPorts({ entries: [], manual_known: true }, { t }), /Es sind keine Ports zum Internet offen/);
  // an unknown filter counts as "all"
  assert.match(portsPage.renderPorts({ entries, manual_known: true }, { t, filter: "nope" }), /data-f="all"[^>]*aria-pressed="true"/);
});

const table = await import(`${base}panel-table.js`);

test("a page of the list keeps inside the list and 0 rows per page shows all", () => {
  const list = Array.from({ length: 120 }, (_, i) => i);
  assert.deepEqual(
    (({ items, ...rest }) => ({ n: items.length, ...rest }))(shared.pageSlice(list, 0, 50)),
    { n: 50, page: 0, pages: 3, from: 1, to: 50, total: 120 }
  );
  assert.equal(shared.pageSlice(list, 9, 50).page, 2);
  assert.equal(shared.pageSlice(list, 2, 50).items.length, 20);
  assert.equal(shared.pageSlice(list, 3, 0).items.length, 120);
  assert.deepEqual(shared.pageSlice([], 0, 50), { items: [], page: 0, pages: 1, from: 0, to: 0, total: 0 });
});

test("sorting can be turned round, online devices stay first", () => {
  const list = [
    { name: "b", online: true }, { name: "a", online: true }, { name: "c", online: false },
  ];
  assert.deepEqual(shared.sortClients(list, "name").map((c) => c.name), ["a", "b", "c"]);
  assert.deepEqual(shared.sortClients(list, "name", true).map((c) => c.name), ["b", "a", "c"]);
});

test("a sparkline leaves gaps for missing values and needs two values", () => {
  assert.equal(shared.sparkLine([1], 96, 26), null);
  assert.equal(shared.sparkLine([null, null, 3], 96, 26), null);
  const { line } = shared.sparkLine([1, null, 3, 4], 90, 20);
  assert.equal(line.split("M").length - 1, 2);
  assert.match(line, /^M0\.0 /);
});

test("the sparkline shows the signal of a Wi-Fi device, the rate of a cable and else the hours online", () => {
  const history = { w: { signal: [-60, -61], rate: [1, 2], online: [1, 1] }, x: { signal: [null, null], rate: [null, null], online: [0, 1] } };
  assert.equal(shared.historySeries({ mac: "w", online: true, link_type: "wlan" }, history).kind, "signal");
  assert.equal(shared.historySeries({ mac: "w", online: true, link_type: "lan" }, history).kind, "rate");
  assert.equal(shared.historySeries({ mac: "w", online: false, link_type: "wlan" }, history).kind, "online");
  assert.equal(shared.historySeries({ mac: "x", online: true, link_type: "lan" }, history).kind, "online");
  assert.equal(shared.historySeries({ mac: "none", online: true }, history), null);
});

test("the table sorts by the header, pages and escapes names", () => {
  const html = table.renderTable({ ...state, sort: "rate", sortDesc: true, page: 0, pageSize: 50, history: null }, t, NOW, data.clients);
  assert.match(html, /aria-sort="descending"/);
  assert.match(html, /data-sort="name"/);
  assert.match(html, /tv &lt;b&gt;/);
  assert.match(html, /1–2 von 2|1–2 von 2/);
  assert.doesNotMatch(html, /tv <b>/);
});

test("a data volume is written in decimal units and the traffic of the last days is summed", () => {
  assert.equal(shared.formatBytes(812, "en"), "812 B");
  assert.equal(shared.formatBytes(3_400_000, "en"), "3.40 MB");
  assert.equal(shared.formatBytes(1_270_000_000, "en"), "1.27 GB");
  assert.equal(shared.formatBytes(null, "en"), "–");
  const days = { "2026-11-02": [100, 10], "2026-11-01": [50, 5], "2026-10-01": [7, 7] };
  const now = new Date(2026, 10, 2);
  assert.deepEqual(shared.trafficSum(days, 1, now), [100, 10]);
  assert.deepEqual(shared.trafficSum(days, 7, now), [150, 15]);
  assert.deepEqual(shared.trafficSum(days, 30, now), [150, 15]);
  assert.deepEqual(shared.trafficSum(days, 35, now), [157, 22]);
});

test("devices can be sorted by their data volume, the largest first", () => {
  const now = new Date(2026, 10, 2);
  const traffic = {
    a: { "2026-11-02": [10, 5] },
    b: { "2026-11-01": [500, 50], "2026-09-01": [9999, 9999] },
    c: {},
  };
  const volumes = shared.sumVolumes(traffic, 7, now);
  assert.deepEqual(volumes, { a: 15, b: 550 });
  const clients = ["a", "b", "c"].map((mac) => ({ mac, name: mac, online: true }));
  assert.deepEqual(shared.sortClients(clients, "traffic", false, volumes).map((c) => c.mac), ["b", "a", "c"]);
});

test("the days of the line are summed over all devices and the tooltip names time and values", () => {
  const now = new Date(2026, 10, 2);
  const rows = shared.dailyTotals({ a: { "2026-11-02": [10, 1], "2026-11-01": [5, 5] }, b: { "2026-11-02": [20, 2] } }, 3, now);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((r) => [r.down, r.up]), [[0, 0], [5, 5], [30, 3]]);
  assert.match(shared.plotText([1_800_000_000, 1500, 200], { fmt: "rate", range: "day" }, "en"), /↓ 1\.5 Mbit\/s · ↑ 200 kbit\/s$/);
  assert.match(shared.plotText([1_800_000_000, -67], { unit: "dBm" }, "en"), /-67 dBm$/);
});

test("the traffic summary tells how old the history is and compares only with enough of it", () => {
  const now = new Date(2026, 10, 5);
  const days = { "2026-11-01": [10, 10], "2026-11-02": [20, 20], "2026-11-03": [30, 30], "2026-11-04": [10, 10], "2026-11-05": [10, 10] };
  const week = shared.trafficSummary({ a: days }, 7, now);
  assert.equal(week.available, 5);
  assert.equal(week.down + week.up, 160);
  assert.equal(week.average, 32);
  assert.equal(week.peak.down, 30);
  assert.equal(week.change, null);
  const today = shared.trafficSummary({ a: days }, 1, now);
  assert.equal(today.change.base, 35);
  assert.ok(Math.abs(today.change.ratio - (20 / 35 - 1)) < 1e-9);
  const month = shared.trafficMonth({ a: days }, now);
  assert.deepEqual([month.down, month.up], [80, 80]);
  assert.equal(shared.trafficSummary({}, 7, now).available, 0);
});

test("the clean-up search narrows the list and the picker only offers what it shows", () => {
  const found = { ...cleanupState, cleanupQuery: "acme" };
  assert.deepEqual(cleanup.visibleStale(found).map((d) => d.mac), ["a"]);
  assert.match(cleanup.renderStale({ ...cleanupState, cleanupQuery: "zzz" }, t), /Kein Gerät passt zur Suche/);
});

test("the filter page explains each mode and counts the picked devices", () => {
  assert.match(filter.renderFilterControls(page, t), /Nur die Geräte, die du unten ankreuzt/);
  assert.match(filter.renderPickerHead(page, t), /1 ausgewählt/);
  assert.equal(filter.renderPickerHead({ ...page, draft: { ...page.draft, filter_mode: "all" } }, t), "");
  assert.deepEqual(filter.pickable({ ...page, search: "lost" }).map((d) => d.mac), ["y"]);
});

const addresses = await import(`${base}panel-addresses.js`);

const lan = {
  network: { mask: "255.255.255.0", gateway: "192.168.79.1", dhcp: true, pool_from: "192.168.79.100", pool_to: "192.168.79.200", reserved: ["192.168.79.250"] },
  nodes: [{ mac: "M0", name: "FRITZ!Box 7590", role: "master" }],
  clients: [
    { id: "d1", mac: "M1", ip: "192.168.79.10", name: "NAS", online: true },
    { id: "d2", mac: "M2", ip: "192.168.79.150", name: "Wallbox", online: true },
    { id: "d3", mac: "M3", ip: "192.168.79.120", name: "Phone", online: true },
    { id: "d4", mac: "M4", ip: "192.168.79.37", name: "Printer", online: false },
    { id: "d5", mac: "M5", ip: "192.168.79.1", name: "box", online: true },
  ],
  fixed: { M1: { fixed: true }, M2: { fixed: true }, M3: { fixed: false }, M4: { fixed: true }, M5: null },
  own: { notes: {}, names: {}, marks: [], muted: [], blocks: [], entries: [{ id: 1, name: "Neu", from: 45, to: 45, kind: "plan", note: "" }] },
};

test("masks and addresses are read as numbers", () => {
  assert.equal(addresses.ipToInt("192.168.79.1"), 0xc0a84f01);
  assert.equal(addresses.ipToInt("192.168.79.256"), null);
  assert.equal(addresses.intToIp(0xc0a84f01), "192.168.79.1");
  assert.equal(addresses.prefixOf("255.255.255.0"), 24);
  assert.equal(addresses.prefixOf("255.255.254.0"), 23);
  assert.equal(addresses.prefixOf("255.0.255.0"), null);
});

test("a repeater of the mesh holds its address although it is not a client", () => {
  const m = addresses.addressModel({ ...lan, nodes: [...lan.nodes, { mac: "R1", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77" }] });
  assert.equal(m.cells[77].state, "dyn");
  assert.equal(m.cells[77].device.name, "Repeater 6000");
  assert.equal(m.used, 6);
});

test("the repeaters are asked about by the MAC of their host entry, the box is not", () => {
  const nodes = [{ mac: "BOX", role: "master", ip: "192.168.79.1" }, { mac: "R1", ip_mac: "R1H", role: "repeater", ip: "192.168.79.77" }, { mac: "R2", role: "repeater", ip: null }];
  assert.deepEqual(addresses.fixedTodo([{ mac: "M1", ip: "192.168.79.10" }, { mac: "M2", ip: null }], nodes, { M3: null }), ["M1", "R1H"]);
  assert.deepEqual(addresses.fixedTodo([{ mac: "M1", ip: "192.168.79.10" }], nodes, { M1: null, R1H: null }), []);
});

test("a route can lead through a repeater, offline ones are marked", async () => {
  const { gatewayCandidates } = await import(`${base}panel-routes.js`);
  const list = gatewayCandidates([{ mac: "M1", ip: "192.168.79.10", name: "PC", online: true }], [{ mac: "B", role: "master", ip: "192.168.79.1", name: "box" }, { mac: "R1", role: "repeater", ip: "192.168.79.77", name: "Rep", online: false }, { mac: "R2", role: "repeater", ip: null, name: "No" }]);
  assert.deepEqual(list.map((c) => [c.ip, c.online]), [["192.168.79.10", true], ["192.168.79.77", false]]);
});

test("devices the filters leave out hold their address, each device once", () => {
  const others = [{ mac: "H1", ip: "192.168.79.201", name: "Hidden", online: true }, { mac: "M1", ip: "192.168.79.10", name: "Twin" }];
  const clients = addresses.addressClients(lan.clients, others);
  assert.equal(clients.filter((c) => c.mac === "M1").length, 1);
  assert.equal(addresses.addressModel({ ...lan, clients }).cells[201].device.name, "Hidden");
  assert.equal(addresses.addressClients(lan.clients, undefined), lan.clients);
});

test("a repeater that is off counts as offline", () => {
  const nodes = [...lan.nodes, { mac: "R1", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77", online: false }];
  assert.equal(addresses.addressModel({ ...lan, nodes }).cells[77].state, "off");
});

test("a repeater is looked up under the MAC of its host entry for the fixed address", () => {
  const nodes = [...lan.nodes, { mac: "R1", ip_mac: "R1H", role: "repeater", name: "Repeater 6000", ip: "192.168.79.77" }];
  const m = addresses.addressModel({ ...lan, nodes, fixed: { ...lan.fixed, R1H: { fixed: true } } });
  assert.equal(m.cells[77].state, "fix");
});

test("the model sorts the addresses of the /24 by what they are", () => {
  const m = addresses.addressModel(lan);
  const state = (n) => m.cells[n].state;
  assert.equal(m.baseText, "192.168.79.");
  assert.deepEqual([state(0), state(255), state(1), state(10), state(120), state(150), state(37), state(45), state(250), state(60)], ["na", "na", "box", "fix", "dyn", "fix", "offfix", "plan", "res", "free"]);
  assert.equal(m.cells[1].device.name, "FRITZ!Box 7590");
  assert.equal(m.usable, 254);
  assert.equal(m.used, 5);
  assert.equal(m.fixed, 4);
  assert.equal(m.poolSize, 101);
  assert.equal(m.poolUsed, 2);
  assert.equal(m.free, 254 - 5 - 1);
  assert.deepEqual(m.zones.map((z) => [z.id, z.from, z.to]), [["low", 1, 99], ["pool", 100, 200], ["high", 201, 254]]);
  // the first free address of the range: free, in the range, and nothing free below it
  assert.equal(m.cells[m.firstFree].state, "free");
  assert.ok(m.firstFree >= 100 && m.firstFree <= 200);
  assert.ok(m.cells.slice(100, m.firstFree).every((c) => c.state !== "free"));
  assert.match(addresses.poolSub(m, t.addr, 3), new RegExp(`erste freie: 192\\.168\\.79\\.${m.firstFree}$`));
  assert.doesNotMatch(addresses.poolSub({ ...m, firstFree: null }, t.addr, 3), /erste freie/);
});

test("a network smaller than a /24 leaves the rest unusable, a missing gateway still finds the network", () => {
  const small = addresses.addressModel({ ...lan, network: { ...lan.network, mask: "255.255.255.192", pool_from: null, pool_to: null } });
  assert.equal(small.usable, 62);
  assert.equal(small.cells[64].state, "na");
  assert.equal(small.hasPool, false);
  assert.deepEqual(small.zones.map((z) => z.id), ["whole"]);
  assert.equal(addresses.addressModel({ ...lan, network: null }), null);
  assert.ok(addresses.addressModel({ ...lan, network: { ...lan.network, gateway: null } }));
});

// a /21 as in a box at .0.1 that hands out addresses in the last /24
const wide = {
  ...lan,
  network: { mask: "255.255.248.0", gateway: "192.168.0.1", dhcp: true, pool_from: "192.168.7.10", pool_to: "192.168.7.250", reserved: ["192.168.3.9"] },
  clients: [
    { id: "w1", mac: "M1", ip: "192.168.0.20", name: "NAS", online: true },
    { id: "w2", mac: "M2", ip: "192.168.3.255", name: "Edge", online: true },
    { id: "w3", mac: "M3", ip: "192.168.7.10", name: "Phone", online: true },
    { id: "w4", mac: "M4", ip: "192.168.7.50", name: "Wallbox", online: true },
    { id: "w5", mac: "M5", ip: "192.168.9.5", name: "Elsewhere", online: true },
  ],
  fixed: { M1: { fixed: true }, M2: { fixed: false }, M3: { fixed: false }, M4: { fixed: true } },
  own: { notes: {}, names: {}, marks: [], muted: [], blocks: [{ id: 1, name: "Home", from: 10, to: 19, color: "--b1" }], entries: [{ id: 2, name: "Held", from: 11, to: 12, kind: "hold", note: "", net: "192.168.7.0" }] },
};

test("a network larger than a /24 is shown a block at a time, the DHCP range counts for all of it", () => {
  const home = addresses.addressModel(wide);
  assert.equal(home.baseText, "192.168.0.");
  assert.equal(home.netText, "192.168.0.0");
  assert.deepEqual(home.blocks.map((b) => [b.net, b.devices, b.box, b.pool]).filter((b) => b[1] || b[2] || b[3]), [["192.168.0.0", 2, true, false], ["192.168.3.0", 1, false, false], ["192.168.7.0", 2, false, true]]);
  assert.equal(home.blocks.length, 8);
  assert.equal(home.hasPool, false);
  assert.equal(addresses.poolText(home), "192.168.7.10 – .250");
  assert.deepEqual([home.poolSize, home.poolUsed], [241, 2]);
  // .10 is taken by a device, .11 and .12 by an entry of that block
  assert.match(addresses.poolSub(home, t.addr, 1), /erste freie: 192\.168\.7\.13$/);
  assert.deepEqual(home.zones.map((z) => z.id), ["outside"]);
  // what was noted before there were blocks stays with the block of the box
  assert.equal(home.cells[11].state, "free");

  const pool = addresses.addressModel({ ...wide, block: "192.168.7.0" });
  assert.equal(pool.baseText, "192.168.7.");
  assert.deepEqual([pool.hasPool, pool.poolFrom, pool.poolTo], [true, 10, 250]);
  assert.equal(addresses.poolText(pool), ".10 – .250");
  assert.deepEqual([pool.cells[10].state, pool.cells[11].state, pool.cells[50].state, pool.cells[255].state], ["dyn", "hold", "fix", "na"]);
  assert.deepEqual(addresses.ownOfBlock(wide.own, pool.base, pool.home).blocks, []);
  assert.ok(addresses.addressHints(pool, { fixedKnown: true }).some((h) => h.id === "pool-fix:50@192.168.7.0"));

  // .255 inside the network is an address like any other; a block outside the network is not shown
  assert.equal(addresses.addressModel({ ...wide, block: "192.168.3.0" }).cells[255].device.name, "Edge");
  assert.equal(addresses.addressModel({ ...wide, block: "192.168.9.0" }).baseText, "192.168.0.");
  // a very large network lists only the blocks with something in them
  const huge = addresses.addressModel({ ...wide, network: { ...wide.network, mask: "255.0.0.0" } });
  assert.deepEqual(huge.blocks.map((b) => b.net), ["192.168.0.0", "192.168.3.0", "192.168.7.0", "192.168.9.0"]);
});

test("a search and the hints reach the other blocks of a larger network", () => {
  const twin = { ...wide, clients: [...wide.clients, { id: "w6", mac: "M6", ip: "192.168.3.255", name: "Twin", online: true }] };
  const m = addresses.addressModel(twin);
  const hint = addresses.addressHints(m, { fixedKnown: true }).find((h) => h.key === "dupElsewhere");
  assert.deepEqual([hint.id, hint.level, hint.n, hint.jump], ["dup:255@192.168.3.0", "bad", null, { net: "192.168.3.0", n: 255 }]);
  // the block of the box keeps the id it had; in a /24 there is nothing elsewhere
  const away = addresses.addressModel({ ...twin, block: "192.168.7.0", clients: [...twin.clients, { id: "w7", mac: "M7", ip: "192.168.0.20", name: "Twin2", online: true }] });
  assert.ok(addresses.addressHints(away, { fixedKnown: true }).some((h) => h.id === "dup:20"));
  assert.equal(addresses.addressModel(lan).elsewhereDuplicates.length, 0);

  const own = { ...wide.own, notes: { "192.168.3.255": "Keller" }, names: { M2: "Hobbyraum" } };
  assert.deepEqual(addresses.elsewhere(m, own, "").length, 0);
  assert.deepEqual(addresses.elsewhere(m, own, "wallbox").map((r) => [r.ip, r.net, r.n]), [["192.168.7.50", "192.168.7.0", 50]]);
  assert.deepEqual(addresses.elsewhere(m, own, "held").map((r) => r.ip), ["192.168.7.11"]);
  assert.deepEqual(addresses.elsewhere(m, own, "hobby").map((r) => r.ip), ["192.168.3.255"]);
  assert.deepEqual(addresses.elsewhere(m, own, "keller").map((r) => r.ip), ["192.168.3.255"]);
  // what is in the block shown is found by the page itself
  assert.deepEqual(addresses.elsewhere(m, own, "nas"), []);
  assert.deepEqual(addresses.elsewhere(addresses.addressModel(lan), lan.own, "wall"), []);

  const addr = { status: "ready", network: wide.network, own, fixed: wide.fixed, filter: "all", query: "wallbox", view: "map", sel: null, blockMessage: "", progress: null };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: wide.clients, nodes: lan.nodes });
  assert.match(html, /Auch in anderen Blöcken gefunden \(1\)/);
  assert.match(html, /<button class="elsebtn" data-ablock="192\.168\.7\.0" data-an="50"/);
  const hints = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, query: "" }, clients: twin.clients, nodes: lan.nodes });
  assert.match(hints, /data-ablock="192\.168\.3\.0" data-an="255"[^>]*>[\s\S]*wird doppelt benutzt<\/b>, im Block 192\.168\.3\.0/);
});

test("in a larger network the DHCP range is typed as whole addresses and checked against all devices", () => {
  const m = addresses.addressModel(wide);
  assert.deepEqual(addresses.poolDraftOf(m), { first: "192.168.7.10", last: "192.168.7.250" });
  assert.equal(addresses.poolChange(m, "10", "250").error, "rangeWide");
  assert.equal(addresses.poolChange(m, "192.168.9.1", "192.168.9.9").error, "outside");
  assert.equal(addresses.poolChange(m, "192.168.0.1", "192.168.0.9").error, "gateway");
  assert.equal(addresses.poolChange(m, "192.168.7.10", "192.168.7.250").same, true);
  const change = addresses.poolChange(m, "192.168.6.0", "192.168.7.20");
  assert.deepEqual([change.first, change.last, change.size], ["192.168.6.0", "192.168.7.20", 277]);
  assert.deepEqual(change.outside.map((d) => d.ip), ["192.168.3.255"]);
});

test("the page of a larger network offers the blocks and keeps entries to the one shown", () => {
  const addr = { status: "ready", network: wide.network, own: wide.own, fixed: wide.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, block: "192.168.7.0" };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: wide.clients, nodes: lan.nodes, canWrite: true });
  assert.match(html, /<option value="192\.168\.7\.0" selected>192\.168\.7\.0 · 2 Geräte, DHCP<\/option>/);
  assert.match(html, /<option value="192\.168\.0\.0">192\.168\.0\.0 · 2 Geräte, Box<\/option>/);
  assert.match(html, /192\.168\.0\.0\/21/);
  assert.match(html, /class="poolform wide"/);
  assert.doesNotMatch(html, /Gruppe Home/);
  assert.doesNotMatch(addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, network: lan.network }, clients: lan.clients, nodes: lan.nodes }), /id="a-net"/);
  const m = addresses.addressModel({ ...wide, block: "192.168.7.0" });
  const own = addresses.ownOfBlock(wide.own, m.base, m.home);
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: "192.168.5.20" }, t.addr).text, /nicht im Block 192\.168\.7\.0/);
  assert.equal(addresses.entryPreview(m, own, { kind: "hold", range: "192.168.7.20-.30" }, t.addr).ok, true);
  assert.equal(addresses.groupPreview(own, m.baseText, { name: "", range: ".10-.19" }, t.addr).ok, true);
  const json = JSON.parse(exporter.toJson(m, wide.own, exporter.addressRows(m, own, t, {}), { now: new Date("2026-11-02T10:00:00Z") }));
  assert.deepEqual([json.network.address, json.shown], ["192.168.0.0/21", "192.168.7.0/24"]);
  assert.deepEqual(json.network.dhcp_range, { from: "192.168.7.10", to: "192.168.7.250" });
  assert.match(exporter.fileName(m, "csv", new Date("2026-11-02T10:00:00Z")), /^adressraum-192-168-7-0-24-/);
});

test("the title to focus is the one of the page that is open, not of one that was open before", () => {
  const title = (name, hidden) => ({ name, closest: (sel) => (sel === "[hidden]" && hidden ? {} : null) });
  const root = { querySelectorAll: () => [title("overview", true), title("wlan", true), title("device", false)] };
  assert.equal(panel.pageTitle(root).name, "device");
  assert.equal(panel.pageTitle({ querySelectorAll: () => [title("overview", true)] }), null);
  assert.equal(panel.pageTitle({ querySelectorAll: () => [] }), null);
});

test("the hints name what stands out, the worst first", () => {
  const m = addresses.addressModel({ ...lan, clients: [...lan.clients, { id: "d6", mac: "M6", ip: "192.168.79.120", name: "Twin", online: true }] });
  const ids = addresses.addressHints(m, { fixedKnown: true }).map((h) => h.id);
  assert.equal(ids[0], "dup:120");
  assert.ok(ids.includes("res:250"));
  assert.ok(ids.includes("pool-fix:150"));
  assert.ok(ids.includes("offline-fix"));
  assert.ok(ids.includes("pool-usage"));
  assert.ok(!ids.includes("fixed-unknown"));
  assert.ok(addresses.addressHints(m, { fixedKnown: false }).some((h) => h.id === "fixed-unknown"));
});

test("manual entries show as their own states, a reserved one under a device is a conflict", () => {
  const own = {
    ...lan.own,
    entries: [
      { id: 1, name: "Besucher", from: 200, to: 202, kind: "hold", note: "" },
      { id: 2, name: "Switch", from: 55, to: 55, kind: "ext", note: "Keller" },
      { id: 3, name: "Drucker", from: 150, to: 150, kind: "hold", note: "" },
    ],
  };
  const m = addresses.addressModel({ ...lan, own });
  assert.equal(m.cells[201].state, "hold");
  assert.equal(m.cells[55].state, "ext");
  assert.equal(m.cells[55].entry.note, "Keller");
  // the device wins on the map, the entry stays on the cell and is a hint
  assert.equal(m.cells[150].device.name, "Wallbox");
  assert.equal(m.cells[150].entry.name, "Drucker");
  const hint = addresses.addressHints(m, { fixedKnown: true }).find((h) => h.id === "entry:150");
  assert.equal(hint.key, "entryConflict");
  assert.equal(m.free, m.usable - m.used - m.reservedFree);
  assert.ok(m.reservedFree >= 4);
});

test("older marks become planned entries and entries may not overlap", () => {
  const own = addresses.normalizeOwn({ notes: {}, names: {}, marks: ["192.168.79.45", "192.168.79.46"], muted: [], blocks: [], entries: [{ id: 5, name: "x", from: 46, to: 46, kind: "hold", note: "" }] });
  assert.deepEqual(own.marks, []);
  assert.equal(own.entries.length, 2);
  assert.equal(own.entries.find((e) => e.from === 45).kind, "plan");
  assert.equal(addresses.checkEntry(own, { from: 100, to: 110, kind: "hold" }), null);
  assert.equal(addresses.checkEntry(own, { from: 46, to: 50, kind: "hold" }).key, "errOverlap");
  assert.equal(addresses.checkEntry(own, { from: 46, to: 46, kind: "hold", id: 5 }), null);
  assert.equal(addresses.checkEntry(own, { from: 1, to: 2, kind: "nope" }).key, "errRange");
  const a = texts.panelTexts("de").addr;
  const m = addresses.addressModel({ ...lan, own });
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: ".200-.210" }, a).text, /11 Adressen, .*Alle frei/);
  assert.match(addresses.entryPreview(m, own, { kind: "hold", range: ".148-.152" }, a).text, /davon sind von Geräten belegt/);
});

test("an address group is typed as one address or a range, with or without the network", () => {
  assert.deepEqual(addresses.parseRange(".42"), { from: 42, to: 42 });
  assert.deepEqual(addresses.parseRange("42"), { from: 42, to: 42 });
  assert.deepEqual(addresses.parseRange(".60-.69"), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange(" 60 – 69 "), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange("192.168.178.60-192.168.178.69"), { from: 60, to: 69 });
  assert.deepEqual(addresses.parseRange("192.168.178.7"), { from: 7, to: 7 });
  assert.equal(addresses.parseRange("abc"), null);
  assert.equal(addresses.parseRange(""), null);
  const a = texts.panelTexts("de").addr;
  const own = { blocks: [{ id: 1, name: "Cams", from: 60, to: 69, color: "--b2" }] };
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: "" }, a).text, "");
  assert.match(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".70-.79" }, a).text, /10 Adressen, 192\.168\.178\.70 bis \.79/);
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".42" }, a).ok, true);
  assert.match(addresses.groupPreview(own, "192.168.178.", { name: "", range: ".65" }, a).text, /Cams/);
  assert.equal(addresses.groupPreview(own, "192.168.178.", { name: "", range: "x" }, a).ok, false);
});

test("a block must be a range of the network and may not overlap another", () => {
  const own = { blocks: [{ id: 1, name: "Cams", from: 60, to: 69, color: "--b2" }] };
  assert.equal(addresses.checkBlock(own, { name: "Servers", from: 1, to: 19 }), null);
  assert.equal(addresses.checkBlock(own, { name: "", from: 1, to: 19 }).key, "errRange");
  assert.equal(addresses.checkBlock(own, { name: "x", from: 20, to: 10 }).key, "errRange");
  assert.equal(addresses.checkBlock(own, { name: "x", from: 0, to: 10 }).key, "errRange");
  assert.deepEqual(addresses.checkBlock(own, { name: "x", from: 65, to: 70 }), { key: "errOverlap", values: { name: "Cams", from: 60, to: 69 } });
  assert.equal(addresses.blockOf(own, 65).name, "Cams");
  assert.equal(addresses.blockOf(own, 70), null);
});

test("the address page draws the map, escapes names and says what it is still reading", () => {
  const addr = { status: "ready", network: lan.network, own: { ...lan.own, notes: { "192.168.79.10": "<b>x</b>" } }, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: 150, blockMessage: "", progress: { done: 2, total: 5 } };
  const html = addresses.renderAddresses({ t, language: "de", now: NOW, addr, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.equal((html.match(/data-aip="/g) ?? []).length, 256);
  assert.match(html, /Lese, welche Adressen fest sind … 2 von 5/);
  // used, fixed and free are one tile with a bar of the kinds; the old single tiles are gone
  assert.equal((html.match(/class="tile wide"/g) ?? []).length, 1);
  assert.match(html, /Belegung/);
  assert.match(html, /\d+ online · \d+ offline · \d+ fest · \d+ frei/);
  assert.doesNotMatch(html, /Feste Adressen<\/span>/);
  assert.match(html, /Wallbox/);
  assert.match(html, /feste Adresse mitten im DHCP-Bereich/);
  assert.doesNotMatch(html, /<b>x<\/b>/);
  const list = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, view: "list", query: "wall", sel: null }, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.match(list, /<tr class="arow pool rowwarn" data-aip="150"/);
  assert.doesNotMatch(list, /<tr class="arow[^"]*" data-aip="10"/);
  // one status column, sortable columns, the DHCP range as a second chip, no detail beside the list
  assert.match(list, /aria-sort="ascending"><button class="sortb" data-asort="ip"/);
  assert.match(list, /<span class="achipcol"><span class="badge fix">fest<\/span><span class="pchip"[^>]*>DHCP<\/span><\/span>/);
  assert.doesNotMatch(list, /adetail|id="a-detail"|Zuletzt gesehen/);
  assert.doesNotMatch(list, /<th scope="col">Gruppe/);
  // a device chosen opens the popup over the page, with the steps and the way out
  const open = addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, view: "list", query: "wall", sel: 150 }, clients: lan.clients, nodes: lan.nodes, backIcon: "" });
  assert.match(open, /<div class="backdrop open" id="a-detail"><div class="dialog adlg" role="dialog" aria-modal="true" aria-label="192\.168\.79\.150">/);
  assert.match(open, /data-adnav="-1"[\s\S]*data-adnav="1"[\s\S]*data-adclose="1"/);
  assert.match(open, /<tr class="arow pool rowwarn" data-aip="150" data-k="a150" aria-current="true"/);
  assert.match(addresses.renderAddresses({ t, language: "de", now: NOW, addr: { ...addr, network: null }, clients: [], nodes: [], backIcon: "" }), /meldet ihr Netz nicht/);
});

test("a new DHCP range says which devices it touches and what is wrong with it", () => {
  const m = addresses.addressModel(lan);
  assert.equal(addresses.poolChange(m, "", ""), null);
  assert.equal(addresses.poolChange(m, "200", "100").error, "range");
  assert.equal(addresses.poolChange(m, "abc", "100").error, "range");
  assert.equal(addresses.poolChange(m, "0", "100").error, "range");
  assert.equal(addresses.poolChange(m, "1", "100").error, "gateway");
  assert.equal(addresses.poolChange(m, "100", "200").same, true);
  const change = addresses.poolChange(m, "130", "180");
  assert.equal(change.size, 51);
  assert.deepEqual(change.outside.map((d) => d.name), ["Phone"]);
  assert.deepEqual(change.fixedInside.map((d) => d.name), ["Wallbox"]);
  assert.equal(change.tooSmall, false);
  const tiny = addresses.addressModel({ ...lan, clients: [...lan.clients, { id: "d7", mac: "M7", ip: "192.168.79.130", name: "A", online: true }, { id: "d8", mac: "M8", ip: "192.168.79.131", name: "B", online: true }], fixed: { ...lan.fixed, M7: { fixed: false }, M8: { fixed: false } } });
  assert.equal(addresses.poolChange(tiny, "130", "130").tooSmall, true);
});

test("the pool card is only offered to someone who may write, and warns before it is applied", () => {
  const addr = { status: "ready", network: lan.network, own: lan.own, fixed: lan.fixed, filter: "all", query: "", view: "map", sel: null, blockMessage: "", progress: null, poolDraft: { first: "130", last: "180" } };
  const ctx = { t, language: "de", now: NOW, addr, clients: lan.clients, nodes: lan.nodes, backIcon: "" };
  assert.doesNotMatch(addresses.renderAddresses(ctx), /a-poolform/);
  const html = addresses.renderAddresses({ ...ctx, canWrite: true });
  assert.match(html, /a-poolform/);
  assert.match(html, /1 dynamische Geräte<\/b> haben eine Adresse außerhalb des neuen Bereichs \(Phone\)/);
  assert.match(html, /Neuer Bereich \.130 – \.180: 51 Adressen/);
  assert.match(addresses.renderAddresses({ ...ctx, canWrite: true, addr: { ...addr, poolDraft: { first: "9", last: "5" } } }), /die erste nicht größer als die zweite/);
});

test("the pages are tabs, the internet tab carries the state of the line, the gear of Manage the clean-up count", () => {
  const html = panel.renderNav({ tab: "internet", data: { internet: { connected: false } } }, t);
  const labels = [...html.matchAll(/<button[^>]*>([^<]+)/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["Übersicht", "Netzwerk", "Internet", "Box", "GPON / Glasfaser", "Telefon"]);
  assert.match(html, /data-tab="internet" aria-selected="true" aria-label="Internet, Getrennt"/);
  assert.match(html, /<i class="dot " aria-hidden="true"><\/i>/);
  assert.doesNotMatch(html, /data-tab="devices"/);
  const gear = panel.renderManage({ tab: "internet" }, t, 3);
  assert.match(gear, /<button class="iconbtn managebtn" data-tab="devices" data-k="manage" title="Verwalten" aria-label="Verwalten, 3 lange offline">/);
  assert.match(gear, /<em aria-hidden="true">3<\/em><\/button>$/);
  assert.doesNotMatch(panel.renderManage({ tab: "net" }, t, 0), /<em|aria-current/);
  assert.match(panel.renderManage({ tab: "net" }, t, 0), /aria-label="Verwalten"/);
  assert.match(panel.renderNav({ tab: "net", data: { internet: { connected: true } } }, t), /<i class="dot on"/);
  assert.doesNotMatch(panel.renderNav({ tab: "net", data: null }, t), /<i class="dot|<em>/);
});

test("the line under the title names the box and its model, the model only once when both are the same", () => {
  assert.equal(panel.boxSubline({ name: "FRITZ!Box 7590", model: "FRITZ!Box 7590" }), "FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "Keller", model: "FRITZ!Box 7590" }), "Keller · FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "", model: "FRITZ!Box 7590" }), "FRITZ!Box 7590");
  assert.equal(panel.boxSubline({ name: "Keller" }), "Keller");
  assert.equal(panel.boxSubline(null), "");
});

const exporter = await import(`${base}panel-export.js`);

test("the rows of the export are the addresses in use, free ones only when asked for", () => {
  const own = { ...lan.own, names: { M3: "Handy Anna" }, notes: { "192.168.79.150": "Garage; Wand" } };
  const m = addresses.addressModel({ ...lan, own });
  const rows = exporter.addressRows(m, own, t, { free: false });
  assert.deepEqual(rows.map((r) => r.ip), ["192.168.79.1", "192.168.79.10", "192.168.79.37", "192.168.79.45", "192.168.79.120", "192.168.79.150", "192.168.79.250"]);
  assert.deepEqual(rows.map((r) => r.kind), ["box", "fixed", "fixed", "planned", "dynamic", "fixed", "reserved"]);
  assert.equal(rows.find((r) => r.ip.endsWith(".120")).name, "Handy Anna");
  assert.equal(rows.find((r) => r.ip.endsWith(".120")).boxName, "Phone");
  assert.equal(exporter.addressRows(m, own, t, { free: true }).length, 254);
});

test("the CSV has a byte order mark, semicolons and quotes where a cell needs them", () => {
  const own = { ...lan.own, notes: { "192.168.79.150": 'Garage; "Wand"' } };
  const m = addresses.addressModel({ ...lan, own });
  const csv = exporter.toCsv(exporter.addressRows(m, own, t, {}), t, { mac: true });
  assert.ok(csv.startsWith("﻿Adresse;Gerät;Art;Status;Hersteller;MAC;Anbindung;Zuletzt online;Gruppe;Bereich;Notiz\r\n"));
  assert.match(csv, /192\.168\.79\.150;Wallbox;Fest;online;;M2;;;;DHCP-Bereich;"Garage; ""Wand"""\r\n/);
  assert.ok(csv.endsWith("\r\n"));
  // texts from devices and users never become a formula in a spreadsheet
  const evil = [{ ip: "=1+1", name: " @SUM(A1)", kindText: "-2", vendor: "+cmd|' /C calc'!A0", mac: "\t=x", note: "fine = text" }];
  const cells = exporter.toCsv(evil, t, { mac: true }).split("\r\n")[1].split(";");
  assert.deepEqual(
    [cells[0], cells[1], cells[2], cells[4], cells[5], cells[10]],
    ["'=1+1", "' @SUM(A1)", "'-2", "'+cmd|' /C calc'!A0", "'\t=x", "fine = text"]
  );
  assert.doesNotMatch(exporter.toCsv(exporter.addressRows(m, own, t, {}), t, { mac: false }), /;MAC;|;M2;/);
});

test("the JSON keeps the network, the numbers and what the user noted", () => {
  const m = addresses.addressModel(lan);
  const json = JSON.parse(exporter.toJson(m, lan.own, exporter.addressRows(m, lan.own, t, {}), { mac: false, now: new Date("2026-11-02T10:00:00Z") }));
  assert.equal(json.network.address, "192.168.79.0/24");
  assert.deepEqual(json.network.dhcp_range, { from: "192.168.79.100", to: "192.168.79.200" });
  assert.equal(json.summary.used, 5);
  assert.equal(json.addresses[1].address, "192.168.79.10");
  assert.equal("mac" in json.addresses[1], false);
  assert.deepEqual(json.own.entries, [{ id: 1, name: "Neu", from: 45, to: 45, kind: "plan", note: "" }]);
  assert.equal(json.generated, "2026-11-02T10:00:00.000Z");
});

test("the file name carries the network and the day", () => {
  const m = addresses.addressModel(lan);
  assert.equal(exporter.fileName(m, "csv", new Date(2026, 10, 2)), "adressraum-192-168-79-0-24-2026-11-02.csv");
});

test("the print sheet is an A4 document with the numbers, the map, the list and no raw markup", () => {
  const own = { ...lan.own, notes: { "192.168.79.150": "<script>x</script>" }, blocks: [{ id: 1, name: "Kameras", from: 60, to: 69, color: "--b2" }] };
  const m = addresses.addressModel({ ...lan, own });
  const html = exporter.printSheet({ m, own, t, language: "de", opts: { map: true, mac: true, poolNames: true }, now: new Date(2026, 10, 2, 14, 35) });
  assert.match(html, /@page \{ size: A4 portrait/);
  assert.match(html, /<h1>Adressen<\/h1>/);
  assert.match(html, /content: "FRITZ!Box · Adressen"/);
  assert.match(html, /Stand 2\. November 2026/);
  assert.equal((html.match(/class="cell /g) ?? []).length >= 256, true);
  assert.match(html, /Kameras/);
  assert.match(html, /Alle Adressen/);
  assert.equal((html.match(/<td class="mono">192\.168\.79\.\d+<\/td>/g) ?? []).length, 256);
  assert.doesNotMatch(html, />online<|>offline<|Zuletzt online/);
  assert.doesNotMatch(html, /<script>x/);
  const lean = exporter.printSheet({ m, own, t, language: "de", opts: { map: false, mac: false }, now: new Date() });
  assert.doesNotMatch(lean, /Karte der Adressen/);
  assert.doesNotMatch(lean, /<th>MAC<\/th>/);
});

const capture = await import(`${base}panel-capture.js`);

test("the capture card offers the interfaces, locks the form while recording and lists the files", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500.pcap", bytes: 2500000, time: "2026-11-04T10:15:00Z", interface: "1lan" }],
    interfaces: [
      { id: "2-1", label: "1. Internetverbindung", group: "internet", slug: "21" },
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan" },
      { id: "1-vap1", label: "vap1", group: "wlan", slug: "1vap1" },
    ],
    url: "/api/fritz_box_settings/capture/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, form: capture.captureDefaults(status.limits) };
  const idle = capture.renderCapture(status, ctx);
  assert.match(idle, /<optgroup label="WLAN">.*WLAN 5 GHz \(angenommen\) \(1-vap1\)/s);
  assert.match(idle, /<option value="2-1">1\. Internetverbindung \(2-1\)/);
  assert.equal(capture.defaultInterface(status.interfaces), "1-lan");
  const name = (id, label, band) => capture.interfaceLabel({ id, label, band }, t);
  assert.equal(name("1-eth2", "eth2"), "LAN-Anschluss 3 (1-eth2)");
  assert.equal(name("1-guest5", "guest5"), "Gastnetz 5 GHz (1-guest5)");
  assert.equal(name("1-guest4", "guest4"), "Gastnetz 2,4 GHz (1-guest4)");
  assert.equal(name("1-guest", "guest"), "Gastnetz (1-guest)");
  assert.equal(name("1-vap0", "vap0"), "WLAN 2,4 GHz (angenommen) (1-vap0)");
  assert.equal(name("1-vap1", "vap1", "5ghz"), "WLAN 5 GHz (1-vap1)");
  assert.equal(name("1-vap7", "vap7"), "WLAN-Zugangspunkt 8 (1-vap7)");
  assert.equal(name("1-wg0", "wg0"), "WireGuard-Verbindung 0 (1-wg0)");
  assert.equal(name("3-0", "Routing-Schnittstelle"), "Routing, gesamter Verkehr (3-0)");
  assert.match(idle, /data-act="cap-dl" data-name="1lan_20261104-101500.pcap"/);
  assert.match(idle, /Vorhandene Mitschnitte \(1\)/);
  assert.match(capture.renderCapture({ ...status, files: [] }, ctx), /Vorhandene Mitschnitte \(0\)[\s\S]*Noch keine Aufzeichnungen/);
  assert.doesNotMatch(idle.split("<section")[1], /disabled/); // the card of the ring buffer is another matter

  const busy = capture.renderCapture({ ...status, job: { state: "running", seconds: 60, elapsed: 12, bytes: 1000000 } }, ctx);
  assert.match(busy, /data-act="cap-stop"/);
  assert.match(busy, /<select id="cap-if" disabled[ >]/);
  assert.doesNotMatch(busy, /Ringpuffer läuft/);
  assert.match(idle, /Ein Mitschnitt nimmt genau eine Schnittstelle auf\./);
  assert.doesNotMatch(idle, /Ringpuffer läuft/);

  // a running ring buffer locks the form and says why
  const ringOn = capture.renderCapture({ ...status, ring: { active: true, interface: "1-lan", minutes: 5, max_mb: 100, seconds: 10, bytes: 1 } }, ctx);
  assert.match(ringOn, /<select id="cap-if" disabled[ >]/);
  assert.match(ringOn, /Der Ringpuffer läuft, und die Box nimmt immer nur eines auf\./);
  const withRepeater = { ...status, repeaters: [{ source: "r1", name: "Repeater 6000", interfaces: status.interfaces, job: null, ring: { active: true, minutes: 5, seconds: 10, bytes: 1 } }] };
  assert.match(capture.renderCapture(withRepeater, { ...ctx, form: { ...ctx.form, source: "r1" } }), /Auf Repeater 6000 läuft der Ringpuffer/);

  assert.match(capture.renderCapture("failed", ctx), /nichts gesagt/);
});

test("the capture card narrows to a device and shows the summary of a file", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500-aabbccddee01.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1lan", device: "aabbccddee01" }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const clients = [{ mac: "aa:bb:cc:dd:ee:01", id: "aabbccddee01", name: "Fernseher" }];
  const summary = {
    name: status.files[0].name,
    data: { packets: 4, bytes: 4000, seconds: 3, protocols: { udp: 4 }, flows: [{ a: "192.168.1.10", b: "8.8.8.8", a_name: "Fernseher", b_name: null, protocol: "udp", port: 53, bytes: 900, packets: 2 }], dns: [{ name: "example.org", count: 2 }] },
  };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, summary, form: { ...capture.captureDefaults(status.limits), mac: "aa:bb:cc:dd:ee:01" } });
  assert.match(html, /id="cap-dev" [^>]*value="Fernseher"/);
  assert.match(html, /<span class="chip">Fernseher<\/span>/);
  assert.match(html, /<b>Fernseher<\/b><code>192\.168\.1\.10<\/code>[\s\S]*<b>8\.8\.8\.8<\/b><code>ohne Namen<\/code>/);
  assert.match(html, /example\.org/);
  assert.match(html, /Auf der Internetseite/);
});

test("a kept capture tells packets, duration, why it ended and where it came from; a failed one stays listed", () => {
  const status = {
    job: null,
    files: [
      { name: "30_20261128-101500-ring.pcap", bytes: 5000, time: "2026-11-28T10:15:00Z", interface: "30", interface_id: "3-0", device: "aabbccddee02", device_name: "Drucker", ring: true, trigger: "binary_sensor.nas", reason: null, packets: 1234, seconds: 125.4, recording: false },
      { name: "1lan_20261128-090000.pcap", bytes: 900, time: "2026-11-28T09:00:00Z", interface: "1lan", interface_id: "1-lan", device: null, ring: false, reason: "error", packets: 3, seconds: 12, recording: false },
      { name: "1lan_20261128-110000.pcap", bytes: 24, time: "2026-11-28T11:00:00Z", interface: "1lan", device: null, ring: false, recording: true },
    ],
    failures: [{ id: "abc123", time: "2026-11-28T10:30:00Z", interface: "1-lan", device: "aabbccddee01", device_name: "Fernseher", ring: false, trigger: null, error: "the device sent or received nothing in that time" }],
    interfaces: [
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan" },
      { id: "3-0", label: "Routing-Schnittstelle", group: "routing", slug: "30" },
    ],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) });
  assert.match(html, /<b>Routing, gesamter Verkehr<\/b><code>3-0<\/code>/); // the id of the box from the details
  assert.match(html, /Ringpuffer, durch binary_sensor\.nas/);
  assert.match(html, /<span class="chip">Drucker<\/span>/); // the name kept with the capture, the device is gone
  assert.match(html, /1\.234 Pakete/);
  assert.match(html, /2 Min\. 5 s/);
  assert.match(html, /<span class="chip warn">abgebrochen<\/span>/);
  assert.match(html, /<span class="chip bad">fehlgeschlagen<\/span>[\s\S]*Fernseher[\s\S]*nothing in that time/);
  assert.match(html, /data-act="cap-dismiss" data-id="abc123"/);
  assert.match(html, /Vorhandene Mitschnitte \(3\)/);
  // the one that records has no buttons yet
  assert.match(html, /<span class="chip info">läuft<\/span>/);
  assert.doesNotMatch(html, /data-name="1lan_20261128-110000\.pcap"/);
  // newest first, the failed one between the files
  const order = capture.captureItems(status).map((i) => i.item.name ?? i.item.id);
  assert.deepEqual(order, ["1lan_20261128-110000.pcap", "abc123", "30_20261128-101500-ring.pcap", "1lan_20261128-090000.pcap"]);
  assert.equal(capture.captureSpan(12.4, t.inet.capture), "12 s");
  assert.equal(capture.captureSpan(null, t.inet.capture), "");
  const english = texts.panelTexts("en");
  assert.match(capture.renderCapture(status, { t: english, language: "en", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) }), /1,234 packets[\s\S]*2 min 5 s/);
});

test("the capture page reads again quickly while recording and now and then otherwise", () => {
  assert.equal(capture.captureRefreshMs({ job: { state: "running" } }), 1000);
  assert.equal(capture.captureRefreshMs({ job: { state: "done" }, ring: { active: true } }), 3000);
  assert.equal(capture.captureRefreshMs({ job: null, ring: { active: false } }), 15000);
  assert.equal(capture.captureRefreshMs("failed"), 15000);
});

const check = await import(`${base}panel-check.js`);

test("the connection card shows the steps as tiles and names what to look at", () => {
  const empty = { enabled: false, interval: 300, steps: ["box", "internet", "dns", "web", "ipv6"], samples: [] };
  const ctx = { t, language: "de", now: 0 };
  assert.match(check.renderConnection(null, empty, ctx), /Verbindung prüfen/);
  assert.match(check.renderConnection("running", empty, ctx), /data-act="check-run" data-k="check-run" disabled/);
  const result = {
    verdict: "dns",
    steps: [
      { key: "box", ok: true, ms: 3.2, error: null },
      { key: "internet", ok: true, ms: 12, error: null },
      { key: "dns", ok: false, ms: null, error: "timeout" },
      { key: "web", ok: false, ms: null, error: "timeout" },
      { key: "ipv6", ok: false, ms: null, error: "timeout" },
    ],
  };
  const html = check.renderConnection(result, empty, ctx);
  assert.match(html, /3.2 ms/);
  assert.match(html, /fehlgeschlagen \(timeout\)/);
  assert.match(html, /Namensserver/);
  assert.match(html, /<b>nicht verfügbar<\/b>/);
  assert.match(html, /class="checktile off" title="[^"]*kein Fehler/);
  assert.equal((html.match(/<details class="explain"/g) ?? []).length, 1); // the two notes are one
  assert.match(check.renderConnection("failed", empty, ctx), /nicht gelaufen/);
});

const logPage = await import(`${base}panel-log.js`);

test("the event log shows the messages newest first and marks the chosen group", () => {
  const log = { events: [{ id: "1", group: "wlan", date: "04.11.26", time: "09:00:00", msg: "Gerät angemeldet" }] };
  const html = logPage.renderLog(log, { t, group: "wlan" });
  assert.match(html, /Gerät angemeldet/);
  assert.match(html, /04\.11\.26 09:00:00 · WLAN/);
  // a radio group: the chosen one carries aria-checked, not aria-pressed
  assert.match(html, /<button role="radio" aria-checked="true" data-log-group="wlan">WLAN/);
  assert.doesNotMatch(html, /role="radio"[^>]*aria-pressed/);
  assert.match(logPage.renderLog({ events: [] }, { t, group: "" }), /Keine Meldungen/);
  assert.match(logPage.renderLog("failed", { t, group: "" }), /nicht geliefert/);
  assert.match(logPage.renderLog(null, { t, group: "" }), new RegExp(t.loading));
});


test("the gear of Manage is the current page on all of its pages, and each page has the switch between them", () => {
  for (const tab of ["cleanup", "filter", "migrate"]) {
    assert.match(panel.renderManage({ tab }, t, 0), /data-tab="devices" data-k="manage" aria-current="page"/);
    const nav = panel.renderNav({ tab, data: null }, t);
    assert.doesNotMatch(nav, /data-tab="(devices|cleanup|filter)"|aria-selected="true"/);
    // no tab of the bar is open: the first one is in the tab order, so the bar can still be reached
    assert.match(nav, /^<button role="tab" tabindex="0" data-tab="overview"/);
    assert.equal([...nav.matchAll(/tabindex="0"/g)].length, 1);
  }
  assert.doesNotMatch(panel.renderManage({ tab: "net" }, t, 0), /aria-current/);

  // tabs carry aria-selected only, never aria-pressed
  const switchBar = panel.renderSubTabs("cleanup", t);
  assert.match(switchBar, /data-tab="filter" aria-selected="false" data-k="sub-filter">Einbinden/);
  assert.match(switchBar, /data-tab="cleanup" aria-selected="true" data-k="sub-cleanup">Aufräumen/);
  assert.doesNotMatch(switchBar, /aria-pressed/);
  assert.deepEqual(panel.TAB_GROUPS.devices, ["filter", "cleanup", "migrate", "look"]);
});

const radioPage = await import(`${base}panel-radio.js`);

test("the radio check lists the radios with their load and counts the weak devices and links", () => {
  const radioData = {
    nodes: [
      { mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 100, utilization: 88, noise_dbm: -95 }, "2_4ghz": { channel: 6, utilization: 20, noise_dbm: -90 } }, uplink: null },
      { mac: "bb", name: "Flur", role: "slave", radios: { "5ghz": { channel: 100, utilization: 10, noise_dbm: -96 } }, uplink: { type: "wlan", band: "5ghz", signal_dbm: -80 } },
    ],
    clients: [
      { mac: "01", online: true, ap_mac: "aa", link_type: "wlan", band: "5ghz", rate_download: 100, rate_upload: 100, max_rate_download: 1000, max_rate_upload: 1000 },
      { mac: "02", online: true, ap_mac: "aa", link_type: "lan" },
      { mac: "03", online: false, ap_mac: "aa", link_type: "wlan", band: "5ghz" },
    ],
  };
  const check = radioPage.radioCheck(radioData);
  const box = check.nodes[0];
  assert.deepEqual(box.radios.map((r) => [r.band, r.level, r.devices]), [["5ghz", "bad", 1], ["2_4ghz", "ok", 0]]);
  assert.equal(box.wired, 1);
  assert.equal(check.nodes[1].uplinkWeak, true);
  assert.ok(check.issues >= 2);
  assert.equal(radioPage.utilizationLevel(70), "warn");
  assert.equal(radioPage.utilizationLevel(null), "ok");

  const html = radioPage.renderRadio(radioData, { t, language: "de" });
  assert.match(html, /Funk-Check/);
  assert.match(html, /Flur<\/b>\s*<span class="chip warn">per WLAN angebunden, 5 GHz, -80 dBm<\/span><\/div>/); // no empty note after it
  assert.match(html, /Kanal 100 · Rauschen -95 dBm · 1 Geräte/);
  assert.match(html, /88 %/);
  assert.match(html, /Funkmodul ist zu 88 % ausgelastet/); // each finding is said, not only counted
  assert.match(html, /Flur: Der Repeater hängt per schwachem WLAN \(-80 dBm\)/);
  assert.equal(radioPage.renderRadio({ nodes: [], clients: [] }, { t, language: "de" }), "");
  assert.match(radioPage.renderRadio({ nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95 } } }], clients: [] }, { t, language: "de" }), /fällt nichts auf/);
});

test("the event log marks what stands out, counts the last 24 hours and narrows to one kind", () => {
  const NOW_LOG = new Date(2026, 10, 4, 14, 0, 0).getTime();
  const events = [
    { id: "1", group: "wlan", date: "04.11.26", time: "13:29:39", msg: "Temporärer Kanalwechsel (Zero Wait DFS) wegen Radar" },
    { id: "2", group: "wlan", date: "03.11.26", time: "19:24:11", msg: "Radar wurde auf Kanal 100 erkannt" },
    { id: "3", group: "wlan", date: "01.11.26", time: "08:00:00", msg: "Radar wurde auf Kanal 52 erkannt" },
    { id: "4", group: "net", date: "04.11.26", time: "03:12:13", msg: "IPv6-Präfix wurde erfolgreich aktualisiert." },
    { id: "5", group: "sys", date: "04.11.26", time: "13:43:13", msg: "Anmeldung des Benutzers anna an der Benutzeroberfläche." },
    { id: "6", group: "sys", date: "04.11.26", time: "13:50:00", msg: "Die Anmeldung des Benutzers bob ist fehlgeschlagen." },
  ];
  assert.equal(logPage.classify(events[3].msg), "prefix");
  assert.equal(logPage.classify(events[4].msg), null);
  assert.equal(logPage.classify(events[5].msg), "login");
  assert.ok(logPage.eventTime(events[0]) > logPage.eventTime(events[1]));
  assert.ok(Number.isNaN(logPage.eventTime({ date: "x", time: "y" })));

  const marks = Object.fromEntries(logPage.logHighlights(events, NOW_LOG).map((m) => [m.id, [m.total, m.recent]]));
  assert.deepEqual(marks.radar, [3, 2]);
  assert.deepEqual(marks.login, [1, 1]);
  assert.equal(marks.dsl, undefined);

  const all = logPage.renderLog({ events }, { t, group: "", now: NOW_LOG });
  assert.match(all, /2 Radar-Ereignisse \(24 h\)/);
  assert.match(all, /data-log-kind="radar" aria-pressed="false"/);
  const narrowed = logPage.renderLog({ events }, { t, group: "", kind: "radar", now: NOW_LOG });
  assert.match(narrowed, /data-log-kind="radar" aria-pressed="true"/);
  assert.doesNotMatch(narrowed, /Präfix wurde/);
  assert.match(narrowed, /Kanal 52/);
});

const latencyPage = await import(`${base}panel-latency.js`);

test("the course of the connection is put into 15 minute buckets by the worst result", () => {
  const steps = ["box", "internet", "dns", "web", "ipv6"];
  const now = 1_793_000_000;
  const at = (minutesAgo, ...ms) => [now - minutesAgo * 60, ...ms];
  const samples = [
    at(5, 3, 12, 20, 80, 30),
    at(4, 3, 12, 400, 80, null), // dns slow, no IPv6
    at(40, 3, null, null, null, null), // the internet was gone
  ];
  const dns = latencyPage.latencyBuckets(samples, steps, "dns", now);
  assert.equal(dns.length, 96);
  const slow = dns.filter((b) => b.state === "slow");
  assert.equal(slow.length, 1); // the two runs of a quarter of an hour make one bar: the worse one counts
  assert.equal(slow[0].ms, 400);
  assert.equal(dns.filter((b) => b.state === "fail").length, 1);
  assert.equal(dns.filter((b) => b.state === "none").length, 94);

  const ipv6 = latencyPage.latencyBuckets(samples, steps, "ipv6", now);
  assert.equal(ipv6.filter((b) => b.state === "fail").length, 0); // an absent IPv6 is not a failure

  const summary = latencyPage.latencySummary(samples.sort((a, b) => a[0] - b[0]), steps, "internet");
  assert.deepEqual(summary, { last: 12, median: 12, failed: 1, runs: 3 });
});

test("the course has a switch, previews itself when off and draws a strip per step", () => {
  const base = { enabled: false, interval: 300, steps: ["box", "internet", "dns", "web", "ipv6"], samples: [] };
  const ctx = { t, language: "de", now: 1_793_000_000 };
  assert.match(latencyPage.latencySwitch(base, t), /aria-checked="false"[^>]*data-act="latency-switch" data-on="1"/);
  assert.match(latencyPage.latencySwitch(base, t), /Aufzeichnung aus/);
  const off = latencyPage.latencyBody(base, ctx);
  assert.match(off, /So sähe der Verlauf aus/);
  assert.match(off, /alle 5 Minuten 1\.1\.1\.1/);
  assert.equal((off.match(/<svg class="latstrip"/g) ?? []).length, 3);
  assert.match(latencyPage.latencyBody({ ...base, enabled: true }, ctx), /Aufzeichnung läuft/);
  const on = { ...base, enabled: true, samples: [[1_792_999_700, 3, 12, 20, 80, null]] };
  assert.match(latencyPage.latencySwitch(on, t), /aria-checked="true"[^>]*data-on="0"/);
  assert.match(latencyPage.latencySwitch(on, t), /Aufzeichnung an · alle 5 Min\./);
  const body = latencyPage.latencyBody(on, ctx);
  assert.equal((body.match(/<svg class="latstrip"/g) ?? []).length, 5);
  assert.match(body, /zuletzt 12 ms/);
  assert.match(body, /15 Minuten je Balken/);
  assert.match(latencyPage.latencyBody(on, { ...ctx, range: "days3" }), /3 Tage, 45 Minuten je Balken/);
  assert.match(latencyPage.latencyBody("failed", ctx), /nicht gelesen/);
  assert.match(latencyPage.latencyHint(on, t), /alle 5 Minuten/);
  const section = latencyPage.latencySection(on, { ...ctx, range: "days3" });
  assert.match(section, /data-act="latency-range" data-range="days3" aria-pressed="true"/);
  assert.doesNotMatch(latencyPage.latencySection(base, ctx), /latency-range/);
});

test("three days are 96 bars of 45 minutes", () => {
  const steps = ["box", "internet", "dns", "web", "ipv6"];
  const now = 1_793_000_000;
  const samples = [[now - 2 * 86400, 3, null, 20, 80, 30], [now - 60, 3, 12, 20, 80, 30]];
  const day = latencyPage.latencyBuckets(samples, steps, "internet", now);
  assert.equal(day.filter((b) => b.state !== "none").length, 1);
  const days = latencyPage.latencyBuckets(samples, steps, "internet", now, latencyPage.RANGES.days3.bucket);
  assert.equal(days.length, 96);
  assert.equal(days.filter((b) => b.state === "fail").length, 1);
  assert.equal(days.filter((b) => b.state === "ok").length, 1);
  // the bars cover three days, not more: each is 45 minutes, and the run of two days ago stands a third in
  assert.deepEqual(latencyPage.RANGES.days3, { bucket: 45 * 60, seconds: 3 * 86400 });
  assert.equal(days[1].from - days[0].from, 45 * 60);
  const at = days.findIndex((b) => b.state === "fail");
  assert.ok(at >= 30 && at <= 33, `bar ${at}`);
});

test("the capture list names the Wi-Fi access points after their band and offers to find it", () => {
  const status = {
    job: null,
    files: [{ name: "1vap1_20261104-101500.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1vap1", device: null }],
    interfaces: [
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null },
      { id: "1-vap0", label: "vap0", group: "wlan", slug: "1vap0", band: "2_4ghz" },
      { id: "1-vap1", label: "vap1", group: "wlan", slug: "1vap1", band: "5ghz" },
    ],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<option value="1-vap0">WLAN 2,4 GHz \(1-vap0\)/);
  assert.match(html, /<option value="1-lan">Gesamtes Heimnetz \(1-lan\)/); // no band known: the name of the box
  assert.match(html, /<b>WLAN 5 GHz<\/b><code>1-vap1<\/code>/); // also in the list of the files
  assert.match(html, /data-act="cap-detect">WLAN-Bänder erkennen/);

  assert.match(capture.renderCapture(status, { ...ctx, detecting: true }), /data-act="cap-detect" disabled>Erkenne/);
  const noPoints = { ...status, interfaces: status.interfaces.filter((i) => i.id === "1-lan") };
  assert.doesNotMatch(capture.renderCapture(noPoints, ctx), /cap-detect/); // nothing to detect on a box without them
});

test("the ring buffer card starts it, shows what it holds and blocks the other recording", () => {
  const status = {
    job: null,
    files: [{ name: "1lan_20261104-101500-ring.pcap", bytes: 5000, time: "2026-11-04T10:15:00Z", interface: "1lan", device: null, ring: true }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_min_minutes: 1, ring_max_minutes: 30, ring_minutes: 5, ring_max_mb: 500, ring_mb: 100 },
    ring: { active: false },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "", device: null },
    ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 30 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), ringForm: capture.ringDefaults(status) };
  const idle = capture.renderCapture(status, ctx);
  assert.match(idle, /data-act="cap-ring-start">Ringpuffer starten/);
  assert.match(idle, /binary_sensor\.nas/);
  assert.match(idle, /<span class="chip">Ringpuffer<\/span>/); // the saved file says where it came from
  const on = { ...status, ring: { active: true, interface: "1-lan", minutes: 5, max_mb: 100, seconds: 150, bytes: 4096, error: null } };
  const running = capture.renderCapture(on, ctx);
  assert.match(running, /data-act="cap-ring-save">Jetzt sichern/);
  assert.match(running, /data-act="cap-ring-stop"/);
  assert.match(running, /data-act="cap-start" disabled/); // the box records one thing at a time
  assert.match(capture.renderCapture({ ...status, job: { state: "running", interface: "1-lan", seconds: 60, elapsed: 3, bytes: 1, max_bytes: 5 } }, ctx), /data-act="cap-ring-start" disabled/);
});

const vpnPage = await import(`${base}panel-vpn.js`);
const routesPage = await import(`${base}panel-routes.js`);

const vpnData = {
  vpn: [
    { key: "a", uid: "a", name: "Haus <b>", kind: "site", enabled: true, connected: true, since: 1000, remote_net: "192.0.2.0/24", remote_endpoint: "198.51.100.9:13729" },
    { key: "b", uid: "b", name: "Handy", kind: "device", enabled: true, connected: false, since: null, remote_net: "192.0.2.201/32", remote_endpoint: null },
    { key: "c", uid: "c", name: "Tablet", kind: "device", enabled: false, connected: false, since: null, remote_net: null, remote_endpoint: null },
  ],
  clients: [
    { name: "Handy", ip: "192.0.2.201", online: true, vpn: true },
    { name: "TV", ip: "192.0.2.5", online: true, vpn: false },
  ],
};

test("the VPN page is a page of the internet tab, offered only where the box tells its connections", () => {
  assert.doesNotMatch(panel.renderNav({ tab: "net", data: vpnData }, t), /data-tab="vpn"/);
  assert.match(panel.renderNav({ tab: "vpn", data: vpnData }, t), /data-tab="internet" aria-selected="true"/);
  assert.match(panel.renderSubTabs("internet", t, { data: vpnData }), /data-tab="vpn"[^>]*>VPN/);
  assert.doesNotMatch(panel.renderSubTabs("internet", t, { data: { vpn: null } }), /data-tab="vpn"/);
  assert.deepEqual(shared.routeFromHash("#/vpn"), { tab: "vpn", device: null });
});

test("a connection is up, on but not connected, or off", () => {
  const m = vpnPage.vpnModel(vpnData);
  assert.deepEqual(m.connections.map((c) => c.state), ["up", "idle", "off"]);
  assert.equal(m.up, 1);
  assert.equal(m.enabled, 2);
  assert.equal(m.remote.length, 1);
});

test("the VPN page lists devices and sites with their state and escapes names", () => {
  const html = vpnPage.renderVpn(vpnData, { t, now: 8200 });
  assert.match(html, /1 von 3/);
  assert.match(html, /Haus &lt;b&gt;/);
  assert.doesNotMatch(html, /Haus <b>/);
  assert.match(html, /verbunden seit 2 Std\./);
  assert.match(html, /von 198\.51\.100\.9:13729/);
  assert.match(html, /Ein, nicht verbunden/);
  assert.match(html, /Geräte im Heimnetz per VPN/);
});

test("the VPN page draws one bar per connection with sessions, switched-off times and the share connected", () => {
  const stats = { sessions: [[2000, 3000], [5000, null]], enabled_periods: [[1000, 4000], [4500, null]], tracked_since: 1000 };
  const segs = vpnPage.vpnSegments(stats, 0, 6000);
  assert.deepEqual(segs, [[0, 1000, "none"], [1000, 2000, "idle"], [2000, 3000, "up"], [3000, 4000, "idle"], [4000, 4500, "off"], [4500, 5000, "idle"], [5000, 6000, "up"]]);
  // 2000 of the 5000 recorded seconds stood
  assert.equal(vpnPage.vpnShare(segs), 40);
  assert.equal(vpnPage.vpnShare([[0, 10, "none"]]), null);
  // without notes of the switch the whole recorded time counts as on
  assert.deepEqual(vpnPage.vpnSegments({ sessions: [[10, 20]], tracked_since: 0 }, 0, 30), [[0, 10, "idle"], [10, 20, "up"], [20, 30, "idle"]]);
  const data = { ...vpnData, vpn: vpnData.vpn.map((c, i) => ({ ...c, stats: { ...stats, tracked_since: 8000 - 3600 * (i + 1) } })) };
  const vpnHistory = Object.fromEntries(data.vpn.map((c) => [c.key, stats]));
  // until the sessions are read the chart says so
  assert.match(vpnPage.renderVpn(data, { t, now: 8200, vpnRange: "day" }), /Lädt|Wird geladen|Loading|Lade/i);
  const html = vpnPage.renderVpn(data, { t, now: 8200, vpnRange: "day", vpnHistory });
  assert.equal((html.match(/class="vbar"/g) ?? []).length, 3);
  assert.match(html, /data-vrange="week" aria-pressed="false"/);
  assert.match(html, /data-vrange="day" aria-pressed="true"/);
  assert.match(html, /% verbunden/);
  assert.match(html, /Haus &lt;b&gt;/);
  assert.doesNotMatch(vpnPage.renderVpn(vpnData, { t, now: 8200 }), /class="vbar"/);
});

test("the VPN page says so where the box tells nothing or has no connection", () => {
  assert.match(vpnPage.renderVpn({ vpn: null }, { t, now: 0 }), /nennt ihre VPN-Verbindungen nicht/);
  assert.match(vpnPage.renderVpn({ vpn: [] }, { t, now: 0 }), /Keine WireGuard-Verbindung/);
});

test("the VPN page offers the switch only with the right to write and for connections the box lets us change", () => {
  const data = { ...vpnData, vpn: vpnData.vpn.map((c, i) => ({ ...c, editable: i !== 2 })) };
  const rw = vpnPage.renderVpn(data, { t, now: 0, canWrite: true });
  assert.match(rw, /role="switch" aria-checked="true" aria-label="[^"]*eingeschaltet" title="Ausschalten" data-act="vpn-switch" data-key="a" data-on="0"/);
  assert.match(rw, /data-act="vpn-switch" data-key="b"/);
  assert.doesNotMatch(rw, /data-act="vpn-switch" data-key="c"/);
  assert.equal((rw.match(/data-act="vpn-switch"/g) ?? []).length, 2);
  assert.doesNotMatch(vpnPage.renderVpn(data, { t, now: 0, canWrite: false }), /vpn-switch/);
  const off = vpnPage.renderVpn({ ...data, vpn: [{ ...data.vpn[0], enabled: false, connected: false, editable: true }] }, { t, now: 0, canWrite: true });
  assert.match(off, /aria-checked="false"[^>]*title="Einschalten"[^>]*data-on="1"/);
  assert.match(vpnPage.renderVpn(data, { t, now: 0, canWrite: true, busy: new Set(["a"]) }), /data-key="a" data-on="0" disabled/);
});

const routeRows = {
  entries: [
    { network: "10.8.0.0/24", gateway: "192.0.2.5", interface: "LanHostConfigManagement1", metric: 0, enabled: true, device_id: "aabbccddee01", device_name: "Pi <b>", gateway_online: true },
    { network: "192.168.2.0/24", gateway: "192.0.2.20", interface: "LanHostConfigManagement1", metric: 10, enabled: true, device_id: "aabbccddee02", device_name: "Keller", gateway_online: false },
    { network: "172.16.0.0/16", gateway: "192.0.2.99", interface: null, metric: 20, enabled: false, device_id: null, device_name: null, gateway_online: null },
  ],
};

test("the routes page is a page of the network tab, reached by #/routes", () => {
  assert.deepEqual(shared.routeFromHash("#/routes"), { tab: "routes", device: null });
  assert.match(panel.renderNav({ tab: "routes", data: {} }, t), /data-tab="net" aria-selected="true"/);
  const tabs = panel.renderSubTabs("routes", t, { data: {} });
  assert.match(tabs, /data-tab="routes" aria-selected="true"[^>]*>Routen/);
  assert.match(tabs, /data-tab="addresses" aria-selected="false"/);
});

test("the routes page counts the routes and warns where the gateway is offline", () => {
  const m = routesPage.routesModel(routeRows.entries);
  assert.deepEqual(m.routes.map((r) => r.state), ["on", "down", "off"]);
  assert.equal(m.on, 2);
  assert.equal(m.down.length, 1);
  const html = routesPage.renderRoutes(routeRows, { t, subTabs: "<i>tabs</i>" });
  assert.match(html, /^<div class="phead"><div class="pheadrow"><i>tabs<\/i>/);
  assert.match(html, /Keller ist offline\. Der Verkehr an 192\.168\.2\.0\/24 geht ins Leere/);
  assert.match(html, /href="#\/device\/aabbccddee01">Pi &lt;b&gt;<\/a>/);
  assert.match(html, /172\.16\.0\.0\/16[\s\S]*192\.0\.2\.99[\s\S]*Metrik 20/);
  assert.equal((html.match(/chip bad/g) ?? []).length, 1);
  assert.doesNotMatch(html, /Pi <b>/);
  // without the right to write there is nothing to switch or delete, only to select
  assert.doesNotMatch(html, /route-switch|route-delete/);
  assert.equal((html.match(/data-act="route-pick"/g) ?? []).length, 3);
});

test("the routes page switches a route by its network, only with the right to write", () => {
  const rw = routesPage.renderRoutes(routeRows, { t, canWrite: true });
  assert.match(rw, /role="switch" aria-checked="true" aria-label="Route zu 10\.8\.0\.0\/24 eingeschaltet" title="Ausschalten" data-act="route-switch" data-network="10\.8\.0\.0\/24" data-on="0"/);
  assert.match(rw, /aria-checked="false"[^>]*data-network="172\.16\.0\.0\/16" data-on="1"/);
  // a switch and a delete button in each row, none in the detail
  assert.equal((rw.match(/data-act="route-switch"/g) ?? []).length, 3);
  assert.equal((rw.match(/data-act="route-delete"/g) ?? []).length, 3);
  assert.match(routesPage.renderRoutes(routeRows, { t, canWrite: true, busy: new Set(["10.8.0.0/24"]) }), /data-network="10\.8\.0\.0\/24" data-on="0" disabled>/);
});

const HOME = { network: "192.168.178.0/24", box: "192.168.178.1" };

test("the form of a new route keeps the rules of the server", () => {
  const cases = [
    ["10.9.0.0/24", "192.168.178.5", "10", "ok"],
    ["10.9.0.7", "192.168.178.5", "0", "ok"],
    ["abc", "192.168.178.5", "10", "invalid_network"],
    ["10.9.0.1/24", "192.168.178.5", "10", "invalid_network"],
    ["127.0.0.0/8", "192.168.178.5", "10", "invalid_network"],
    ["224.0.0.0/4", "192.168.178.5", "10", "invalid_network"],
    ["0.0.0.0/0", "192.168.178.5", "10", "all_traffic"],
    ["192.168.178.0/25", "192.168.178.5", "10", "overlaps_home"],
    ["192.168.0.0/16", "192.168.178.5", "10", "overlaps_home"],
    ["10.9.0.0/24", "nope", "10", "invalid_gateway"],
    ["10.9.0.0/24", "10.1.1.1", "10", "gateway_outside"],
    ["10.9.0.0/24", "192.168.178.1", "10", "gateway_is_box"],
    ["172.16.0.0/16", "192.168.178.5", "10", "duplicate"],
    ["10.9.0.0/24", "192.168.178.5", "-1", "invalid_metric"],
    ["10.9.0.0/24", "192.168.178.5", "70000", "invalid_metric"],
    ["10.9.0.0/24", "192.168.178.5", "", "invalid_metric"],
  ];
  for (const [network, gateway, metric, code] of cases) {
    assert.equal(routesPage.checkRoute({ network, gateway, metric }, routeRows.entries, HOME)?.code, code, `${network} via ${gateway} metric ${metric}`);
  }
  // nothing to say while the form is empty, and nothing to check without the home network
  assert.equal(routesPage.checkRoute({ network: "", gateway: "", metric: "10" }, [], HOME), null);
  assert.equal(routesPage.checkRoute({ network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" }, [], null).code, "home_unknown");
  const offline = routesPage.checkRoute({ network: "10.9.0.0/24", gateway: "192.168.178.20", metric: "10" }, [], HOME, [{ ip: "192.168.178.20", name: "Keller", online: false }]);
  assert.deepEqual([offline.tone, offline.code, offline.name], ["warn", "offline", "Keller"]);
});

test("the routes page offers adding and deleting only with the right to write and a known home network", () => {
  const withHome = { ...routeRows, home: HOME };
  const rw = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [] });
  assert.match(rw, /data-act="route-new"/);
  assert.match(rw, /data-act="route-delete" data-network="10\.8\.0\.0\/24"/);
  const ro = routesPage.renderRoutes(withHome, { t, canWrite: false, clients: [] });
  assert.doesNotMatch(ro, /route-new|route-delete/);
  // without the home network nothing can be checked: no form, and the page says why
  const blind = routesPage.renderRoutes(routeRows, { t, canWrite: true, clients: [] });
  assert.doesNotMatch(blind, /route-new/);
  assert.match(blind, /nennt ihr Heimnetz nicht/);
});

test("the form shows the check while the user types and blocks the button for a refused route", () => {
  const withHome = { ...routeRows, home: HOME };
  const ctx = { t, canWrite: true, clients: [{ ip: "192.168.178.5", name: "Pi <b>", online: true }] };
  const refused = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "0.0.0.0/0", gateway: "192.168.178.5", metric: "10" } });
  assert.match(refused, /class="routemsg bad"[^>]*>Eine Route für alles/);
  assert.match(refused, /data-act="route-add" disabled/);
  assert.doesNotMatch(refused, /data-act="route-new"/); // the form is open: no second button
  const fine = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" } });
  assert.match(fine, /class="routemsg ok"[^>]*>Verkehr an 10\.9\.0\.0\/24 geht künftig über 192\.168\.178\.5/);
  assert.match(fine, /data-act="route-add">Anlegen/);
  assert.match(fine, /<option value="192\.168\.178\.5">Pi &lt;b&gt;<\/option>/);
  const empty = routesPage.renderRoutes(withHome, { ...ctx, draft: { network: "", gateway: "", metric: "10" } });
  assert.match(empty, /data-act="route-add" disabled/);
  const busy = routesPage.renderRoutes(withHome, { ...ctx, adding: true, draft: { network: "10.9.0.0/24", gateway: "192.168.178.5", metric: "10" } });
  assert.match(busy, /data-act="route-add" disabled/);
});

test("the detail of a route shows the way of the traffic for the selected route", () => {
  const withHome = { ...routeRows, home: HOME };
  const html = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "192.168.2.0/24" });
  // the first route is selected where the selection names none; here it is the second
  assert.match(html, /<li class="routerow down" aria-current="true">/);
  assert.equal((html.match(/aria-current="true"/g) ?? []).length, 1);
  assert.match(html, /class="rnode"><b>Heimnetz<\/b><small class="mono">192\.168\.178\.0\/24/);
  assert.match(html, /class="rnode"><b>FRITZ!Box<\/b><small class="mono">192\.168\.178\.1/);
  assert.match(html, /class="rnode gw down"><b>Keller<\/b>/); // the gateway is offline
  assert.match(html, /class="rnode dst"><b class="mono">192\.168\.2\.0\/24<\/b>/);
  assert.match(html, /<button class="iconbtn del" data-act="route-delete" data-network="192\.168\.2\.0\/24" title="Löschen" aria-label="Löschen">/);
  const first = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [] });
  assert.match(first, /class="rnode gw "><b>Pi &lt;b&gt;<\/b>/);
  // a switched-off route draws a dashed gateway and grey links
  const off = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "172.16.0.0/16" });
  assert.match(off, /class="rnode gw off"><b>192\.0\.2\.99<\/b><small>kein bekanntes Gerät<\/small>/);
  assert.match(off, /class="rlink off"><span>aus<\/span>/);
});

test("a gateway that is no device of the list is shown by its address once, and without the rows that need a device", () => {
  const withHome = { ...routeRows, home: HOME };
  const html = routesPage.renderRoutes(withHome, { t, canWrite: true, clients: [], sel: "172.16.0.0/16" });
  const detail = html.slice(html.indexOf('class="card sec routedetail"'));
  // the address in the box and in the row, not twice in each
  assert.equal((detail.match(/192\.0\.2\.99/g) ?? []).length, 2);
  assert.match(detail, /Gateway<\/dt><dd><span class="mono">192\.0\.2\.99<\/span><br><span class="muted">kein bekanntes Gerät<\/span>/);
  assert.doesNotMatch(detail, /Feste Adresse/);
  // the usual interface is no news, another one is
  assert.doesNotMatch(detail, /Schnittstelle/);
  const other = { ...withHome, entries: withHome.entries.map((e) => ({ ...e, interface: "Other1" })) };
  assert.match(routesPage.renderRoutes(other, { t, canWrite: true, clients: [] }), /Schnittstelle<\/dt><dd class="mono">Other1/);
  assert.doesNotMatch(html, /Eingeschaltet|Ausgeschaltet/); // the switch says it
});

test("the detail warns where the gateway has no fixed address and says nothing where that is not known", () => {
  const withHome = { ...routeRows, home: HOME };
  const entries = withHome.entries.map((e, i) => ({ ...e, device_mac: i === 0 ? "aa:bb:cc:dd:ee:01" : null }));
  const ctx = { t, canWrite: true, clients: [], sel: "10.8.0.0/24" };
  const page = (fixed) => routesPage.renderRoutes({ ...withHome, entries }, { ...ctx, fixed });
  const warn = page({ "aa:bb:cc:dd:ee:01": { at: 1, value: { fixed: false, editable: true } } });
  assert.match(warn, /Pi &lt;b&gt; hat keine feste Adresse\. Ändert sie sich, stimmt die Route nicht mehr\. <a href="#\/addresses">Feste Adresse vergeben/);
  assert.match(warn, /Feste Adresse<\/dt><dd><span class="chip warn">nein/);
  assert.doesNotMatch(warn, /Zustand|LanHostConfigManagement1/); // nothing the list does not say already
  const fine = page({ "aa:bb:cc:dd:ee:01": { at: 1, value: { fixed: true, editable: true } } });
  assert.doesNotMatch(fine, /hat keine feste Adresse/);
  assert.match(fine, /Feste Adresse<\/dt><dd><span class="chip ok">ja/);
  // not read yet, or the box did not tell: unknown, no warning
  for (const fixed of [{}, { "aa:bb:cc:dd:ee:01": { pending: true, at: 0, value: null } }, { "aa:bb:cc:dd:ee:01": { at: 1, value: null } }]) {
    const html = page(fixed);
    assert.doesNotMatch(html, /hat keine feste Adresse/);
    assert.match(html, /Feste Adresse<\/dt><dd><span class="muted">unbekannt/);
  }
});

test("the routes page says so where the box tells nothing, has no route or is still loading", () => {
  assert.match(routesPage.renderRoutes("failed", { t }), /nicht genannt/);
  assert.match(routesPage.renderRoutes({ entries: [] }, { t }), /keine statischen Routen/);
  assert.match(routesPage.renderRoutes(null, { t }), new RegExp(t.loading));
});

test("a repeater the box no longer lists is a hint and a finding of the radio check", () => {
  const data = {
    nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95, channel_width: "160 MHz", guest: true } }, firmware: "8.20", mesh_version: "8.207" }],
    lost_repeaters: [{ mac: "bb", name: "Keller" }],
    clients: [],
  };
  const hints = hintsModule.networkHints(data, t);
  assert.deepEqual(hints.map((h) => [h.key, h.level, h.values.name]), [["repeaterLost", "warn", "Keller"]]);
  assert.match(hintsModule.renderHints(data, t), /Keller: Die Box führt diesen Repeater nicht mehr/);

  const check = radioPage.radioCheck(data);
  assert.deepEqual(check.findings, [{ kind: "lost", node: "Keller" }]);
  const html = radioPage.renderRadio(data, { t, language: "de" });
  assert.match(html, /Keller: Die Box führt diesen Repeater nicht mehr in ihrem Mesh/);
  assert.match(html, /Firmware 8\.20 · Mesh 8\.207/);
  assert.match(html, /Kanal 36 · 160 MHz · Rauschen -95 dBm · 0 Geräte · Gästenetz/);
});

test("the radio line names the network and the encryption as people say it", () => {
  assert.equal(radioPage.securityLabel("WPA2PSK"), "WPA2");
  assert.equal(radioPage.securityLabel("WPA2_WPA3_MIXED"), "WPA2/WPA3");
  assert.equal(radioPage.securityLabel("UNDEFINED"), "");
  assert.equal(radioPage.securityLabel(null), "");
  assert.equal(radioPage.securityLabel("WEIRD"), "WEIRD");
  const data = {
    nodes: [{ mac: "aa", name: "Box", role: "master", radios: { "5ghz": { channel: 36, utilization: 5, noise_dbm: -95, ssid: "Zuhause", channel_width: "160 MHz", security: "WPA2_WPA3_MIXED" } } }],
    clients: [],
  };
  assert.match(radioPage.renderRadio(data, { t, language: "de" }), /Zuhause · Kanal 36 · 160 MHz · WPA2\/WPA3 · Rauschen -95 dBm · 0 Geräte/);
});

test("the device page shows the hostname where it tells more than the name", () => {
  const ctx = { t, now: NOW, data, hass, threshold: -75 };
  const named = { ...data.clients[0], hostname: "esp-kitchen<1>" };
  assert.match(device.renderDevice(named, ctx), /<dt>Hostname<\/dt><dd><span class="mono">esp-kitchen&lt;1&gt;<\/span><\/dd>/);
  const same = { ...data.clients[0], hostname: data.clients[0].name.toUpperCase() };
  assert.doesNotMatch(device.renderDevice(same, ctx), /<dt>Hostname<\/dt>/);
  assert.doesNotMatch(device.renderDevice({ ...data.clients[0], hostname: null }, ctx), /<dt>Hostname<\/dt>/);
});

test("a long hint is folded behind a note, a short one stays; an opened note stays open", () => {
  const tt = { hintLabel: "Hinweis" };
  assert.equal(sharedHelpers.hintNote("Kurz.", tt), '<p class="hint">Kurz.</p>');
  const long = "Ein langer Hinweis, der erklärt, wie etwas gemessen wird und warum die Werte so sind, wie sie sind, auch wenn das viel Text ist.";
  const closed = sharedHelpers.hintNote(long, tt);
  assert.match(closed, /^<details class="explain" data-note="[^"]+"><summary>Hinweis<\/summary><p class="hint">Ein langer/);
  const key = /data-note="([^"]+)"/.exec(closed)[1];
  sharedHelpers.rememberNote({ dataset: { note: key }, open: true });
  assert.match(sharedHelpers.hintNote(long, tt), /<details class="explain" data-note="[^"]+" open>/);
  sharedHelpers.rememberNote({ dataset: { note: key }, open: false });
  assert.doesNotMatch(sharedHelpers.hintNote(long, tt), / open>/);
  assert.equal(sharedHelpers.hintNote("", tt), "");
});

test("a row is a button that opens the device; its pencil and trash are buttons beside it, not inside", () => {
  const html = network.renderGroups(state, t, NOW);
  const rows = html.split('<div class="devrow">').slice(1);
  assert.equal(rows.length, 2);
  for (const row of rows) {
    const open = row.slice(0, row.indexOf("</button>"));
    assert.match(open, /^<button class="dev /);
    assert.doesNotMatch(open, /data-act=|role="button"/);
  }
  // the online device with an entity can be renamed but not removed
  assert.match(rows[0], /<\/button><span class="acts"><button type="button" class="rn" data-act="rename-row" data-rid="000000000001"/);
  assert.doesNotMatch(rows[0], /remove-row/);
  // the offline one without an entity can be removed but not renamed
  assert.match(rows[1], /<button type="button" class="rn" data-act="remove-row" data-rid="000000000002"/);
  assert.doesNotMatch(rows[1], /rename-row/);
  assert.doesNotMatch(html, /role="button" tabindex="0" data-act/);
});

test("the list sorts by address, device, vendor, kind and status; online first, then the most recent", () => {
  const dev = (n, o) => ({ n, device: { mac: `m${n}`, name: `D${n}`, online: o.online, lastOnline: o.last ?? null, kind: o.kind ?? "dyn", vendor: o.vendor ?? null } });
  const cells = [dev(30, { online: false }), dev(20, { online: false, last: "2026-01-02T00:00:00Z" }), dev(10, { online: true }), dev(40, { online: false, last: "2026-01-05T00:00:00Z" }), { n: 50, device: null }];
  const own = { names: {} };
  const order = (sort) => addresses.sortCells(cells, sort, own).map((c) => c.n);
  assert.deepEqual(order({ key: "ip", dir: 1 }), [10, 20, 30, 40, 50]);
  assert.deepEqual(order({ key: "ip", dir: -1 }), [50, 40, 30, 20, 10]);
  // online, then the newest offline one, then those never seen, then what has no device
  assert.deepEqual(order({ key: "status", dir: 1 }), [10, 40, 20, 30, 50]);
  assert.deepEqual(order({ key: "name", dir: 1 }), [10, 20, 30, 40, 50]);
  assert.deepEqual(order({ key: "bogus" }), [10, 20, 30, 40, 50]);
});

test("a filter for devices with a locally assigned MAC shows them, and says when the options leave them out", () => {
  const withPrivate = { ...data, clients: [...data.clients, { mac: "f2", id: "f2", name: "Handy", online: true, private_mac: true, actions: {} }] };
  assert.equal(shared.panelCounts(withPrivate, NOW).private, 1);
  assert.equal(shared.panelMatches({ private_mac: true }, "private"), true);
  assert.equal(shared.panelMatches({ private_mac: false }, "private"), false);
  const menu = shared.filterMenu(withPrivate, "all", NOW);
  assert.deepEqual(menu.others.find((o) => o.id === "private"), { id: "private", count: 1, ignored: false });

  // none to show and nothing left out: not offered; left out: offered, with the reason
  assert.equal(shared.filterMenu(data, "all", NOW).others.some((o) => o.id === "private"), false);
  const left = { ...data, ignored: { guests: true, private: true } };
  assert.deepEqual(shared.filterMenu(left, "all", NOW).others.filter((o) => ["guest", "private"].includes(o.id)),
    [{ id: "guest", count: 0, ignored: true }, { id: "private", count: 0, ignored: true }]);
  const html = network.renderFilterMenu({ ...state, data: left, menu: true }, t, NOW);
  assert.match(html, /Geräte im Gastnetz werden ignoriert \(Verwalten › Einbinden\)/);
  assert.match(html, /Geräte mit lokal vergebener MAC werden ignoriert/);
  assert.match(html, /data-filter="private"[^>]*>.*Lokal vergebene MAC<\/span><b>0<\/b>/);
  // the numbers of the "More" button count only what has something to show
  assert.equal(shared.filterMenu(left, "all", NOW).available, shared.filterMenu(data, "all", NOW).available);
});

test("a menu hangs under its button, and under the right end of it where it would stick out", () => {
  // room on the right: the left edges line up
  assert.equal(shared.menuLeft(900, 120, 260, 300), 120);
  // no room: the right edges line up
  assert.equal(shared.menuLeft(830, 585, 805, 300), 505);
  // never left of the row
  assert.equal(shared.menuLeft(200, 10, 60, 300), 0);
});

// ---------- the card "In Home Assistant" ----------

const registry = [
  { entity_id: "device_tracker.fritz_tv", platform: "fritz_box_settings", device_id: "d1", name: null, original_name: "TV", disabled_by: null, labels: ["tv"] },
  { entity_id: "switch.fritz_tv_internet_access", platform: "fritz_box_settings", device_id: "d1", name: null, original_name: "Internetzugang", disabled_by: null, labels: [] },
  { entity_id: "button.fritz_tv_wake_on_lan", platform: "fritz_box_settings", device_id: "d1", name: null, original_name: "Wake on LAN", disabled_by: "integration", labels: [] },
  { entity_id: "select.fritz_tv_access_profile", platform: "fritz_box_settings", device_id: "d1", name: null, original_name: "Zugangsprofil", disabled_by: "user", labels: [] },
  { entity_id: "sensor.other", platform: "other", device_id: "d1", name: null, original_name: "Other", disabled_by: null, labels: [] },
  { entity_id: "sensor.elsewhere", platform: "fritz_box_settings", device_id: "d2", name: null, original_name: "Elsewhere", disabled_by: null, labels: [] },
];
const entHass = {
  states: {
    "device_tracker.fritz_tv": { state: "home" },
    "switch.fritz_tv_internet_access": { state: "on" },
    "automation.tv": { state: "on", attributes: { friendly_name: "Fernseher an" } },
  },
  devices: { d1: { area_id: "living", labels: [] } },
  areas: { living: { name: "Wohnzimmer" } },
};

test("the entities of the card are those of this integration on this device, tracker first", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  assert.deepEqual(rows.map((r) => r.entity_id), [
    "device_tracker.fritz_tv",
    "switch.fritz_tv_internet_access",
    "button.fritz_tv_wake_on_lan",
    "select.fritz_tv_access_profile",
  ]);
  assert.equal(rows[0].name, "TV");
  assert.deepEqual(entities.deviceEntities(registry, { ...data.clients[0], device_id: null }), []);
  assert.deepEqual(entities.deviceEntities(null, data.clients[0]), []);
});

test("'Enable all' turns on what the integration left off, not what the user turned off, nor what is under way", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  assert.deepEqual(entities.offRows(rows).map((r) => r.entity_id), ["button.fritz_tv_wake_on_lan"]);
  assert.deepEqual(entities.offRows(rows, new Set(["button.fritz_tv_wake_on_lan"])), []);
});

test("where the entities are used: each place once, by name, in a fixed order", () => {
  const related = {
    "device_tracker.fritz_tv": { automation: ["automation.tv", "automation.other"], person: ["person.anna"] },
    "switch.fritz_tv_internet_access": { automation: ["automation.tv"], script: ["script.night"] },
  };
  const used = entities.usedBy(related, entHass);
  // an id Home Assistant has no name for stays as it is
  assert.deepEqual(used.map((u) => [u.kind, u.name]), [
    ["automation", "automation.other"],
    ["automation", "Fernseher an"],
    ["script", "script.night"],
    ["person", "person.anna"],
  ]);
  assert.deepEqual(entities.usesOf(related, "device_tracker.fritz_tv"), ["automation.tv", "automation.other", "person.anna"]);
  assert.deepEqual(entities.usesOf(related, "none"), []);
});

test("the card shows the entities with state and switch, the area, the labels and the places of use", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]);
  const ents = { mac: data.clients[0].mac, at: NOW, rows, related: { "device_tracker.fritz_tv": { automation: ["automation.tv"] } }, labels: [{ label_id: "tv", name: "Fernseher" }] };
  const html = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents });
  assert.match(html, /4 Entitäten, 1 davon noch aus/);
  assert.match(html, /data-enable="all"[^>]*>Alle aktivieren/);
  assert.match(html, /<span class="mono">device_tracker\.fritz_tv<\/span>/);
  assert.match(html, /aktiv · zuhause/);
  // only the tracker names its state; a switch is "active" whatever it is switched to
  assert.doesNotMatch(html, /aktiv · an/);
  assert.match(html, /aus \(von dir\)/);
  assert.match(html, /data-ent-toggle="switch\.fritz_tv_internet_access"[^>]*>/);
  assert.match(html, /role="switch" aria-checked="false"[^>]*data-ent-toggle="button\.fritz_tv_wake_on_lan"/);
  assert.match(html, /<dt>Bereich<\/dt><dd>Wohnzimmer<\/dd>/);
  assert.match(html, /<span class="chip">Fernseher<\/span>/);
  assert.match(html, /Automation <b>Fernseher an<\/b>/);
  assert.match(html, /Entity-ID kopieren: device_tracker\.fritz_tv/);
  // the list is open while something is off
  assert.match(html, /<details class="entlist"[^>]* open>/);
  // being turned on: the row says so and its switch waits
  const under = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents, enabling: new Set(["button.fritz_tv_wake_on_lan"]) });
  assert.match(under, /wird eingeschaltet/);
  assert.doesNotMatch(under, /data-enable="all"/);
});

test("the card is short when everything is on, and says when it could not read", () => {
  const rows = entities.deviceEntities(registry, data.clients[0]).filter((r) => !r.disabled_by);
  const ents = { mac: data.clients[0].mac, at: NOW, rows, related: {}, labels: [] };
  const html = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents });
  assert.match(html, /2 Entitäten, alle aktiv/);
  assert.doesNotMatch(html, /data-enable="all"/);
  assert.doesNotMatch(html, /<details class="entlist"[^>]* open>/);
  assert.match(html, /nicht gesetzt|von keiner Automation/);
  assert.match(entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { mac: data.clients[0].mac, rows: null } }), /ließen sich nicht lesen/);
  assert.equal(entities.entitiesCard({ ...data.clients[0], device_id: null }, { t, hass: entHass, ents }), "");
  // the reading belongs to another device: the card waits for its own
  assert.match(entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { ...ents, mac: "other" } }), /aria-busy="true"/);
});

test("a device with a locally assigned MAC and its tracker off gets the note about the address", () => {
  const phone = { ...data.clients[0], private_mac: true };
  const rows = [{ entity_id: "device_tracker.fritz_p", domain: "device_tracker", name: "Phone", disabled_by: "integration", labels: [], area_id: null }];
  const html = entities.entitiesCard(phone, { t, hass: entHass, ents: { mac: phone.mac, at: NOW, rows, related: {}, labels: [] } });
  assert.match(html, /Der Gerätetracker ist aus/);
  const plain = entities.entitiesCard(data.clients[0], { t, hass: entHass, ents: { mac: phone.mac, at: NOW, rows, related: {}, labels: [] } });
  assert.doesNotMatch(plain, /Der Gerätetracker ist aus/);
});

test("the settings of the capture page chosen last are kept and come before the defaults", () => {
  const key = capture.CAPTURE_FORMS_KEY;
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const interfaces = [{ id: "1-lan" }, { id: "1-vap1" }];
  const defaults = { capture: { interface: "1-lan", seconds: 60, mb: 50, mac: "" } };
  // nothing kept yet: the defaults
  assert.deepEqual(capture.rememberedForms(storage, defaults, interfaces, null), defaults);
  capture.rememberForms(storage, { interface: "1-vap1", seconds: 120, mb: 20, mac: "aa:bb:cc:dd:ee:ff" });
  assert.ok(store.has(key));
  const kept = capture.rememberedForms(storage, defaults, interfaces, ["aa:bb:cc:dd:ee:ff"]);
  assert.deepEqual(kept.capture, { interface: "1-vap1", seconds: 120, mb: 20, mac: "aa:bb:cc:dd:ee:ff" });
  // an interface the box no longer offers and a device no longer known fall back; a device chosen by a link stays
  const gone = capture.rememberedForms(storage, { capture: { ...defaults.capture, mac: "11:22:33:44:55:66" } }, [{ id: "1-lan" }], ["x"]);
  assert.equal(gone.capture.interface, "1-lan");
  assert.equal(gone.capture.mac, "11:22:33:44:55:66");
  // broken or blocked storage changes nothing and throws nothing
  store.set(key, "{not json");
  assert.deepEqual(capture.rememberedForms(storage, defaults, interfaces, null), defaults);
  capture.rememberForms({ setItem() { throw new Error("blocked"); } }, {});
});

test("the data volume tiles of the device page name Download and Upload and say what the colours mean", () => {
  const client = data.clients[0];
  const today = new Date();
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const trend = { mac: client.mac, range: "day", data: { day: [], week: [], traffic: { [key]: [1800000, 1400000] } } };
  const html = device.renderDevice(client, { t, now: NOW, data, hass, threshold: -75, trend });
  assert.match(html, /Datenvolumen \(Internet\)/);
  assert.match(html, /Blau ist empfangen, Lila ist gesendet/);
  assert.match(html, /Download <b>[^<]+<\/b> <small>\(\d+ %\)<\/small>/);
  assert.match(html, /Upload <b>[^<]+<\/b> <small>\(\d+ %\)<\/small>/);
});

test("the list of entities names the type where an entity is named like its ID", () => {
  const client = { ...data.clients[0], device_id: "dev1" };
  const rows = [
    { entity_id: "device_tracker.fritz_x", name: "device_tracker.fritz_x", domain: "device_tracker", disabled_by: null, labels: [] },
    { entity_id: "switch.fritz_x_priority", name: "Priorisierung", domain: "switch", disabled_by: "user", labels: [] },
  ];
  const html = device.renderDevice(client, { t, now: NOW, data, hass, threshold: -75, ents: { mac: client.mac, rows, related: [], labels: [] } });
  assert.match(html, /<div class="en"><b>Gerätetracker<\/b><\/div>/);
  assert.match(html, /<div class="en"><b>Priorisierung<\/b><small>Schalter<\/small><\/div>/);
  assert.match(html, /class="mono">device_tracker\.fritz_x</);
});

test("the capture card records on a repeater and tells where a file came from", () => {
  const repeater = {
    source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null,
    interfaces: [
      { id: "1-ath0", label: "ath0", group: "wlan", slug: "1ath0", band: "2_4ghz", repeater: true },
      { id: "1-lan", label: "lan", group: "lan", slug: "1lan", band: null, repeater: true },
    ],
  };
  const status = {
    job: null,
    repeaters: [repeater],
    ring: { active: true, seconds: 5, minutes: 5, bytes: 1 },
    files: [{ name: "r000009x1ath0_20261203-101500.pcap", bytes: 5000, time: "2026-12-03T10:15:00Z", interface: "r000009x1ath0", interface_id: "1-ath0", source: repeater.source, source_name: "Repeater Flur" }],
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }, { id: "1-vap0", label: "vap0", group: "wlan", slug: "1vap0" }],
    url: "/x/",
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [] };
  const form = { ...capture.captureDefaults(status.limits), source: repeater.source, interface: "1-ath0" };
  const html = capture.renderCapture(status, { ...ctx, form });
  assert.match(html, /<select id="cap-src">.*<option value="aa:bb:cc:00:00:09" selected>Repeater Flur/s);
  assert.match(html, /<option value="1-ath0" selected>WLAN 2,4 GHz \(1-ath0\)/);
  assert.match(html, /Netzwerk des Repeaters \(1-lan\)/);
  assert.match(html, /data-act="cap-start">/); // the ring buffer of the box does not block a repeater
  assert.doesNotMatch(html, /cap-detect/);
  assert.match(html, /<span class="chip info">Repeater Flur<\/span>/);
  assert.equal(capture.defaultInterface(repeater.interfaces), "1-ath0");

  // while the box is chosen, a recording of the repeater is shown and can be stopped
  const running = { ...status, repeaters: [{ ...repeater, job: { state: "running", seconds: 60, elapsed: 3, bytes: 1 } }] };
  const other = capture.renderCapture(running, { ...ctx, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  assert.match(other, /data-act="cap-stop" data-source="aa:bb:cc:00:00:09"/);
  assert.equal(capture.captureRefreshMs(running), 1000);
  assert.equal(capture.captureSource(status, "gone").source, "");
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [] }, { ...ctx, form }), /cap-src/);

  const saved = JSON.stringify({ capture: { source: repeater.source, interface: "1-lan" } });
  const forms = { capture: capture.captureDefaults(status.limits), ring: capture.ringDefaults(status) };
  const kept = capture.rememberedForms({ getItem: () => saved }, forms, status.interfaces, null, status.repeaters);
  assert.deepEqual([kept.capture.source, kept.capture.interface], [repeater.source, "1-lan"]);
});

test("a saved ring buffer tells what saved it", () => {
  const file = (extra) => ({ name: "1lan_20261203-101500-ring.pcap", bytes: 5000, time: "2026-12-03T10:15:00Z", interface: "1lan", ring: true, ...extra });
  const status = { job: null, ring: { active: false }, interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const chip = (extra) => capture.renderCapture({ ...status, files: [file(extra)] }, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) });
  assert.match(chip({ cause: "trigger", trigger: "binary_sensor.nas" }), /<span class="chip">Ringpuffer, durch binary_sensor\.nas<\/span>/);
  assert.match(chip({ cause: "button" }), /<span class="chip">Ringpuffer, per Knopf<\/span>/);
  assert.match(chip({ cause: "stop" }), /<span class="chip">Ringpuffer, beim Beenden gesichert<\/span>/);
  assert.match(chip({ cause: "unload" }), /<span class="chip">Ringpuffer, beim Neuladen der Integration gesichert<\/span>/);
  assert.match(chip({ cause: "shutdown" }), /<span class="chip">Ringpuffer, beim Stopp von Home Assistant gesichert<\/span>/);
  assert.match(chip({}), /<span class="chip">Ringpuffer<\/span>/); // kept before the reason was
});

test("the ring buffer card runs on a repeater beside the one of the box", () => {
  const held = { active: true, interface: "1-ath0", seconds: 30, minutes: 5, bytes: 100 };
  const repeater = {
    source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null, ring: { active: false },
    interfaces: [{ id: "1-ath0", label: "ath0", group: "wlan", slug: "1ath0", band: "2_4ghz", repeater: true }, { id: "1-lan", label: "lan", group: "lan", slug: "1lan", repeater: true }],
  };
  const status = {
    job: null, repeaters: [repeater], ring: { active: false }, files: [], url: "/x/",
    interfaces: [{ id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_mb: 100, ring_max_mb: 500 },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "", device: null },
  };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  repeater.ring_config = { interface: "1-lan", minutes: 7, mb: 40, filter: "arp", device: null };
  const on = { ...ctx, ringForm: capture.ringDefaults(status, repeater.source) };
  assert.deepEqual(on.ringForm, { source: repeater.source, interface: "1-lan", minutes: 7, mb: 40, mac: "", bpf: "arp" });
  const other = capture.ringDefaults({ ...status, repeaters: [{ ...repeater, ring_config: undefined }] }, repeater.source);
  assert.deepEqual([other.interface, other.mb], ["1-ath0", 100]);
  assert.equal(capture.ringDefaults(status, "gone").source, "");

  const html = capture.renderCapture(status, on);
  assert.match(html, /<select id="rg-src"[^>]*>.*<option value="aa:bb:cc:00:00:09" selected>Repeater Flur/s);
  assert.match(html, /zusammen bis 500 MB/);
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [] }, ctx), /rg-src/);

  // the one of the repeater runs while the box is chosen: it can be saved and ended from there
  const running = { ...status, repeaters: [{ ...repeater, ring: held }] };
  const beside = capture.renderCapture(running, ctx);
  assert.match(beside, /<b>Repeater Flur<\/b><span class="chip ok">läuft<\/span>/);
  assert.match(beside, /<b>FRITZ!Box<\/b><span class="chip">aus<\/span>/); // every recorder has its line, the box first
  assert.ok(beside.indexOf("<b>FRITZ!Box</b>") < beside.indexOf("<b>Repeater Flur</b>"));
  assert.match(beside, /data-act="cap-ring-stop" data-source="aa:bb:cc:00:00:09">Beenden und sichern</);
  assert.match(beside, /data-act="cap-ring-save" data-source="aa:bb:cc:00:00:09"/);
  assert.match(beside, /data-act="cap-ring-start">/); // the box is free for its own
  assert.equal(capture.captureRefreshMs(running), 3000);

  // a ring buffer of the box does not take the repeater
  const boxRuns = capture.renderCapture({ ...status, ring: held }, on);
  assert.match(boxRuns, /data-act="cap-ring-start">/);
  assert.match(boxRuns, /data-act="cap-ring-stop">/);
});

test("a packet filter is checked, goes along on home network interfaces only and shows in the list", () => {
  const c = t.inet.capture;
  assert.equal(capture.checkBpf("  host 192.168.178.21   and (tcp port 443 || arp) ", c), "");
  assert.equal(capture.cleanBpf("  host  a\n or host b "), "host a or host b");
  assert.match(capture.checkBpf("host a; reboot", c), /Unzulässiges Zeichen: ;/);
  assert.match(capture.checkBpf("(host a", c), /Klammern/);
  assert.match(capture.checkBpf("host a or", c), /„or“/);
  assert.match(capture.checkBpf("a".repeat(513), c), /513 eingegeben/);
  assert.equal(capture.addHost("", "192.168.178.21"), "host 192.168.178.21");
  assert.equal(capture.addHost("host 192.168.178.21", "192.168.178.25"), "host 192.168.178.21 or host 192.168.178.25");
  assert.equal(capture.addHost("host 192.168.178.21", "192.168.178.21"), "host 192.168.178.21");
  assert.equal(capture.filterToSend({ interface: "1-lan", bpf: " arp " }), "arp");
  assert.equal(capture.filterToSend({ interface: "2-1", bpf: "arp" }), "");

  const long = "host 192.168.178.21 or host 192.168.178.25 or host 192.168.178.30";
  const status = {
    job: null,
    files: [{ name: "1lan_20261204-101500.pcap", bytes: 100, time: "2026-12-04T10:15:00Z", interface: "1lan", bpf: long }],
    failures: [{ id: "f1", time: "2026-12-04T09:00:00Z", interface: "1-lan", error: "the box refused the packet filter", bpf: "hostt a", ring: true, cause: "filter" }],
    interfaces: [{ id: "2-1", label: "Internet", group: "internet", slug: "21" }, { id: "1-lan", label: "lan", group: "lan", slug: "1lan" }],
    ring: { active: false },
    limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 },
    ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "udp port 53" },
  };
  const clients = [{ mac: "aa:bb:cc:dd:ee:01", name: "NAS", ip: "192.168.178.21" }];
  const form = { ...capture.captureDefaults(status.limits), interface: "1-lan", bpf: "host a or" };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form });
  assert.match(html, /id="cap-bpf" [^>]*value="host a or"[^>]*aria-invalid="true"/);
  assert.match(html, /data-act="cap-start" disabled/);
  const offered = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form: { ...form, bpf: "" }, devPick: { id: "cap-bpf-add", query: "", at: 0 } });
  assert.match(offered, /data-dp-value="192\.168\.178\.21"[^>]*>.*?<span class="nm">NAS<\/span><small>192\.168\.178\.21/);
  assert.match(html, /id="rg-bpf" [^>]*value="udp port 53"/);
  assert.match(html, /data-act="cap-ring-start">/);
  assert.match(html, /class="chip proto" title="host 192[^"]+">Filter: host 192\.168\.178\.21 or host 192\.168\.178\.…</);
  assert.match(html, /Die Box hat den Filter abgelehnt\./);
  assert.match(html, /Ringpuffer, Filter abgelehnt/);

  // on the internet connection the field is closed and a leftover filter does not hold the start
  const internet = capture.renderCapture(status, { t, language: "de", canWrite: true, clients, form: { ...form, interface: "2-1" } });
  assert.match(internet, /id="cap-bpf" [^>]*disabled/);
  assert.match(internet, /nur im Heimnetz und WLAN/);
  assert.match(internet, /data-act="cap-start">/);

  const quiet = capture.renderCapture({ ...status, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 0, bytes: 0, bpf: "arp" } }, { t, language: "de", canWrite: true, clients, form });
  assert.match(quiet, /Filter: <code>arp<\/code>[\s\S]*Noch hat kein Paket/);

  const kept = capture.rememberedForms({ getItem: () => JSON.stringify({ capture: { bpf: "arp" } }) }, { capture: form }, status.interfaces, null);
  assert.equal(kept.capture.bpf, "arp");
});

test("the ring buffer card says that the trigger waits while no ring buffer runs", () => {
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {}, ring_trigger: { entity: "binary_sensor.nas", after: 5 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };
  assert.match(capture.renderCapture(status, ctx), /Gerade läuft kein Ringpuffer – der Auslöser wartet\./);
  assert.match(capture.renderCapture(status, ctx), /data-act="cap-ring-trigger-remove">Auslöser entfernen/);
  const running = { ...status, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 1, bytes: 1 } };
  assert.doesNotMatch(capture.renderCapture(running, ctx), /der Auslöser wartet/);
  const none = capture.renderCapture({ ...status, ring_trigger: { entity: null, after: 30 } }, ctx);
  assert.match(none, /Kein Auslöser: Gesichert wird nur von Hand/);
  assert.doesNotMatch(none, /cap-ring-trigger-remove/);
});

test("the ring buffer card says why one ended, keeps the box first and names whose settings and limit it is", () => {
  const held = (minutes) => ({ active: true, interface: "1-lan", minutes, seconds: 1, bytes: 1 });
  const repeater = { source: "aa:bb:cc:00:00:09", name: "Repeater Flur", job: null, ring: { active: false }, ring_problem: { state: "filter_refused", error: "x" }, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }] };
  const status = { job: null, files: [], url: "/x/", repeaters: [repeater], ring: { active: false }, ring_problem: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], limits: { ring_max_after: 300 }, ring_config: { interface: "1-lan", minutes: 8, mb: 100, filter: "" }, ring_trigger: { entity: null, after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits) };

  // a refused filter of the other one is said in its line, of the chosen one by its buttons
  const beside = capture.renderCapture(status, ctx);
  assert.match(beside, /<b>Repeater Flur<\/b><span class="chip">aus<\/span><\/div><p class="bad rgnote" role="alert">Der Ringpuffer ist beendet: Der Paketfilter wurde abgelehnt/);
  // the settings say they are those of one recorder, the trigger that it is for all of them
  assert.match(beside, /<h3 class="rgtitle">Einstellungen je Gerät<\/h3>[\s\S]*<span class="label">Einstellungen für<\/span><select id="rg-src"/);
  assert.match(beside, /Gilt für jeden Ringpuffer: FRITZ!Box, Repeater Flur\./);
  const own = capture.renderCapture(status, { ...ctx, ringForm: capture.ringDefaults(status, repeater.source) });
  assert.equal(own.split("Der Ringpuffer ist beendet").length - 1, 1); // not twice
  assert.match(own, /<div class="ringset"><div class="rghead">[\s\S]*<p class="bad rgnote" role="alert">Der Ringpuffer ist beendet[\s\S]*data-act="cap-ring-start"/);
  assert.doesNotMatch(capture.renderCapture({ ...status, repeaters: [{ ...repeater, ring_problem: { state: "trigger_without_ring" } }] }, ctx), /role="alert"/);

  // the box stays first, also while the repeater is chosen
  const both = { ...status, ring: held(8), repeaters: [{ ...repeater, ring: held(5), ring_problem: null }] };
  const running = capture.renderCapture(both, { ...ctx, ringForm: capture.ringDefaults(both, repeater.source) });
  assert.ok(running.indexOf('data-k="cap-ring-save-"') < running.indexOf(`data-k="cap-ring-save-${repeater.source}"`));

  // a wait that is too long names the ring buffer that sets the limit
  const form = { triggerForm: { entity: "binary_sensor.nas", state: "", after: 300, dirty: true } };
  assert.match(capture.renderCapture(both, { ...ctx, ...form }), /Höchstens 290 s: Der laufende Ringpuffer von Repeater Flur hält 5 min\./);
  const idle = { ...status, ring_config: { ...status.ring_config, minutes: 3 } };
  assert.match(capture.renderCapture(idle, { ...ctx, ...form }), /Höchstens 170 s: Der Ringpuffer von FRITZ!Box ist auf 3 min eingestellt\./);
});

test("the ring buffer card shows the settings, offers to save what was changed and to restart", () => {
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], limits: {}, ring: { active: true, interface: "1-lan", minutes: 5, seconds: 1, bytes: 1, outdated: true }, ring_config: { interface: "1-eth7", minutes: 9, mb: 100, filter: "" }, ring_trigger: { entity: null, state: null, after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), entities: [{ id: "binary_sensor.nas", name: "NAS erreichbar", state: "on" }, { id: "light.flur", name: "Flur", state: "off" }] };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<option value="1-eth7" selected>/); // an interface the list does not have stays
  assert.match(html, /id="rg-min" data-k="rg-min" value="9"/);
  assert.match(html, /data-act="cap-ring-restart">Jetzt neu starten/);
  assert.match(html, /data-act="cap-ring-config" disabled/); // nothing to save yet
  assert.match(html, /data-act="cap-ring-trigger" disabled/);
  assert.doesNotMatch(html, /cap-ring-start|cap-ring-save-restart|cap-ring-discard|rg-trig-clear/);
  assert.match(html, /<select id="rg-trig-pick" data-k="rg-trig-pick" disabled>/); // no entity yet
  assert.match(html, /id="rg-save-end"[^>]*checked/);
  assert.doesNotMatch(capture.renderCapture({ ...status, ring_save_on_end: false }, ctx), /id="rg-save-end"[^>]*checked/);
  assert.match(capture.renderCapture(status, { ...ctx, saveOnEnd: false }), /id="rg-save-end" data-k="rg-save-end" disabled/); // while it is kept

  // the entity of the trigger is searched by name or id, and picked from what matches
  assert.doesNotMatch(html, /rgpick/);
  const form = (more) => ({ ...ctx, triggerForm: { entity: "", state: "", after: 30, dirty: true, ...more } });
  assert.doesNotMatch(capture.renderCapture(status, form({ open: true })), /rgpick/); // an empty field offers nothing
  const typing = capture.renderCapture(status, form({ entity: "erreich", open: true }));
  assert.match(typing, /data-act="cap-ring-pick" data-id="binary_sensor\.nas"><span>NAS erreichbar<\/span>/);
  assert.doesNotMatch(typing, /data-id="light\.flur"/);
  assert.match(typing, /aria-label="Entität entfernen"/);
  const picked = capture.renderCapture(status, form({ entity: "binary_sensor.nas" }));
  assert.match(picked, /binary_sensor\.nas · aktuell: on/);
  assert.match(picked, /<option value="" selected>wechselt \(jede Änderung\)<\/option><option value="on">on<\/option><option value="off">off<\/option><option value="unavailable">nicht verfügbar \(unavailable\)/);
  assert.match(picked, /Wenn NAS erreichbar wechselt, wird 30 s später gesichert\./);
  assert.match(picked, /etwa 270 s davor und 30 s danach/); // the running one holds 5 minutes: 300 - 30
  assert.match(picked, /data-act="cap-ring-trigger">Auslöser speichern/);
  const words = capture.renderCapture(status, { ...form({ entity: "binary_sensor.nas", state: "off", after: 0 }), stateText: (id, value) => (value === "off" ? "Aus" : value) });
  assert.match(words, /<option value="off" selected>Aus \(off\)/);
  assert.match(words, /auf „Aus“ wechselt, wird sofort gesichert/);
  const own = capture.renderCapture(status, form({ entity: "binary_sensor.nas", state: "kaputt" }));
  assert.match(own, /<option value="__custom" selected>/);
  assert.match(own, /id="rg-trig-state" [^>]*value="kaputt"/);
  const empty = capture.renderCapture(status, form({ entity: "binary_sensor.nas", custom: true }));
  assert.match(empty, /data-act="cap-ring-trigger" disabled/);
  assert.match(empty, /Gib den Wert an\./);
  assert.match(capture.renderCapture(status, form({ entity: "nichts.da" })), /Diese Entität gibt es nicht[\s\S]*data-act="cap-ring-trigger" disabled/);
  // the wait stays within the shortest ring buffer that runs
  const long = capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "295" }));
  assert.match(long, /Länger als der Puffer – das Ereignis wäre nicht mehr drin\. Höchstens 290 s\./);
  assert.match(long, /data-act="cap-ring-trigger" disabled/);
  assert.match(capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "abc" })), /Gib ganze Sekunden von 0 bis 290 an\./);
  // what is wrong with the wait stands below the row of the trigger, and the field points to it
  assert.match(capture.renderCapture(status, form({ entity: "binary_sensor.nas", after: "abc" })), /id="rg-trig-after"[^>]*aria-describedby="rg-trig-wrong"[\s\S]*<\/label>\s*<\/div>\s*<small class="bad rgwrong" id="rg-trig-wrong" role="alert">/);

  const changed = capture.renderCapture(status, { ...ctx, ringForm: { ...capture.ringDefaults(status), minutes: "40", dirty: true } });
  assert.match(changed, /data-act="cap-ring-config" disabled/); // 40 minutes are too many
  assert.match(changed, /data-act="cap-ring-save-restart" disabled/);
  assert.match(changed, /Zeitraum: Gib 1 bis 30 Minuten an\./);
  assert.match(changed, /data-act="cap-ring-discard">Verwerfen/);
});

test("the trigger folds to its sentence, opens while it is changed, and running captures keep the box first", () => {
  const box = { state: "running", seconds: 60, elapsed: 5, bytes: 1 };
  const repeater = { source: "aa", name: "Flur", interfaces: [{ id: "1-lan", label: "lan", group: "lan", repeater: true }], job: { ...box }, ring: { active: false } };
  const status = { job: box, files: [], url: "/x/", repeaters: [repeater], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {}, ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 30 } };
  const ctx = { t, language: "de", canWrite: true, clients: [], form: { ...capture.captureDefaults(status.limits), source: "aa" }, entities: [{ id: "binary_sensor.nas", name: "NAS erreichbar", state: "on" }] };
  const html = capture.renderCapture(status, ctx);
  assert.match(html, /<details class="ringset rgauto" data-keep="rg-auto"><summary data-k="rg-auto"><span class="rgsum"><h3 class="rgtitle">Automatisch sichern, alle Geräte<\/h3><small>Wenn NAS erreichbar auf „off“ wechselt, wird 30 s später gesichert\.<\/small>/);
  const typing = capture.renderCapture(status, { ...ctx, triggerForm: { entity: "binary_sensor.nas", state: "", after: 10, dirty: true } });
  assert.match(typing, /data-keep="rg-auto" open>[\s\S]*auf „off“ wechselt, wird 30 s später/); // the summary keeps the saved one
  const tooLong = { ...status, ring_trigger: { ...status.ring_trigger, after: 300 }, ring_config: { minutes: 1 } };
  assert.match(capture.renderCapture(tooLong, ctx), /data-keep="rg-auto" open>[\s\S]*Höchstens 50 s/); // a wait that no longer fits is not folded away
  // the repeater is chosen above, yet the capture of the box is shown first, each with its name
  assert.ok(html.indexOf('data-act="cap-stop" data-source=""') < html.indexOf('data-act="cap-stop" data-source="aa"'));
  assert.match(html, /<span class="label">FRITZ!Box<\/span>/);
});

test("the states a trigger offers follow the kind of the entity", () => {
  const of = (id, state, attributes) => capture.stateChoices({ id, state, attributes });
  assert.deepEqual(of("switch.x", "on").values, ["on", "off", "unavailable", "unknown"]);
  assert.deepEqual(of("select.x", "b", { options: ["a", "b"] }).values, ["a", "b", "unavailable", "unknown"]);
  assert.deepEqual(of("sensor.text", "bereit").values, ["bereit", "unavailable", "unknown"]);
  assert.deepEqual([of("sensor.t", "21.5", { unit_of_measurement: "°C" }).numeric, of("sensor.t", "21.5", { unit_of_measurement: "°C" }).values], [true, []]);
  assert.equal(of("button.x", "2026-12-04T10:00:00Z").stateless, true);
  assert.equal(capture.triggerLimit({ ring_config: { minutes: 1 } }).max, 50);
  assert.equal(capture.triggerLimit({ ring_config: { minutes: 30 } }).max, 1790);
});

test("a repeater that refuses the login says so and starts nothing", () => {
  const repeater = { source: "aa", name: "Flur", login_refused: true, interfaces: [{ id: "1-lan", label: "lan", group: "lan", repeater: true }], job: null, ring: { active: false } };
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [repeater], ring: { active: false }, files: [], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50, ring_min_minutes: 1, ring_max_minutes: 30, ring_minutes: 5, ring_max_mb: 500, ring_mb: 100 } };
  const form = { ...capture.captureDefaults(status.limits), source: "aa", interface: "1-lan" };
  const ctx = { t, language: "de", canWrite: true, form, ringForm: capture.ringDefaults(status, "aa") };
  const html = capture.renderCapture(status, ctx);
  assert.equal(html.split("Der Repeater lehnt die Anmeldung ab").length - 1, 2);
  assert.match(html, /data-act="cap-start"[^>]*disabled/);
  assert.match(html, /data-act="cap-ring-start"[^>]*disabled/);
  const fine = capture.renderCapture({ ...status, repeaters: [{ ...repeater, login_refused: false }] }, ctx);
  assert.doesNotMatch(fine, /lehnt die Anmeldung ab/);
});

test("the capture page shows the ring buffer before the kept files", () => {
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [], ring: { active: false }, files: [{ name: "a.pcap", bytes: 1, time: "2026-12-04T10:00:00Z", interface: "1lan" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const html = capture.renderCapture(status, { t: texts.panelTexts("de"), language: "de", canWrite: true, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  const at = (words) => html.indexOf(words);
  assert.ok(at('id="cap-if"') < at('id="rg-if"') && at('id="rg-if"') < at("capexisting") && at("capexisting") < at("a.pcap"));
  assert.match(html, /<div class="field c7"><label class="label" for="cap-if">/);
  // the filter belongs to the capture: the start comes after it
  assert.ok(html.indexOf('id="cap-bpf"') < html.indexOf('data-act="cap-start"'));
});

test("the arrow keys walk from the field of the trigger through the entities offered", () => {
  let focused = null;
  const node = (name, cls) => ({ id: name === "field" ? "rg-trig" : "", classList: { contains: (c) => c === cls }, focus: () => (focused = name) });
  const field = node("field", "");
  const picks = [node("first", "rgpick"), node("second", "rgpick")];
  const self = { _state: { tab: "capture", triggerForm: { open: true } }, shadowRoot: { querySelector: (s) => (s === "#rg-trig" ? field : null), querySelectorAll: () => picks } };
  const press = (target, key) => {
    focused = null;
    panel.FritzboxNetworkPanel.prototype._onKey.call(self, { key, target, preventDefault() {} });
    return focused;
  };
  assert.equal(press(field, "ArrowDown"), "first");
  assert.equal(press(picks[0], "ArrowDown"), "second");
  assert.equal(press(picks[1], "ArrowDown"), "second");
  assert.equal(press(picks[1], "ArrowUp"), "first");
  assert.equal(press(picks[0], "ArrowUp"), "field");
});

test("the capture page names its files for a screen reader, folds the examples and says an id once", () => {
  const status = { job: null, interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], repeaters: [], ring: { active: false }, files: [{ name: "a.pcap", bytes: 1, time: "2026-12-04T10:00:00Z", interface: "r1", interface_id: "1-ath0" }], url: "/x/", limits: { min_seconds: 5, max_seconds: 600, seconds: 60, max_mb: 200, mb: 50 } };
  const t = texts.panelTexts("de");
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" } });
  assert.match(html, /aria-label="a\.pcap auswerten"/);
  assert.match(html, /aria-label="a\.pcap herunterladen"/);
  assert.equal(html.match(/<h2 class="label">/g).length, 3);
  assert.match(html, /<details class="capex" data-keep="cap-ex">/);
  assert.match(html, /<details class="capex" data-keep="rg-ex">/);
  assert.match(html, /<b>1-ath0<\/b>(?!<code>)/);
  assert.equal(capture.interfaceLabel({ id: "1-ath0", label: "1-ath0", repeater: true }, t), "1-ath0");
});

test("the fixed address can be set once the box has said how it is", () => {
  const client = { ...data.clients[0], ip: "192.0.2.10", guest: false };
  const ctx = { t, now: NOW, data: { ...data, can_write: true }, hass, threshold: -75 };
  const page = (reservation) => device.renderDevice(client, { ...ctx, ip: { mac: client.mac, reservation } });

  assert.match(device.renderDevice(client, ctx), /data-act="res-set"[^>]*disabled/);
  assert.match(page(null), /data-act="res-set"[^>]*disabled/);
  assert.match(page({ fixed: true, editable: false }), /data-act="res-lift"[^>]*disabled/);
  assert.doesNotMatch(page({ fixed: false }), /data-act="res-set"[^>]*disabled/);
  assert.doesNotMatch(page({ fixed: false }), /data-act="res-lift"/);
  assert.doesNotMatch(page({ fixed: true }), /data-act="res-lift"[^>]*disabled/);
});

test("only a dotted IPv4 address is sent", () => {
  assert.ok(device.isIpv4("192.0.2.10"));
  for (const text of ["192.0.2", "192.0.2.256", "192.0.2.010", "a.b.c.d", ""]) assert.ok(!device.isIpv4(text), text);
});

test("the analysis of a capture puts the own device first, names services and can be closed", () => {
  const flow = { a: "2001:db8::1", a_name: "shop.example.com", a_own: false, b: "2001:db8:7::10", b_name: "Notebook", b_own: true, protocol: "tcp", port: 443, bytes: 750, packets: 3 };
  const box = { a: "192.168.178.1", a_name: "FRITZ!Box", a_own: true, a_node: true, b: "192.168.178.20", b_name: "NAS", b_own: true, protocol: "tcp", port: 12345, bytes: 250, packets: 1 };
  assert.equal(capture.flowSides(flow)[0].name, "Notebook");
  assert.equal(capture.flowSides(box)[0].name, "NAS");
  assert.equal(capture.flowSides({ a: "8.8.8.8", b: "192.168.178.5" })[0].ip, "192.168.178.5");
  const status = { job: null, files: [], interfaces: [], ring: { active: false }, limits: {} };
  const summary = { name: "a.pcap", data: { packets: 4, bytes: 1000, seconds: 125, protocols: { tcp: 3, other: 1 }, flows: [flow, box, { ...flow, a_name: "<img>" }], dns: [{ name: "example.org", count: 2 }] } };
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [], form: capture.captureDefaults(status.limits), summary });
  assert.match(html, /data-act="cap-sum-close"/);
  assert.match(html, /<b>2 min 5 s<\/b>|<b>2 Min[^<]*5 s<\/b>/);
  assert.match(html, /<b>Sonstige<\/b> 1 <small>25 %/);
  assert.match(html, /<b>Notebook<\/b><code>2001:db8:7::10<\/code>[\s\S]*<b>shop\.example\.com<\/b>[\s\S]*>HTTPS<\/span><small>TCP 443<\/small>[\s\S]*75 %/);
  assert.match(html, /<span class="chip">TCP 12345<\/span><\/span>/);
  assert.match(html, /&lt;img&gt;/);
});

test("a download is named by date and recorder, and the box and the repeaters can be added to a filter", () => {
  assert.equal(capture.downloadName({ name: "1lan_20261204-201500.pcap" }), "20261204-201500_Box_1lan.pcap");
  assert.equal(capture.downloadName({ name: "r000009x1ath0_20261204-201500-ring.pcap", source_name: "FRITZ!Repeater Büro" }), "20261204-201500_FRITZ-Repeater-Büro_1ath0-ring.pcap");
  assert.equal(capture.downloadName({ name: "r000009x1lan_20261204-201500-aabbccddee01.pcap", device_name: "NAS/1" }), "20261204-201500_Repeater-000009_1lan_NAS-1.pcap");
  assert.equal(capture.downloadName({ name: "other.pcap" }), "other.pcap");
  const status = { job: null, files: [], interfaces: [{ id: "1-lan", label: "lan", group: "lan" }], ring: { active: false }, limits: {} };
  const nodes = [{ mac: "aa:bb:cc:00:00:01", name: "FRITZ!Box", role: "master", ip: "192.168.178.1" }, { mac: "aa:bb:cc:00:00:09", name: "Repeater", role: "slave", ip: null }];
  const html = capture.renderCapture(status, { t, language: "de", canWrite: true, clients: [{ mac: "aa:bb:cc:dd:ee:01", name: "NAS", ip: "192.168.178.21" }], nodes, form: { ...capture.captureDefaults(status.limits), interface: "1-lan" }, devPick: { id: "cap-bpf-add", query: "", at: 0 } });
  // the box first, then the devices; a node without an address cannot go into a filter
  assert.deepEqual([...html.matchAll(/data-dp-value="([^"]*)"/g)].map((m) => m[1]), ["192.168.178.1", "192.168.178.21"]);
});
