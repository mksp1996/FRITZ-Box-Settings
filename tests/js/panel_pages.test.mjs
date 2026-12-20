/* The pages Box, Network › Wi-Fi and Manage › Switch over, the tabs around them, against a fake websocket. */

import assert from "node:assert/strict";
import test from "node:test";

/** A stand-in for an element: remembers what is written into it, finds a stand-in for every selector. */
function fakeEl() {
  const kids = {};
  return {
    innerHTML: "",
    textContent: "",
    value: "",
    type: "",
    title: "",
    hidden: false,
    disabled: false,
    dataset: {},
    parentElement: {},
    attrs: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    style: { setProperty() {} },
    focus() {},
    select() {},
    setAttribute(name, value) {
      this.attrs[name] = value;
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    removeAttribute(name) {
      delete this.attrs[name];
    },
    querySelector(sel) {
      return (kids[sel] ??= fakeEl());
    },
    querySelectorAll: () => [],
    contains: () => false,
    addEventListener() {},
  };
}

function fakeRoot() {
  const els = {};
  return { els, activeElement: null, innerHTML: "", querySelector: (sel) => (els[sel] ??= fakeEl()), querySelectorAll: () => [], addEventListener() {} };
}

globalThis.HTMLElement = class {
  attachShadow() {
    this.shadowRoot = fakeRoot();
    return this.shadowRoot;
  }
};
globalThis.CSS = { escape: (s) => String(s) };
globalThis.document = { addEventListener() {}, removeEventListener() {} };

const base = "../../custom_components/fritz_box_settings/frontend/";
const panel = await import(`${base}fritzbox-network-panel.js`);
const texts = await import(`${base}texts.js`);
const boxPage = await import(`${base}panel-box.js`);
const wlanPage = await import(`${base}panel-wlan.js`);
const migratePage = await import(`${base}panel-migrate.js`);
const dialogs = await import(`${base}panel-dialogs.js`);

const t = texts.panelTexts("de");
const en = texts.panelTexts("en");
const NOW = Date.parse("2026-11-07T14:00:00Z");

// the timers a test leaves behind (restart, password) would keep the run alive
const panels = [];
test.afterEach(() => {
  for (const p of panels.splice(0)) {
    clearTimeout(p._restartTimer);
    clearTimeout(p._secretTimer);
    clearTimeout(p._captureTimer); // the capture page reads again now and then while it is open
  }
});

/** A panel with a fake Home Assistant: answers[type] is the answer, an Error is thrown, a function is called. */
function makePanel(answers, tab) {
  const p = new panel.FritzboxNetworkPanel();
  panels.push(p);
  const calls = [];
  p._entryId = "e1";
  p._hass = {
    language: "de",
    callWS: async (msg) => {
      calls.push(msg);
      const answer = answers[msg.type.replace("fritz_box_settings/", "")];
      if (answer instanceof Error) throw answer;
      return typeof answer === "function" ? answer(msg) : structuredClone(answer);
    },
  };
  p._state.tab = tab;
  p._state.data = { can_write: true, nodes: [], clients: [], internet: { connected: true, external_ipv4: "203.0.113.7" } };
  return { p, calls, root: p.shadowRoot };
}

const typesOf = (calls) => calls.map((c) => c.type.replace("fritz_box_settings/", ""));

// ---------- tabs ----------

test("the overview, core tabs and optional phone tab are available; Wi-Fi, addresses and routes are pages of the network, VPN of the internet, the diagnosis of the box", () => {
  const nav = panel.renderNav({ tab: "wlan", data: {} }, t);
  const labels = [...nav.matchAll(/<button[^>]*data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["overview", "net", "internet", "box", "gpon", "phone"]);
  // hidden by the reader, and FRITZ!Box Telefon not there: no phone tab
  const hidden = panel.renderNav({ tab: "wlan", data: {}, phoneHidden: true }, t);
  assert.deepEqual([...hidden.matchAll(/<button[^>]*data-tab="(\w+)"/g)].map((m) => m[1]), ["overview", "net", "internet", "box", "gpon"]);
  // the bar at the bottom has the phone only where FRITZ!Box Telefon is found
  const bottom = (state) => [...panel.renderNav({ tab: "wlan", data: {}, ...state }, t, { icons: true, bottom: true }).matchAll(/data-tab="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(bottom({}), ["overview", "net", "internet", "box", "gpon", "devices"]);
  assert.deepEqual(bottom({ phoneFound: true }), ["overview", "net", "internet", "box", "gpon", "phone", "devices"]);
  assert.deepEqual(bottom({ phoneFound: true, phoneHidden: true }), ["overview", "net", "internet", "box", "gpon", "phone", "devices"]);
  // on the phone page without FRITZ!Box Telefon, the bottom bar still has a tab in the tab order
  assert.match(panel.renderNav({ tab: "phone", data: {} }, t, { bottom: true }), /^<button role="tab" tabindex="0" data-tab="overview" aria-selected="false"/);
  assert.match(nav, /data-tab="net" aria-selected="true"/);
  assert.deepEqual(panel.TAB_GROUPS.net, ["net", "wlan", "addresses", "routes"]);
  assert.deepEqual(panel.TAB_GROUPS.internet, ["internet", "volume", "ports", "vpn"]);
  assert.deepEqual(panel.TAB_GROUPS.box, ["box", "check", "log", "capture"]);
  assert.deepEqual(panel.TAB_GROUPS.gpon, ["gpon"]);
  assert.equal(panel.TAB_GROUPS.diagnose, undefined);
  const sub = panel.renderSubTabs("wlan", t, { data: {} });
  assert.deepEqual([...sub.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1]), ["Geräte", "WLAN", "Adressen", "Routen"]);
  assert.match(sub, /role="tablist" aria-label="Netzwerk"/);
  assert.match(sub, /data-tab="wlan" aria-selected="true"/);
  // the box has its status and the tools of the diagnosis as pages
  const boxSub = panel.renderSubTabs("log", t, { data: {} });
  assert.deepEqual([...boxSub.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1]), ["Status", "Verbindungstest", "Protokoll", "Mitschnitt"]);
  assert.match(boxSub, /role="tablist" aria-label="Box"/);
  assert.match(boxSub, /data-tab="log" aria-selected="true"/);
  assert.match(panel.renderNav({ tab: "box", data: {} }, t), /data-tab="box" aria-selected="true">Box</);
  assert.match(panel.renderNav({ tab: "capture", data: {} }, t), /data-tab="box" aria-selected="true">Box</);
});

test("VPN is offered only with WireGuard, switching over only while FRITZ!Box Tools is set up", () => {
  assert.deepEqual(panel.pagesOf("internet", { data: { vpn: [] } }), ["internet", "volume", "ports", "vpn"]);
  assert.deepEqual(panel.pagesOf("internet", { data: { vpn: null } }), ["internet", "volume", "ports"]);
  const sub = panel.renderSubTabs("internet", t, { data: {} });
  assert.deepEqual([...sub.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1]), ["Verbindung", "Datenvolumen", "Portfreigaben"]);
  assert.match(panel.renderSubTabs("internet", t, { data: { vpn: [] } }), /Portfreigaben<\/button><button[^>]*data-tab="vpn"/);
  assert.deepEqual(panel.pagesOf("devices", { migrate: null }), ["filter", "cleanup", "look"]);
  assert.deepEqual(panel.pagesOf("devices", { migrate: "failed" }), ["filter", "cleanup", "look"]);
  assert.deepEqual(panel.pagesOf("devices", { migrate: { core: null, rows: [] } }), ["filter", "cleanup", "look"]);
  assert.deepEqual(panel.pagesOf("devices", { migrate: { core: { entry_id: "c" }, rows: [] } }), ["filter", "cleanup", "migrate", "look"]);
  assert.match(panel.renderSubTabs("filter", t, { migrate: { core: { entry_id: "c" } } }), /data-tab="migrate"[^>]*>Umsteigen/);
});

test("the new pages are routes of their own, an old or unknown one leads to the overview", async () => {
  const shared = await import(`${base}shared.js`);
  for (const page of ["wlan", "box", "gpon", "migrate", "vpn", "addresses", "routes", "volume", "ports", "check", "log", "capture"]) assert.deepEqual(shared.routeFromHash(`#/${page}`), { tab: page, device: null });
  assert.deepEqual(shared.routeFromHash("#/nonsense"), { tab: "overview", device: null });
  // the diagnosis moved into the box: its old address opens the connection test
  assert.deepEqual(shared.routeFromHash("#/diagnose"), { tab: "check", device: null });
  assert.deepEqual(shared.routeFromHash("#/diagnose/x"), { tab: "overview", device: null });
});

test("the box tab carries a dot while the box restarts", () => {
  const nav = panel.renderNav({ tab: "net", data: {}, boxRestart: { phase: "down" } }, t);
  assert.match(nav, /data-tab="box" aria-selected="false" aria-label="Box, startet neu">Box<i class="dot warn"/);
  assert.doesNotMatch(panel.renderNav({ tab: "net", data: {}, boxRestart: { phase: "back" } }, t), /dot warn/);
});

test("the GPON page has its own visible container, separate from the network page", () => {
  const { p, root } = makePanel({}, "gpon");
  const gpon = root.querySelector("#gpon-view");
  gpon.hidden = true;
  p._update();
  assert.equal(gpon.hidden, false);
  assert.equal(root.querySelector("#net-view").hidden, true);
  p._state.gponEntities = [];
  p._renderGponPage();
  assert.match(gpon.innerHTML, /Noch keine GPON-Sensoren gefunden/);
  assert.equal(root.querySelector("#body").innerHTML, "");
});

// ---------- box ----------

const info = {
  model: "FRITZ!Box 7590 AX",
  firmware: "8.25",
  last_restart: "2026-10-15T03:12:00Z",
  uptime_seconds: 23 * 86400 + 4 * 3600,
  cpu_temperature: 61.5,
  cpu_load: 24,
  ram_usage: 37,
  line: { linked: true, access_type: "DSL" },
  bytes_received: 1840000000000,
  bytes_sent: 212000000000,
  can_write: true,
};
const boxCtx = (extra = {}) => ({ t, language: "de", now: NOW, internet: { connected: true, external_ipv4: "203.0.113.7" }, restart: null, reconnect: null, ...extra });

test("the box page shows model, firmware, uptime, temperature, the line and the counters", () => {
  const html = boxPage.renderBoxPage(info, boxCtx());
  // the title stays for the screen reader and the focus, but is not shown, and the page has no lead text
  assert.match(html, /<h1 id="dtitle" tabindex="-1" class="sr">Box<\/h1>/);
  assert.doesNotMatch(html, /class="lead"/);
  assert.match(html, /FRITZ!Box 7590 AX/);
  assert.match(html, /FRITZ!OS<\/span><b>8\.25/);
  assert.match(html, /23 d 4 Std\./);
  assert.match(html, /61,5 °C/);
  assert.match(html, /synchron/);
  // the line in short: the quality and the reconnect are on Internet › Connection, only linked here
  assert.match(html, /data-tab="internet"[^>]*>Leitungsqualität, Adressen und Neu verbinden ›/);
  assert.doesNotMatch(html, /data-act="reconnect"/);
  assert.doesNotMatch(html, /203\.0\.113\.7/);
  assert.match(html, /1,84 TB/);
  assert.match(html, /212 GB/);
  assert.match(html, /chip ok"><i class="dot on" aria-hidden="true"><\/i>läuft/);
  assert.match(html, /data-act="reboot" data-k="reboot" aria-haspopup="dialog">Neu starten …/);
  assert.doesNotMatch(html, /data-act="reboot"[^>]*disabled/);
});

test("a box without a temperature says so, an unknown line too, and a hostile model is escaped", () => {
  const html = boxPage.renderBoxPage({ ...info, model: "<b>x</b>", cpu_temperature: null, line: { linked: null, access_type: null }, bytes_sent: null }, boxCtx());
  assert.match(html, /<b class="na">nicht gemeldet<\/b><small>Diese Box nennt keine Temperatur\.<\/small>/);
  assert.match(html, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(html, /<span class="chip">unbekannt<\/span>/);
  assert.match(html, /<b>–<\/b><small>seit dem Neustart/);
});

test("without the right to write the restart is off and the page says why", () => {
  const html = boxPage.renderBoxPage({ ...info, can_write: false }, boxCtx());
  assert.match(html, /data-act="reboot"[^>]*disabled/);
  assert.match(html, /Recht „FRITZ!Box Einstellungen“/);
});

test("the box page says when it is loading or the box does not answer", () => {
  assert.match(boxPage.renderBoxPage(null, boxCtx()), /aria-busy="true"/);
  assert.match(boxPage.renderBoxPage("failed", boxCtx()), /Die Box antwortet nicht\.[\s\S]*data-act="box-retry"/);
});

test("during a restart the page shows the steps, locks the actions and, back, how long it took", () => {
  const requestedAt = NOW - 42000;
  const down = boxPage.renderBoxPage(info, boxCtx({ restart: { phase: "down", requestedAt, unreachableAt: NOW - 30000, backAt: null } }));
  assert.match(down, /role="status" aria-live="polite"><b>Die Box startet neu\. Meist dauert das 2 bis 4 Minuten\./);
  assert.match(down, /Box nicht erreichbar <span class="muted">· seit 0:30/);
  assert.match(down, /data-act="reboot"[^>]*disabled/);
  assert.match(down, /chip warn"><i class="dot warn"[^>]*><\/i>startet neu/);
  assert.match(down, /Warte, bis die Box wieder da ist/);
  const back = boxPage.renderBoxPage(info, boxCtx({ restart: { phase: "back", requestedAt: NOW - 198000, unreachableAt: NOW - 190000, backAt: NOW } }));
  assert.match(back, /progress ok[^>]*><b>Die Box ist wieder da \(nach 3:18\)\./);
  assert.match(back, /dauerte 3:18/);
  assert.match(back, /\(von hier\)/);
  assert.match(back, /data-act="box-restart-clear"/);
  const late = boxPage.renderBoxPage(info, boxCtx({ restart: { phase: "late", requestedAt: NOW - 700000, unreachableAt: NOW - 690000, backAt: null } }));
  assert.match(late, /hintline bad[\s\S]*seit über 10 Minuten nicht erreichbar/);
  assert.match(late, /data-act="box-check"/);
});

test("a restart counts as done only once the box answers as restarted, and gives up after ten minutes", () => {
  const start = { phase: "down", requestedAt: NOW, unreachableAt: null, backAt: null };
  // right after the request the box still answers with its old uptime
  assert.equal(boxPage.nextRestart(start, info, NOW + 5000).phase, "down");
  const away = boxPage.nextRestart(start, null, NOW + 10000);
  assert.equal(away.phase, "down");
  assert.equal(away.unreachableAt, NOW + 10000);
  assert.equal(boxPage.nextRestart(away, null, NOW + 20000).unreachableAt, NOW + 10000);
  const back = boxPage.nextRestart(away, { ...info, uptime_seconds: 60 }, NOW + 198000);
  assert.equal(back.phase, "back");
  assert.equal(boxPage.minSec(back.backAt - back.requestedAt), "3:18");
  // without an uptime the last restart tells it, without either the time away
  assert.equal(boxPage.nextRestart(away, { ...info, uptime_seconds: null, last_restart: new Date(NOW + 60000).toISOString() }, NOW + 120000).phase, "back");
  assert.equal(boxPage.nextRestart(start, { ...info, uptime_seconds: null, last_restart: null }, NOW + 5000).phase, "down");
  assert.equal(boxPage.nextRestart(away, { ...info, uptime_seconds: null, last_restart: null }, NOW + 60000).phase, "back");
  assert.equal(boxPage.nextRestart(away, null, NOW + boxPage.RESTART_GIVE_UP_MS + 1).phase, "late");
});

test("reboot asks with the list of what goes away, then calls box/reboot and starts the restart", async () => {
  const { p, calls, root } = makePanel({ "box/info": info, "box/reboot": {} }, "box");
  await p._loadBox();
  assert.match(p._html["box-view"], /FRITZ!Box 7590 AX/);
  const asked = p._interrupt("reboot");
  const dialog = root.els["#dialog"];
  assert.match(dialog.innerHTML, /Box neu starten\?/);
  assert.match(dialog.innerHTML, /<li>dieses Panel, falls Home Assistant über die Box angebunden ist<\/li>/);
  dialog.querySelector("#dlg-yes").onclick();
  await asked;
  assert.deepEqual(typesOf(calls), ["box/info", "box/history", "box/reboot"]);
  assert.deepEqual(calls[2], { type: "fritz_box_settings/box/reboot", entry_id: "e1" });
  assert.equal(p._state.boxRestart.phase, "down");
  assert.match(p._html["box-view"], /Die Box startet neu/);
  clearTimeout(p._restartTimer);
  // cancelled, nothing is sent
  const again = p._interrupt("reconnect");
  root.els["#dialog"].querySelector("#dlg-no").onclick();
  await again;
  assert.equal(calls.length, 3);
});

test("reconnect calls internet/reconnect and shows the address before and now", async () => {
  const { p, calls, root } = makePanel({ "internet/reconnect": {} }, "internet");
  const asked = p._interrupt("reconnect");
  root.els["#dialog"].querySelector("#dlg-yes").onclick();
  await asked;
  assert.deepEqual(typesOf(calls), ["internet/reconnect"]);
  // the address before and now is shown where the reconnect is: on Internet › Connection
  assert.match(p._html["internet-view"], /IPv4 vorher<\/dt><dd class="mono">203\.0\.113\.7/);
  p._state.data.internet.external_ipv4 = "203.0.113.99";
  p._renderInternet();
  assert.match(p._html["internet-view"], /Wieder verbunden\.[\s\S]*203\.0\.113\.99/);
});

// ---------- Wi-Fi ----------

const wlan = {
  networks: [
    { key: "2_4ghz", band: "2.4", ssid: "FRITZ-RM", enabled: true, bssid: "aa:bb:cc:00:00:01", standard: "802.11ax" },
    { key: "5ghz", band: "5", ssid: "FRITZ-RM", enabled: true, bssid: "aa:bb:cc:00:00:02", standard: "802.11ax" },
  ],
  guest: { enabled: true, ssid: "Gäste <i>" },
  can_write: true,
};
const SECRET = { ssid: "Gäste <i>", security: "WPA", password: "Sonnenblume-42", qr_png_base64: "QUJD" };

test("the Wi-Fi page lists the networks with a switch each and the guest access, escaped", () => {
  const html = wlanPage.renderWlan(wlan, { t, busy: new Set(), secret: null });
  assert.match(html, /role="switch" aria-checked="true" aria-label="WLAN FRITZ-RM, 2.4 GHz" data-act="wlan-switch" data-key="2_4ghz" data-on="0"/);
  assert.match(html, /data-key="5ghz"/);
  assert.match(html, /Alle Bänder haben denselben Namen/);
  assert.match(html, /aria-label="Gastzugang Gäste &lt;i&gt;" data-act="wlan-switch" data-key="guest"/);
  assert.match(html, /data-act="wlan-qr"[^>]*>QR-Code<\/button>/);
  assert.doesNotMatch(html, /<img/);
  const busy = wlanPage.renderWlan(wlan, { t, busy: new Set(["5ghz"]), secret: null });
  assert.match(busy, /class="switch busy"[^>]*data-key="5ghz"[^>]*disabled/);
  assert.match(busy, /wird geschaltet …/);
});

test("the guest card names how the network is secured and who is in it, with a button per device", () => {
  const clients = [
    { id: "a1", name: "Handy <b>", guest: true, online: true },
    { id: "a2", name: "Laptop", guest: false, online: true },
    { id: "a3", name: "Alt", guest: true, online: false },
  ];
  const guest = { ...wlan, guest: { enabled: true, ssid: "Gäste", beacon: "11iandWPA3" } };
  const html = wlanPage.renderWlan(guest, { t, busy: new Set(), secret: null, clients });
  assert.match(html, /<span>WPA2 \+ WPA3<\/span><span>1 Gerät verbunden<\/span>/);
  assert.match(html, /data-dev="a1"><span class="dot on"><\/span>Handy &lt;b&gt;/);
  assert.doesNotMatch(html, /data-dev="a2"|data-dev="a3"/);
  assert.match(wlanPage.renderWlan(guest, { t, busy: new Set(), secret: null, clients: [] }), /keine Geräte verbunden/);
  const many = Array.from({ length: 8 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, guest: true, online: true }));
  assert.match(wlanPage.renderWlan(guest, { t, busy: new Set(), secret: null, clients: many }), /\+2 weitere/);
});

test("without the right to write the switches are off, QR and password locked, and the page says why", () => {
  const html = wlanPage.renderWlan({ ...wlan, can_write: false }, { t, busy: new Set(), secret: null });
  assert.match(html, /data-key="2_4ghz"[^>]*disabled/);
  assert.match(html, /data-key="guest"[^>]*disabled/);
  assert.match(html, /Nur zur Ansicht/);
  assert.match(html, /QR-Code und Passwort brauchen das Recht/);
  assert.doesNotMatch(html, /data-act="wlan-qr"|data-act="wlan-pw"/);
});

test("the Wi-Fi page says when the box has no guest access, no Wi-Fi, or did not answer", () => {
  assert.match(wlanPage.renderWlan({ ...wlan, guest: null }, { t, busy: new Set() }), /keinen Gastzugang eingerichtet/);
  assert.match(wlanPage.renderWlan({ ...wlan, networks: [] }, { t, busy: new Set() }), /nennt kein eigenes WLAN/);
  assert.match(wlanPage.renderWlan("failed", { t, error: "UPnPError 401" }), /WLAN-Einstellungen nicht genannt[\s\S]*UPnPError 401[\s\S]*wlan-retry/);
  assert.match(wlanPage.renderWlan({ ...wlan, networks: wlan.networks.map((n) => ({ ...n, enabled: false })) }, { t, busy: new Set() }), /Kein Funknetz der Box ist an/);
});

test("a switch calls wlan/switch and takes the answer as the new list; the guest access needs no question", async () => {
  const { p, calls } = makePanel({ "wlan/list": wlan, "wlan/switch": (msg) => ({ ...wlan, guest: { ...wlan.guest, enabled: msg.enabled } }) }, "wlan");
  await p._loadWlan();
  await p._switchWlan("guest", false);
  assert.deepEqual(calls[1], { type: "fritz_box_settings/wlan/switch", entry_id: "e1", key: "guest", enabled: false });
  assert.equal(p._state.wlan.guest.enabled, false);
  assert.match(p._html["wlan-view"], /aria-checked="false"[^>]*data-key="guest"/);
  assert.match(p._html["wlan-view"], /<small><span>aus<\/span><\/small>/);
  assert.doesNotMatch(p._html["wlan-view"], /data-act="wlan-qr"/);
  assert.equal(p._state.wlanBusy.size, 0);
});

test("switching a network off asks; the last one says that the panel and the repeaters may go", async () => {
  assert.equal(wlanPage.isLastNetwork(wlan, "5ghz"), false);
  const one = { ...wlan, networks: [wlan.networks[0], { ...wlan.networks[1], enabled: false }] };
  assert.equal(wlanPage.isLastNetwork(one, "2_4ghz"), true);
  const { p, calls, root } = makePanel({ "wlan/list": one, "wlan/switch": one }, "wlan");
  await p._loadWlan();
  const asked = p._switchWlan("2_4ghz", false);
  const dialog = root.els["#dialog"];
  assert.match(dialog.innerHTML, /WLAN „FRITZ-RM“ \(2\.4 GHz\) ausschalten\?/);
  assert.match(dialog.innerHTML, /das letzte Funknetz der Box/);
  assert.match(dialog.innerHTML, /verlierst du die Verbindung zu diesem Panel/);
  dialog.querySelector("#dlg-no").onclick();
  await asked;
  assert.deepEqual(typesOf(calls), ["wlan/list"]);
  const again = p._switchWlan("2_4ghz", false);
  dialog.querySelector("#dlg-yes").onclick();
  await again;
  assert.deepEqual(calls[1], { type: "fritz_box_settings/wlan/switch", entry_id: "e1", key: "2_4ghz", enabled: false });
  // switching on asks nothing
  await p._switchWlan("5ghz", true);
  assert.deepEqual(calls[2], { type: "fritz_box_settings/wlan/switch", entry_id: "e1", key: "5ghz", enabled: true });
});

test("the QR code and the password are only read on request, shown in a dialog, masked, and dropped when the page is left", async () => {
  const { p, calls, root } = makePanel({ "wlan/list": wlan, "wlan/guest/secret": SECRET }, "wlan");
  await p._loadWlan();
  assert.ok(!typesOf(calls).includes("wlan/guest/secret"));
  await p._onWlanClick({ act: "wlan-qr" });
  assert.deepEqual(typesOf(calls), ["wlan/list", "wlan/guest/secret"]);
  const dialog = root.els["#dialog"];
  const body = () => dialog.querySelector(".dlg-body").innerHTML;
  assert.match(dialog.innerHTML, /Mit Gäste &lt;i&gt; verbinden/);
  assert.match(body(), /<img src="data:image\/png;base64,QUJD" alt="QR-Code zum Verbinden mit Gäste &lt;i&gt;"/);
  assert.doesNotMatch(body(), /Sonnenblume/);
  assert.match(body(), /id="w-pw" aria-label="Passwort">••••••••••••/);
  assert.match(body(), /data-act="wlan-reveal"[^>]*aria-pressed="false" aria-controls="w-pw"/);
  // the page itself carries neither the code nor the password
  assert.doesNotMatch(p._html["wlan-view"], /<img|Sonnenblume|base64/);
  await p._onWlanClick({ act: "wlan-reveal" });
  assert.match(qrPage(p), /Sonnenblume-42/);
  // leaving the page forgets it, in the state and in the dialog
  globalThis.location = { hash: "#/box" };
  p._onHash();
  assert.equal(p._state.wlanSecret, null);
  assert.equal(p._state.wlanReveal, false);
  clearTimeout(p._secretTimer);
});

function qrPage(p) {
  return wlanPage.qrContent(p._state.wlanSecret, p._state.wlanReveal, t.wlan.guest);
}

test("closing the QR dialog forgets the password; without the right the box refuses it", async () => {
  const { p, root } = makePanel({ "wlan/list": wlan, "wlan/guest/secret": SECRET }, "wlan");
  await p._loadWlan();
  await p._onWlanClick({ act: "wlan-qr" });
  assert.ok(p._state.wlanSecret);
  root.els["#dialog"].querySelector("#dlg-no").onclick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(p._state.wlanSecret, null);
  const refused = makePanel({ "wlan/list": wlan, "wlan/guest/secret": Object.assign(new Error("No right"), { code: "unauthorized" }) }, "wlan");
  await refused.p._loadWlan();
  await refused.p._onWlanClick({ act: "wlan-qr" });
  assert.equal(refused.p._state.wlanSecret, null);
  assert.match(refused.root.els["#toast"].textContent, /brauchen das Recht/);
});

test("the password rules are those of WPA, and a generated password keeps them", () => {
  const ok = (p, q) => wlanPage.passwordRules(p, q).map((r) => [r.key, r.ok]);
  assert.deepEqual(ok("", ""), [["ruleLength", null], ["ruleAscii", null], ["ruleSpace", null], ["ruleSame", null]]);
  assert.deepEqual(ok("short", "short"), [["ruleLength", false], ["ruleAscii", true], ["ruleSpace", true], ["ruleSame", true]]);
  assert.equal(wlanPage.passwordOk("Grüne-Wiese-12", "Grüne-Wiese-12"), false);
  assert.equal(wlanPage.passwordOk(" leading-space", " leading-space"), false);
  assert.equal(wlanPage.passwordOk("x".repeat(64), "x".repeat(64)), false);
  assert.equal(wlanPage.passwordOk("Sonnenblume-42", "Sonnenblume-43"), false);
  assert.equal(wlanPage.passwordOk("Sonnenblume-42", "Sonnenblume-42"), true);
  const made = wlanPage.randomPassword();
  assert.match(made, /^[a-zA-Z2-9]{4}(-[a-zA-Z2-9]{4}){3}$/);
  assert.doesNotMatch(made, /[01lIO]/);
  assert.equal(wlanPage.passwordOk(made, made), true);
});

test("the password dialog checks while typing, sends only a valid password and empties its fields", async () => {
  const root = fakeRoot();
  const sent = [];
  const asked = dialogs.openPasswordDialog(root, t, {
    title: t.wlan.pw.title,
    lead: "Für Gäste",
    warn: t.wlan.pw.kick,
    rules: wlanPage.passwordRules,
    generate: () => "abcd-EFGH-2345-wxyz",
    submit: async (password) => {
      sent.push(password);
    },
  });
  const dialog = root.els["#dialog"];
  assert.match(dialog.innerHTML, /id="dlg-pw1" type="password" autocomplete="new-password" spellcheck="false" autocapitalize="off"[^>]* aria-describedby="dlg-rules"/);
  assert.match(dialog.innerHTML, /id="dlg-show" aria-pressed="false" aria-controls="dlg-pw1 dlg-pw2"/);
  assert.doesNotMatch(dialog.innerHTML, /value=/);
  const pw1 = dialog.querySelector("#dlg-pw1");
  const pw2 = dialog.querySelector("#dlg-pw2");
  const yes = dialog.querySelector("#dlg-yes");
  pw1.value = "kurz";
  pw1.oninput();
  assert.equal(yes.disabled, true);
  assert.match(dialog.querySelector("#dlg-rules").innerHTML, /<li class="bad">8 bis 63 Zeichen/);
  pw2.value = "kurz";
  pw2.oninput();
  assert.equal(yes.disabled, true);
  dialog.querySelector("#dlg-gen").onclick();
  assert.equal(pw1.value, "abcd-EFGH-2345-wxyz");
  assert.equal(yes.disabled, false);
  await yes.onclick();
  assert.equal(await asked, true);
  assert.deepEqual(sent, ["abcd-EFGH-2345-wxyz"]);
  assert.equal(pw1.value, "");
  assert.equal(pw2.value, "");
});

test("Enter in a password field sends once the rules are met, and does nothing before", async () => {
  const root = fakeRoot();
  const keys = [];
  const saved = globalThis.document;
  globalThis.document = { addEventListener: (type, fn) => keys.push(fn), removeEventListener() {} };
  const sent = [];
  let asked;
  try {
    asked = dialogs.openPasswordDialog(root, t, {
      title: "t",
      rules: wlanPage.passwordRules,
      generate: () => "x",
      submit: async (password) => {
        sent.push(password);
      },
    });
  } finally {
    globalThis.document = saved;
  }
  const dialog = root.els["#dialog"];
  const pw1 = dialog.querySelector("#dlg-pw1");
  const pw2 = dialog.querySelector("#dlg-pw2");
  const yes = dialog.querySelector("#dlg-yes");
  yes.click = () => yes.onclick();
  const enter = () => {
    let prevented = false;
    keys[0]({ key: "Enter", preventDefault: () => (prevented = true) });
    return prevented;
  };
  root.activeElement = pw2;
  pw1.value = "kurz";
  pw2.value = "kurz";
  pw1.oninput();
  assert.equal(enter(), true);
  assert.deepEqual(sent, []);
  pw1.value = pw2.value = "Sonnenblume-42";
  pw1.oninput();
  enter();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(sent, ["Sonnenblume-42"]);
  assert.equal(await asked, true);
});

test("a new guest password goes to wlan/guest/password and the QR code is dropped", async () => {
  const { p, calls, root } = makePanel({ "wlan/list": wlan, "wlan/guest/secret": SECRET, "wlan/guest/password": { password: "x" } }, "wlan");
  await p._loadWlan();
  await p._onWlanClick({ act: "wlan-qr" });
  const changing = p._changeGuestPassword();
  const dialog = root.els["#dialog"];
  dialog.querySelector("#dlg-pw1").value = "Neues-Passwort-7";
  dialog.querySelector("#dlg-pw2").value = "Neues-Passwort-7";
  dialog.querySelector("#dlg-pw1").oninput();
  await dialog.querySelector("#dlg-yes").onclick();
  await changing;
  assert.deepEqual(calls.at(-1), { type: "fritz_box_settings/wlan/guest/password", entry_id: "e1", password: "Neues-Passwort-7" });
  assert.equal(p._state.wlanSecret, null);
  assert.doesNotMatch(JSON.stringify(p._state, (k, v) => (v instanceof Set ? [...v] : v)), /Neues-Passwort|Sonnenblume/);
});

// ---------- switching over ----------

const scan = {
  core: { entry_id: "core1", title: "FRITZ!Box 7590 AX", state: "loaded", same_box: true },
  rows: [
    { core_entity_id: "sensor.fritz_cpu", core_name: "CPU-Temperatur", group: "box", status: "migrate", reason: "", target_entity_id: "sensor.fritz_network_cpu_temperature", notes: ["approximate"], used_by: ["automation.too_hot"] },
    { core_entity_id: "switch.fritz_guest", core_name: "Gast <b>", group: "box", status: "conflict", reason: "claimed_twice", target_entity_id: "switch.fritz_network_guest_wifi", notes: [], used_by: [] },
    { core_entity_id: "button.fritz_cleanup", core_name: "Bereinigen", group: "box", status: "none", reason: "not_covered", target_entity_id: null, notes: [], used_by: [] },
    { core_entity_id: "device_tracker.tab", core_name: "Galaxy Tab", group: "client", status: "skip", reason: "not_made_here", target_entity_id: null, notes: [], used_by: [] },
  ],
  token: "abc",
};

test("the preview counts the results, groups the rows and names the reasons; taking over is offered", () => {
  assert.deepEqual(migratePage.migrateCounts(scan.rows), { all: 4, migrate: 1, conflict: 1, none: 1, skip: 1 });
  const html = migratePage.renderMigrate(scan, { t, filter: "all" });
  assert.match(html, /Von FRITZ!Box Tools umsteigen/);
  assert.match(html, /Bis du bestätigst, wird nichts geändert/);
  assert.match(html, /data-act="mig-run"[^>]*>Einstellungen übernehmen …/);
  assert.doesNotMatch(html, /data-act="mig-undo"/);
  // nothing to take over: no button; once done: the way back instead
  assert.doesNotMatch(migratePage.renderMigrate({ ...scan, rows: scan.rows.filter((r) => r.status !== "migrate") }, { t, filter: "all" }), /data-act="mig-run"/);
  const done = migratePage.renderMigrate({ ...scan, done: { time: "2026-11-19T10:00:00+00:00", count: 7 } }, { t, filter: "all" });
  assert.match(done, /Übernommen: 7 Entitäten/);
  assert.match(done, /data-act="mig-undo"[^>]*>Rückgängig …/);
  assert.doesNotMatch(done, /data-act="mig-run"/);
  assert.match(html, /<div class="tile ok"><span class="label">Übernehmen<\/span><b>1<\/b>/);
  assert.match(html, /<div class="tile bad"><span class="label">Konflikte<\/span><b>1<\/b>/);
  assert.match(html, /data-f="all"[^>]*aria-pressed="true">Alle<b>4<\/b>/);
  assert.match(html, /<span>Box<\/span><span>3<\/span>[\s\S]*<span>Netzwerkgeräte<\/span><span>1<\/span>/);
  assert.match(html, /sensor\.fritz_network_cpu_temperature<\/b><span class="mono">ist die neue ID/);
  assert.match(html, /Ungefähres Gegenstück[\s\S]*In 1 Automationen benutzt: automation\.too_hot/);
  assert.match(html, /Zwei Entitäten von FRITZ!Box Tools passen/);
  assert.match(html, /Gast &lt;b&gt;/);
  assert.match(html, /Dafür gibt es hier keine Entität/);
  assert.match(html, /nicht eingebunden \(Verwalten › Einbinden\)/);
  const conflicts = migratePage.renderMigrate(scan, { t, filter: "conflict" });
  assert.match(conflicts, /switch\.fritz_guest/);
  assert.doesNotMatch(conflicts, /sensor\.fritz_cpu|Netzwerkgeräte/);
});

test("what could not be carried over is listed under the note of what was, with the reason", () => {
  const done = { ...scan, done: { time: "2026-11-19T10:00:00+00:00", count: 6 } };
  const failed = [{ entity_id: "sensor.a", reason: "changed" }, { entity_id: "sensor.<b>", reason: "error" }];
  const html = migratePage.renderMigrate(done, { t, filter: "all", failed });
  assert.match(html, /Übernommen: 6 Entitäten[\s\S]*2 ließen sich nicht übernehmen/);
  assert.match(html, /sensor\.a<\/span> <span>seit dem Lesen der Liste geändert/);
  assert.match(html, /sensor\.&lt;b&gt;<\/span> <span>Home Assistant hat die Änderung abgelehnt/);
  assert.doesNotMatch(html, /sensor\.<b>/);
  assert.doesNotMatch(migratePage.renderMigrate(done, { t, filter: "all", failed: [] }), /ließen sich nicht übernehmen/);
  assert.doesNotMatch(migratePage.renderMigrate(scan, { t, filter: "all", failed }), /ließen sich nicht übernehmen/);
});

test("the preview says when it is read, failed, or FRITZ!Box Tools is missing or for another box", () => {
  assert.match(migratePage.renderMigrate(null, { t }), /aria-busy="true"/);
  assert.match(migratePage.renderMigrate("failed", { t }), /ließen sich nicht lesen[\s\S]*mig-rescan/);
  assert.match(migratePage.renderMigrate({ core: null, rows: [], token: "" }, { t }), /nicht eingerichtet/);
  assert.match(migratePage.renderMigrate({ ...scan, core: { ...scan.core, same_box: false, title: "Ferienhaus" } }, { t }), /für eine andere Box[\s\S]*„Ferienhaus“/);
});

test("the note above the pages shows for the same box, not on the page itself, and Later hides it for 30 days", () => {
  const banner = migratePage.renderBanner(scan, { t, hidden: false, tab: "net" });
  assert.match(banner, /class="banner " role="region" aria-label="Hinweis"/);
  assert.match(banner, /FRITZ!Box Tools fragt dieselbe Box ab/);
  assert.match(banner, /data-act="mig-open"[^>]*>Umsteigen …/);
  assert.match(migratePage.renderBanner({ ...scan, core: { ...scan.core, state: "not_loaded" } }, { t, tab: "net" }), /banner info[\s\S]*Ansehen/);
  assert.equal(migratePage.renderBanner(scan, { t, hidden: false, tab: "migrate" }), "");
  assert.equal(migratePage.renderBanner(scan, { t, hidden: true, tab: "net" }), "");
  assert.equal(migratePage.renderBanner({ ...scan, core: { ...scan.core, same_box: false } }, { t, tab: "net" }), "");
  assert.equal(migratePage.renderBanner({ core: null, rows: [] }, { t, tab: "net" }), "");

  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.equal(migratePage.bannerHidden("core1", NOW, storage), false);
  assert.equal(migratePage.hideBanner("core1", NOW, storage), true);
  assert.equal(migratePage.bannerHidden("core1", NOW + 29 * 86400000, storage), true);
  assert.equal(migratePage.bannerHidden("core1", NOW + 31 * 86400000, storage), false);
  assert.equal(migratePage.bannerHidden("other", NOW, storage), false);
  // a browser that refuses the storage: no note hidden, no error
  const broken = { getItem() { throw new Error("denied"); }, setItem() { throw new Error("denied"); } };
  assert.equal(migratePage.bannerHidden("core1", NOW, broken), false);
  assert.equal(migratePage.hideBanner("core1", NOW, broken), false);
});

test("the panel asks migrate/scan, shows the note, and Later takes it away", async () => {
  const { p, calls } = makePanel({ "migrate/scan": scan }, "net");
  p._state.view = "list";
  await p._loadMigrate({ quiet: true });
  assert.deepEqual(calls[0], { type: "fritz_box_settings/migrate/scan", entry_id: "e1" });
  assert.match(p._html.migbanner, /FRITZ!Box Tools fragt dieselbe Box ab/);
  assert.deepEqual(panel.pagesOf("devices", p._state), ["filter", "cleanup", "migrate", "look"]);
  p._onMigrateClick({ act: "mig-later" });
  assert.equal(p._state.migrateHidden, true);
  assert.equal(p._html.migbanner, "");
});

test("a failing scan leaves no note and no page to switch over", async () => {
  const { p } = makePanel({ "migrate/scan": Object.assign(new Error("Unknown command."), { code: "unknown_command" }) }, "filter");
  await p._loadMigrate({ quiet: true });
  assert.equal(p._state.migrate, null);
  assert.deepEqual(panel.pagesOf("devices", p._state), ["filter", "cleanup", "look"]);
  await p._loadMigrate();
  assert.equal(p._state.migrate, "failed");
});

test("all new texts exist in both languages", () => {
  for (const key of ["boxPage", "wlan", "migrate"]) assert.ok(en[key] && t[key]);
  assert.equal(en.tabs.wlan, "Wi-Fi");
  assert.equal(t.tabs.migrate, "Umsteigen");
  assert.equal(en.boxPage.actions.rebootList.length, t.boxPage.actions.rebootList.length);
});

// ---------- another box is chosen ----------

test("an answer that comes after another box was chosen is dropped, and nothing of the old box stays", async () => {
  let release;
  const slow = new Promise((resolve) => (release = resolve));
  const { p, calls } = makePanel({ "history/summary": () => slow, "address/overview": { network: null, own: null } });
  p._subscribe = async () => false;
  p._update = () => {};
  p._state.history = { "aa:bb": { online: [1] } };
  p._state.addr.status = "ready";
  p._historyAt = 0;

  const reading = p._maybeLoadHistory();
  assert.equal(p._historyBusy, true);
  await p._switchBox("e2");

  // the state of the old box is gone, and the new box is read at once
  assert.equal(p._state.history, null);
  assert.equal(p._state.addr.status, "loading");
  assert.equal(p._historyBusy, false);
  assert.equal(p._historyAt, null);

  // the old answer arrives late: it must not land in the new box
  release({ devices: { "old:mac": { online: [1] } }, traffic: { "old:mac": [1] } });
  await Promise.race([reading, new Promise((r) => setTimeout(r, 20))]);
  assert.equal(p._state.history, null);
  assert.equal(p._state.traffic, null);

  // the new box asks with its own id
  p._historyBusy = false;
  p._hass.callWS = async (msg) => {
    calls.push(msg);
    return { devices: { "new:mac": { online: [1] } }, traffic: {} };
  };
  await p._maybeLoadHistory();
  assert.deepEqual(Object.keys(p._state.history), ["new:mac"]);
  assert.equal(calls.at(-1).entry_id, "e2");
});

test("another box starts without the capture device and the busy marks of the old one", async () => {
  const { p, calls } = makePanel({ "capture/start": { interfaces: [] } }, "capture");
  p._subscribe = async () => false;
  p._update = () => {};
  p._state.captureForm = { ...p._state.captureForm, mac: "aa:bb" };
  p._state.routesAdding = true;
  p._state.captureDetecting = true;
  p._state.vpnBusy = new Set(["k"]);
  p._overviewBusy = true;

  await p._switchBox("e2");

  assert.equal(p._state.captureForm.mac, "");
  assert.equal(p._state.routesAdding, false);
  assert.equal(p._state.captureDetecting, false);
  assert.equal(p._state.vpnBusy.size, 0);
  assert.equal(p._overviewBusy, false);

  // a device the box does not list is not sent as the filter of a capture
  p._state.data = { clients: [{ mac: "cc:dd" }] };
  p._state.captureForm.mac = "aa:bb";
  await p._onCapture({ act: "cap-start" });
  clearTimeout(p._captureTimer);
  assert.equal("mac" in calls.find((c) => c.type.endsWith("capture/start")), false);
});

test("a subscription of the old box that arrives late is ended and shows nothing", async () => {
  const { p } = makePanel({}, "net");
  p._update = () => {};
  p._maybeLoadHistory = () => {};
  p._maybeLoadBoxSpark = () => {};
  const subs = [];
  p._hass.connection = {
    subscribeMessage: (callback, message) =>
      new Promise((resolve) => {
        const sub = { callback, entry: message.entry_id, ended: false };
        sub.answer = () => resolve(() => (sub.ended = true));
        subs.push(sub);
      }),
  };
  const first = p._subscribe();
  p._entryId = "e2";
  const second = p._subscribe();
  subs[1].answer();
  subs[0].answer();
  await Promise.all([first, second]);
  subs[0].callback({ entry_id: "e1", clients: [] });

  assert.equal(subs[0].ended, true);
  assert.equal(subs[1].ended, false);
  assert.notEqual(p._state.data?.entry_id, "e1");
  p._stop();
  assert.equal(subs[1].ended, true);
});

test("reading the devices again says so when the box does not answer", async () => {
  const { p, calls } = makePanel({ refresh: { ok: false } }, "overview");
  p._renderOverview = () => {};
  let read = false;
  p._loadOverview = async () => (read = true);

  await p._rescan();

  assert.equal(calls.length, 1);
  assert.equal(read, false);
});

test("the notes of an address page that is not read yet are not sent to a box", async () => {
  const { p, calls } = makePanel({});
  p._state.addr.status = "loading";
  p._state.addr.own = null;
  await p._saveOwn();
  assert.deepEqual(calls, []);
});

// ---------- keyboard on the tab lists ----------

test("the arrows step around a tab list, Home and End go to its ends, other keys do nothing", () => {
  const tabs = ["net", "internet", "box"];
  assert.equal(panel.tabKeyTarget(tabs, "net", "ArrowRight"), "internet");
  assert.equal(panel.tabKeyTarget(tabs, "box", "ArrowRight"), "net");
  assert.equal(panel.tabKeyTarget(tabs, "net", "ArrowLeft"), "box");
  assert.equal(panel.tabKeyTarget(tabs, "internet", "Home"), "net");
  assert.equal(panel.tabKeyTarget(tabs, "internet", "End"), "box");
  assert.equal(panel.tabKeyTarget(tabs, "net", "Enter"), null);
  assert.equal(panel.tabKeyTarget([], "net", "ArrowRight"), null);
});

test("only the open tab is in the tab order, the others are reached with the arrows", () => {
  const nav = panel.renderNav({ tab: "wlan", data: {} }, t);
  assert.equal([...nav.matchAll(/<button role="tab" tabindex="0"/g)].length, 1);
  assert.match(nav, /tabindex="0" data-tab="net" aria-selected="true"/);
  assert.match(nav, /tabindex="-1" data-tab="internet" aria-selected="false"/);
  const sub = panel.renderSubTabs("wlan", t, { data: {} });
  assert.match(sub, /tabindex="0" data-tab="wlan"/);
  assert.match(sub, /tabindex="-1" data-tab="addresses"/);
});

test("an arrow on a tab moves the focus to the next one", () => {
  const { p } = makePanel({}, "net");
  const mk = (name) => ({ name, focus() { focused = name; }, getAttribute: () => "tab" });
  let focused = null;
  const buttons = [mk("a"), mk("b"), mk("c")];
  const list = { querySelectorAll: () => buttons };
  for (const b of buttons) b.closest = () => list;
  let prevented = false;
  p._onKey({ key: "ArrowRight", target: buttons[0], preventDefault: () => (prevented = true) });
  assert.equal(focused, "b");
  assert.equal(prevented, true);
});

test("/ searches the devices from every page: it opens the list and puts the focus in its search", () => {
  const before = globalThis.location;
  globalThis.location = { hash: "#/box", replace() {} };
  try {
    const { p, root } = makePanel({}, "box");
    let focused = false;
    root.querySelector("#q").focus = () => (focused = true);
    let prevented = false;
    const body = { tagName: "BODY", getAttribute: () => null, classList: { contains: () => false } };
    p._onKey({ key: "/", target: body, preventDefault: () => (prevented = true) });
    assert.equal(prevented, true);
    assert.equal(globalThis.location.hash, "#/net");
    p._onHash();
    assert.equal(p._state.tab, "net");
    assert.equal(focused, true);
    // typing a "/" into a field stays a "/"
    prevented = false;
    p._onKey({ key: "/", target: { ...body, tagName: "INPUT" }, preventDefault: () => (prevented = true) });
    assert.equal(prevented, false);
  } finally {
    globalThis.location = before;
  }
});

// ---------- the "more" menu of a device ----------

test("the more menu of a device is as wide as its items, not as its 40 px button", async () => {
  const styles = await import(`${base}panel-styles.js`);
  const css = Object.values(styles).find((v) => typeof v === "string" && v.includes(".moremenu"));
  assert.ok(css);
  // .fmenu caps its width at 100% of the anchor; the anchor is the button, so the cap is lifted
  assert.match(css, /\.moremenu \.fmenu \{[^}]*width: 240px; max-width: min\(240px, calc\(100vw - 32px\)\)/);
});

// ---------- the width the bar at the bottom follows ----------

test("the bar at the bottom follows the width of the panel, not of the window", async () => {
  const styles = await import(`${base}panel-styles.js`);
  const css = Object.values(styles).find((v) => typeof v === "string" && v.includes("#bnav"));
  assert.ok(css);
  // no media query of the window decides about the bars any more
  assert.doesNotMatch(css, /@media[^{]*\{\s*#nav/);
  assert.match(css, /:host\(\[compact\]\) #nav \{ display: none; \}/);
  assert.match(css, /:host\(\[compact\]\) #bnav \{ display: flex/);

  const { p } = makePanel({}, "net");
  const flags = [];
  p.toggleAttribute = (name, on) => flags.push([name, on]);
  for (const width of [1200, panel.COMPACT_WIDTH, panel.COMPACT_WIDTH + 1, 0]) {
    Object.defineProperty(p, "clientWidth", { value: width, configurable: true });
    p._syncCompact();
  }
  assert.deepEqual(flags, [["compact", false], ["compact", true], ["compact", false], ["compact", false]]);
});

// ---------- keyboard on the charts ----------

test("a key moves along the points of a chart, not past its ends", async () => {
  const { plotKeyTarget, plotAttrs } = await import(`${base}shared.js`);
  assert.equal(plotKeyTarget(10, 4, "ArrowRight"), 5);
  assert.equal(plotKeyTarget(10, 4, "ArrowLeft"), 3);
  assert.equal(plotKeyTarget(10, 9, "ArrowRight"), 9);
  assert.equal(plotKeyTarget(10, 0, "ArrowLeft"), 0);
  assert.equal(plotKeyTarget(10, 4, "Home"), 0);
  assert.equal(plotKeyTarget(10, 4, "End"), 9);
  assert.equal(plotKeyTarget(100, 50, "PageUp"), 60);
  assert.equal(plotKeyTarget(10, 4, "a"), null);
  assert.equal(plotKeyTarget(0, 0, "Home"), null);
  assert.match(plotAttrs('Speed "now"'), /role="slider" tabindex="0" aria-orientation="horizontal" aria-label="Speed &quot;now&quot;"/);
});

test("every chart of the pages is drawn with the attributes for the keyboard", async () => {
  const { readFileSync } = await import("node:fs");
  for (const file of ["panel-internet.js", "panel-device.js"]) {
    const source = readFileSync(new URL(`${base}${file}`, import.meta.url), "utf8");
    const plots = source.match(/class="plot"/g) ?? [];
    assert.ok(plots.length > 0, file);
    assert.equal((source.match(/class="plot" \$\{plotAttrs\(/g) ?? []).length, plots.length, file);
  }
});

test("a key on a chart shows the point and tells it to a screen reader", () => {
  const { p } = makePanel({}, "net");
  const attrs = {};
  const tip = { hidden: true, style: {}, offsetWidth: 40, textContent: "" };
  const cursor = { hidden: true, style: {} };
  const plot = {
    dataset: { pts: JSON.stringify([[1000, 10], [1060, 20], [1120, 30]]), unit: "dBm", range: "day" },
    classList: { contains: (c) => c === "plot" },
    getAttribute: (n) => (n === "role" ? "slider" : null),
    setAttribute: (n, v) => (attrs[n] = v),
    getBoundingClientRect: () => ({ width: 300, left: 0 }),
    querySelector: (s) => (s === ".tip" ? tip : cursor),
  };
  let prevented = 0;
  const key = (k) => p._onKey({ key: k, target: plot, preventDefault: () => prevented++ });
  key("ArrowLeft"); // the first key starts at the latest point
  assert.equal(attrs["aria-valuenow"], "1");
  assert.match(attrs["aria-valuetext"], /20 dBm/);
  assert.equal(tip.hidden, false);
  key("Home");
  assert.equal(attrs["aria-valuenow"], "0");
  key("End");
  assert.equal(attrs["aria-valuenow"], "2");
  assert.equal(prevented, 3);
  key("x");
  assert.equal(prevented, 3);
});

// ---------- removing a device from the list ----------

const offline = { mac: "02", id: "000000000002", name: "old", online: false, last_online: "2026-11-01T00:00:00Z", actions: {} };

test("an online device is not removed: the row says so and nothing is sent", async () => {
  const { p, calls, root } = makePanel({});
  await p._removeDevice({ ...offline, online: true });
  assert.deepEqual(calls, []);
  assert.equal(root.els["#toast"].textContent, t.removeOnline);
});

test("removing an offline device asks first and hides it only after the yes", async () => {
  const { p, calls, root } = makePanel({ "devices/box_state": { state: "ok" }, "devices/hide": { refused: [] } });
  const done = p._removeDevice(offline);
  const dialog = root.els["#dialog"];
  assert.match(dialog.innerHTML, /<li>old<\/li>/);
  assert.deepEqual(calls.map((c) => c.type), ["fritz_box_settings/devices/box_state"]);
  dialog.querySelector("#dlg-yes").onclick();
  await done;
  assert.deepEqual(calls.slice(1).map((c) => [c.type, c.macs]), [["fritz_box_settings/devices/hide", ["02"]]]);
  assert.equal(root.els["#toast"].textContent, t.toastRemoved);
});

test("a cancelled removal sends nothing, and a refusal of the box is told", async () => {
  const cancelled = makePanel({});
  const first = cancelled.p._removeDevice(offline);
  cancelled.root.els["#dialog"].querySelector("#dlg-no").onclick();
  await first;
  assert.deepEqual(cancelled.calls.map((c) => c.type), ["fritz_box_settings/devices/box_state"]);

  const refused = makePanel({ "devices/hide": { refused: ["02"] } });
  const second = refused.p._removeDevice(offline);
  refused.root.els["#dialog"].querySelector("#dlg-yes").onclick();
  await second;
  assert.match(refused.root.els["#toast"].textContent, /1/);
  assert.notEqual(refused.root.els["#toast"].textContent, t.toastRemoved);
});

test("the deletion in the box is locked until the box allows it", async () => {
  for (const [state, enabled] of [["ok", true], ["locked", false], ["nonsense", false]]) {
    const { p, root } = makePanel({ "devices/box_state": { state } });
    const done = p._removeDevice(offline);
    const dialog = root.els["#dialog"];
    const box = dialog.querySelector("#dlg-opt");
    assert.equal(box.disabled, true);
    await new Promise((r) => setTimeout(r));
    assert.equal(box.disabled, !enabled, state);
    assert.equal(dialog.querySelector("#dlg-opt-hint").textContent, t.boxDelete.state[state] ?? t.boxDelete.state.failed);
    dialog.querySelector("#dlg-no").onclick();
    await done;
  }
});

test("a ticked option deletes in the box instead of hiding, and tells what the box did", async () => {
  for (const result of ["deleted", "refused"]) {
    const { p, calls, root } = makePanel({ "devices/box_state": { state: "ok" }, "devices/box_delete": { result } });
    const done = p._removeDevice(offline);
    const dialog = root.els["#dialog"];
    await new Promise((r) => setTimeout(r));
    const box = dialog.querySelector("#dlg-opt");
    box.checked = true;
    box.onchange();
    assert.equal(dialog.querySelector("#dlg-body").textContent, t.boxDelete.body);
    assert.equal(dialog.querySelector("#dlg-yes").textContent, t.boxDelete.ok);
    dialog.querySelector("#dlg-yes").onclick();
    await done;
    assert.deepEqual(calls.map((c) => c.type.split("/").pop()), ["box_state", "box_delete"]);
    assert.equal(root.els["#toast"].textContent, result === "deleted" ? t.boxDelete.done : t.boxDelete.result.refused);
  }
});

test("the box page shows the CPU load and the RAM use, and says where the box tells none", () => {
  const html = boxPage.renderBoxPage(info, boxCtx());
  assert.match(html, /CPU-Auslastung<\/span><b>24 %<\/b>/);
  assert.match(html, /RAM-Auslastung<\/span><b>37 %<\/b>/);
  const none = boxPage.renderBoxPage({ ...info, cpu_load: null, ram_usage: null }, boxCtx());
  assert.match(none, /RAM-Auslastung<\/span><b class="na">nicht gemeldet<\/b><small>Diese Box nennt weder Auslastung noch RAM\.<\/small>/);
});

// ---------- box: course of load, temperature and RAM ----------

const historyImport = await import(`${base}panel-box-history.js`);
const HOUR = 3600;
const points = (n, step, fn) => Array.from({ length: n }, (_, i) => [1_800_000_000 - (n - 1 - i) * step, ...fn(i)]);
const day = { range: "day", step: 360, enabled: false, interval: 300, since: null, points: points(240, 360, (i) => [10 + (i % 7), 70 + (i % 3), 37]) };

test("the box page shows three charts in the order of the tiles, with the span switch and the recording switch", () => {
  const html = boxPage.renderBoxPage(info, boxCtx({ history: day, historyRange: "day" }));
  const labels = [...html.matchAll(/<section class="card pad bhm hm-(\w+)">/g)].map((m) => m[1]);
  assert.deepEqual(labels, ["cpu", "temp", "ram"]);
  assert.match(html, /data-act="box-history-range" data-range="day" aria-pressed="true">Tag/);
  assert.match(html, /data-act="box-history-range" data-range="month" aria-pressed="false">Monat/);
  assert.match(html, /role="switch" aria-checked="false"[^>]*data-act="box-history-switch"[^>]*data-on="1"/);
  assert.match(html, /Aufzeichnung aus/);
  assert.match(html, /class="plot" role="slider"[^>]*data-mode="time" data-unit="°C" data-range="day"/);
  assert.match(html, /<div class="bhstats"><span>Min <b>10 %<\/b>/);
  // the tiles: load, temperature, RAM in the second row
  const tiles = [...html.matchAll(/<span class="label">([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(tiles.slice(tiles.indexOf("FRITZ!OS"), tiles.indexOf("FRITZ!OS") + 4), ["FRITZ!OS", "CPU-Auslastung", "CPU-Temperatur", "RAM-Auslastung"]);
});

test("a week without a recording says how to start it; with one it says since when", () => {
  const empty = { range: "week", step: 1800, enabled: false, interval: 300, since: null, points: points(336, 1800, () => [null, null, null]) };
  assert.match(boxPage.renderBoxPage(info, boxCtx({ history: empty, historyRange: "week" })), /Schalte die Aufzeichnung ein/);
  const running = { ...empty, enabled: true, since: 1_799_000_000, points: points(336, 1800, (i) => (i > 300 ? [12, 72, 37] : [null, null, null])) };
  const html = boxPage.renderBoxPage(info, boxCtx({ history: running, historyRange: "week" }));
  assert.match(html, /Aufzeichnung seit /);
  assert.match(html, /Aufzeichnung an · alle 5 Min\./);
  assert.match(html, /data-range="week"/);
});

test("the chart pieces: an axis that widens, a summary without gaps, one path per run of values", () => {
  const temp = historyImport.HISTORY_METRICS[1];
  assert.deepEqual(historyImport.historyAxis(temp, [70, 72]), { lo: 60, hi: 90 });
  assert.deepEqual(historyImport.historyAxis(temp, [55, 96]), { lo: 50, hi: 100 });
  assert.deepEqual(historyImport.historySummary([null, 10, 20, null, 30]), { min: 10, avg: 20, max: 30, last: 30 });
  assert.deepEqual(historyImport.historySummary([null]), { min: null, avg: null, max: null, last: null });
  const paths = historyImport.historyPaths([null, 50, 60, null, 70], { lo: 0, hi: 100 });
  assert.equal(paths.line.split("M").length - 1, 2);
  assert.equal(paths.area.split("M").length - 1, 2);
  assert.equal(historyImport.historyPaths([null, null], { lo: 0, hi: 100 }).line, "");
});

test("the history is loaded after the box, a span change loads it again, the switch sends and reloads", async () => {
  const { p, calls } = makePanel({ "box/info": info, "box/history": (msg) => ({ ...day, range: msg.range }), "box/history/switch": {} }, "box");
  await p._loadBox();
  await Promise.resolve();
  assert.equal(p._state.boxHistory.range, "day");

  await p._onBoxClick("box-history-range", { range: "week" });
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(p._state.boxHistoryRange, "week");
  assert.equal(p._state.boxHistory.range, "week");
  assert.deepEqual(calls.filter((c) => c.type.endsWith("box/history")).map((c) => c.range), ["day", "week"]);

  await p._onBoxClick("box-history-switch", { on: "1" });
  assert.deepEqual(typesOf(calls).slice(-2), ["box/history/switch", "box/history"]);
  assert.equal(calls.find((c) => c.type.endsWith("history/switch")).enabled, true);

  // an answer for a span that is no longer chosen is dropped
  await p._onBoxClick("box-history-range", { range: "bogus" });
  assert.equal(p._state.boxHistoryRange, "week");
});

test("a failing history says so and the rest of the page stays", async () => {
  const { p } = makePanel({ "box/info": info, "box/history": new Error("no") }, "box");
  await p._loadBox();
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(p._state.boxHistory, "failed");
  assert.match(p._html["box-view"], /Der Verlauf konnte nicht gelesen werden/);
  assert.match(p._html["box-view"], /FRITZ!Box 7590 AX/);
});

// ---------- the pages that came from the diagnosis, the shared cards ----------

test("the connection test, the log and the capture are pages of the box, each read when it opens", async () => {
  const { p, calls } = makePanel({ "diagnose/latency": { enabled: false, interval: 300, steps: [], samples: [] }, "diagnose/log": { events: [] }, "capture/status": { interfaces: [], files: [], limits: {}, job: null, url: "/x/" } }, "check");
  p._enterTab();
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(typesOf(calls), ["diagnose/latency"]);
  assert.match(p._html["check-view"], /<h1 id="dtitle" tabindex="-1" class="sr">Verbindungstest<\/h1>/);
  assert.match(p._html["check-view"], /data-act="check-run"/);
  p._state.tab = "log";
  p._enterTab();
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(typesOf(calls), ["diagnose/latency", "diagnose/log"]);
  assert.match(p._html["log-view"], /<h1 id="dtitle" tabindex="-1" class="sr">Protokoll<\/h1>/);
  p._state.tab = "capture";
  p._enterTab();
  await new Promise((resolve) => setTimeout(resolve));
  assert.deepEqual(typesOf(calls).at(-1), "capture/status");
  assert.match(p._html["capture-view"], /<h1 id="dtitle" tabindex="-1" class="sr">Mitschnitt<\/h1>/);
});

test("the radio check is on the Wi-Fi page; the connection test keeps its verdict with the way there", async () => {
  const data = { can_write: true, clients: [], nodes: [{ mac: "m", name: "Box", role: "master", radios: { "5ghz": { utilization: 90, channel: 36 } } }] };
  const { p } = makePanel({ "wlan/list": wlan, "diagnose/latency": { enabled: false, interval: 300, steps: [], samples: [] } }, "wlan");
  p._state.data = data;
  await p._loadWlan();
  assert.match(p._html["wlan-view"], /Funk-Check[\s\S]*Kanal 36/);
  p._state.tab = "check";
  p._update();
  const check = p._html["check-view"];
  assert.match(check, /Auf den Funkmodulen fallen 1 Dinge auf\./);
  assert.match(check, /data-tab="wlan"[^>]*>Details unter WLAN ›/);
  assert.doesNotMatch(check, /Kanal 36/);
});

test("a page that loads shows the grey card, a failed read the card with Try again", async () => {
  const shared = await import(`${base}shared.js`);
  assert.equal(shared.loadingCard(t), '<div class="card skel" aria-busy="true"><span class="sr">Lädt…</span><i></i><i></i><i></i></div>');
  const card = shared.errorCard(t, "Kaputt <b>", { retry: "x-retry", detail: "E 401" });
  assert.match(card, /role="alert"/);
  assert.match(card, /<b>Kaputt &lt;b&gt;<\/b><span class="mono">E 401<\/span>/);
  assert.match(card, /data-act="x-retry" data-k="x-retry">Erneut versuchen<\/button>/);
  assert.doesNotMatch(shared.errorCard(t, "Keine Box"), /<button/);
  // the note of the panel uses the same card, and Try again reads the open page again
  const { p, calls } = makePanel({ "box/info": info }, "box");
  p._fail({ code: "unauthorized" });
  assert.match(p._html.note, /role="alert"[\s\S]*data-act="retry"/);
  p._unsub = () => {};
  await p._retry();
  await new Promise((resolve) => setTimeout(resolve));
  assert.equal(p._error, null);
  assert.equal(typesOf(calls)[0], "box/info");
  p._error = "noBox";
  p._update();
  assert.doesNotMatch(p._html.note, /data-act="retry"/);
});

test("Record traffic of a device opens the capture page of the box with the device chosen", async () => {
  const { p } = makePanel({}, "net");
  p._state.capture = { interfaces: [{ id: "1-lan" }], files: [], limits: {}, job: null };
  p._state.captureForm = { interface: "1-lan", seconds: 60, mb: 10, mac: "" };
  p._selected = () => ({ mac: "aa:bb" });
  globalThis.location.hash = "";
  await p._onCapture({ act: "cap-device" });
  // the same link as from anywhere else: the page opens with the device chosen
  assert.equal(globalThis.location.hash, "#/capture?mac=aa:bb");
  const { hashParams } = await import(`${base}shared.js`);
  p._applyParams("capture", hashParams(globalThis.location.hash));
  assert.equal(p._state.captureForm.mac, "aa:bb");
});

// ---------- the card "In Home Assistant" ----------

const entRegistry = [
  { entity_id: "device_tracker.fritz_tv", platform: "fritz_box_settings", device_id: "d1", original_name: "TV", disabled_by: null, labels: [] },
  { entity_id: "button.fritz_tv_wake_on_lan", platform: "fritz_box_settings", device_id: "d1", original_name: "Wake on LAN", disabled_by: "integration", labels: [] },
  { entity_id: "select.fritz_tv_access_profile", platform: "fritz_box_settings", device_id: "d1", original_name: "Profil", disabled_by: "user", labels: [] },
];

function entPanel() {
  const { p, calls } = makePanel(
    {
      "config/entity_registry/list": entRegistry,
      "config/label_registry/list": [{ label_id: "tv", name: "Fernseher" }],
      "search/related": (msg) => (msg.item_id === "device_tracker.fritz_tv" ? { automation: ["automation.tv"] } : {}),
      "config/entity_registry/update": { reload_delay: 20 },
    },
    "net"
  );
  p._hass.states = {};
  p._state.data.clients = [{ id: "01", mac: "01", name: "TV", device_id: "d1", online: true }];
  p._state.sel = "01";
  return { p, calls };
}

test("the card reads the registry, the labels and where each entity is used once, and again only much later", async () => {
  const { p, calls } = entPanel();
  await p._maybeLoadEntities();
  assert.deepEqual(p._state.ents.rows.map((r) => r.entity_id), ["device_tracker.fritz_tv", "button.fritz_tv_wake_on_lan", "select.fritz_tv_access_profile"]);
  assert.deepEqual(p._state.ents.related["device_tracker.fritz_tv"], { automation: ["automation.tv"] });
  assert.deepEqual(p._state.ents.labels, [{ label_id: "tv", name: "Fernseher" }]);
  const types = calls.map((c) => c.type);
  assert.equal(types.filter((x) => x === "config/entity_registry/list").length, 1);
  assert.equal(types.filter((x) => x === "search/related").length, 3);
  await p._maybeLoadEntities();
  assert.equal(calls.filter((c) => c.type === "config/entity_registry/list").length, 1);
  // a device without a device in Home Assistant is not asked
  p._state.data.clients[0].device_id = null;
  p._state.ents = null;
  await p._maybeLoadEntities();
  assert.equal(p._state.ents, null);
});

test("a failed reading leaves the card saying so, and the page works", async () => {
  const { p } = entPanel();
  p._hass.callWS = async () => {
    throw new Error("no");
  };
  await p._maybeLoadEntities();
  assert.equal(p._state.ents.rows, null);
});

test("'Enable all' of the card turns on what the integration left off, and only that", async () => {
  const { p, calls } = entPanel();
  await p._maybeLoadEntities();
  await p._enable("all");
  const updates = calls.filter((c) => c.type === "config/entity_registry/update");
  assert.deepEqual(updates.map((c) => [c.entity_id, c.disabled_by]), [["button.fritz_tv_wake_on_lan", null]]);
  // the one the user turned off is turned on by its own switch
  await p._enable("select.fritz_tv_access_profile");
  assert.deepEqual(calls.filter((c) => c.type === "config/entity_registry/update").at(-1).entity_id, "select.fritz_tv_access_profile");
  // once their states show, the card reads again
  p._enabled();
  assert.equal(p._state.ents.at, 0);
});

test("the packet filter is taken while typing and goes with the start", async () => {
  const { p, calls } = makePanel({ "capture/start": { interfaces: [] }, "capture/ring_start": { interfaces: [] } }, "capture");
  p._update = () => {};
  p._state.captureForm = { source: "", interface: "1-lan", seconds: 60, mb: 10, mac: "", bpf: "" };
  p._state.ringForm = { source: "", interface: "2-1", minutes: 5, mb: 10, mac: "", bpf: "arp" };
  p._onInput({ target: { id: "cap-bpf", value: "tcp port 443 " } });
  p._pickDevice("cap-bpf-add", "192.168.178.21");
  assert.equal(p._state.captureForm.bpf, "tcp port 443 or host 192.168.178.21");
  await p._onCapture({ act: "cap-start" });
  clearTimeout(p._captureTimer);
  await p._onCapture({ act: "cap-ring-start" });
  clearTimeout(p._captureTimer);
  assert.equal(calls.find((c) => c.type.endsWith("capture/start")).bpf, "tcp port 443 or host 192.168.178.21");
  // the internet connection takes none
  assert.equal(calls.find((c) => c.type.endsWith("capture/ring_start")).bpf, "");
  await p._onCapture({ act: "cap-bpf-clear", form: "cap" });
  assert.equal(p._state.captureForm.bpf, "");
});

test("the ring buffer settings and the trigger are typed, saved and not overwritten by a poll", async () => {
  const state = { interfaces: [{ id: "1-lan" }], files: [], limits: {}, job: null, url: "/x/", ring: { active: false }, ring_config: { interface: "1-lan", minutes: 5, mb: 100, filter: "", device: null }, ring_trigger: { entity: null, state: null, after: 30 } };
  const { p, calls } = makePanel({ "capture/status": state, "capture/ring_configure": state, "capture/ring_trigger": state }, "capture");
  p._update = () => {};
  await p._loadCapture();
  p._onInput({ target: { id: "rg-min", value: "12" } });
  p._onInput({ target: { id: "rg-trig", value: " binary_sensor.nas " } });
  await p._loadCapture();
  clearTimeout(p._captureTimer);
  assert.equal(p._state.ringForm.minutes, "12");
  assert.equal(p._state.triggerForm.entity, " binary_sensor.nas ");
  await p._onCapture({ act: "cap-ring-config" });
  await p._onCapture({ act: "cap-ring-trigger" });
  const sent = (name) => calls.find((c) => c.type.endsWith(name));
  assert.deepEqual([sent("ring_configure").minutes, sent("ring_configure").mac], [12, ""]);
  assert.deepEqual([sent("ring_trigger").entity, sent("ring_trigger").after], ["binary_sensor.nas", 30]);
  assert.equal(p._state.ringForm.dirty, undefined);
});

test("an entity of the trigger is picked, and saving on reload and stop is kept at once", async () => {
  const state = { interfaces: [], files: [], limits: {}, job: null, url: "/x/", ring: { active: false } };
  const { p, calls } = makePanel({ "capture/ring_save_on_end": state }, "capture");
  p._update = () => {};
  p._state.triggerForm = { entity: "nas", state: "", after: 30, dirty: true, open: true };
  await p._onCapture({ act: "cap-ring-pick", id: "binary_sensor.nas" });
  assert.deepEqual([p._state.triggerForm.entity, p._state.triggerForm.open], ["binary_sensor.nas", false]);
  await p._onChange({ target: { id: "rg-save-end", checked: false, dataset: {} } });
  assert.equal(calls.find((c) => c.type.endsWith("ring_save_on_end")).enabled, false);
  assert.equal(p._state.ringSaveOnEnd, null);
});

test("the trigger is chosen, emptied and removed, and another entity starts without a state", async () => {
  const state = { interfaces: [], files: [], limits: {}, job: null, url: "/x/", ring: { active: false }, ring_trigger: { entity: null, state: null, after: 30 } };
  const { p, calls } = makePanel({ "capture/ring_trigger": state }, "capture");
  p._update = () => {};
  p._state.capture = { ...state, ring_trigger: { entity: "binary_sensor.nas", state: "off", after: 12 } };
  p._state.triggerForm = { entity: "binary_sensor.nas", state: "", after: 12 };
  p._onChange({ target: { id: "rg-trig-pick", value: "__custom", dataset: {} } });
  assert.deepEqual([p._state.triggerForm.custom, p._state.triggerForm.state], [true, ""]);
  p._onChange({ target: { id: "rg-trig-pick", value: "on", dataset: {} } });
  assert.deepEqual([p._state.triggerForm.custom, p._state.triggerForm.state], [false, "on"]);
  p._onInput({ target: { id: "rg-trig", value: "light" } });
  assert.equal(p._state.triggerForm.state, "");
  await p._onCapture({ act: "cap-ring-entity-clear" });
  assert.deepEqual([p._state.triggerForm.entity, p._state.triggerForm.dirty], ["", true]);
  await p._onCapture({ act: "cap-ring-trigger-discard" });
  assert.equal(p._state.triggerForm.entity, "binary_sensor.nas");
  await p._onCapture({ act: "cap-ring-trigger-remove" });
  const sent = calls.find((c) => c.type.endsWith("ring_trigger"));
  assert.deepEqual([sent.entity, sent.state, sent.after], ["", "", 12]);
  assert.equal(p._state.triggerForm.entity, "");
});

test("saving changed settings of a running ring buffer starts it anew", async () => {
  const state = { interfaces: [], files: [], limits: {}, job: null, url: "/x/", ring: { active: true, minutes: 5, seconds: 1, bytes: 1 } };
  const { p, calls } = makePanel({ "capture/ring_configure": state, "capture/ring_stop": { saved: true }, "capture/ring_start": state }, "capture");
  p._update = () => {};
  p._state.capture = state;
  p._state.ringForm = { source: "", interface: "1-lan", minutes: "7", mb: 10, mac: "", bpf: "", dirty: true };
  await p._onCapture({ act: "cap-ring-save-restart" });
  assert.deepEqual(calls.map((c) => c.type.split("/").pop()), ["ring_configure", "ring_stop", "ring_start"]);
});

test("the timed reading does not draw the page while a choice is open or a button held", () => {
  const { p } = makePanel({}, "capture");
  assert.equal(p._inUse(), false);
  p._onPress({ target: { tagName: "BUTTON" } });
  assert.equal(p._inUse(), true);
  p._pressAt = 0;
  assert.equal(p._inUse(), false);
});

test("a reservation read that was asked before the address changed is dropped", async () => {
  const releases = [];
  const { p } = makePanel({ "device/ip": () => new Promise((resolve) => releases.push(resolve)) }, "net");
  p._selected = () => ({ mac: "aa:bb" });
  p._renderDetail = () => {};

  const old = p._maybeLoadIp();
  // what a change of the address does with the reads on their way
  p._state.ip = null;
  p._ipGeneration = (p._ipGeneration ?? 0) + 1;
  p._ipBusy = false;
  const fresh = p._maybeLoadIp();

  releases[0]({ reservation: { fixed: false } });
  await old;
  assert.equal(p._state.ip, null);
  assert.equal(p._ipBusy, true); // the newer read is still on its way

  releases[1]({ reservation: { fixed: true } });
  await fresh;
  assert.deepEqual(p._state.ip.reservation, { fixed: true });
  assert.equal(p._ipBusy, false);
});

test("a ring buffer is discarded only after the question, and then without a save", async () => {
  const held = { active: true, interface: "1-lan", minutes: 5, seconds: 5, bytes: 4096 };
  const { p, calls, root } = makePanel({ "capture/ring_stop": { saved: null, held: true } }, "capture");
  p._state.capture = { ring: held, repeaters: [] };
  p._loadCapture = async () => {};

  const asking = p._onCapture({ act: "cap-ring-drop" });
  root.els["#dialog"].querySelector("#dlg-no").onclick();
  await asking;
  assert.deepEqual(typesOf(calls), []);

  const again = p._onCapture({ act: "cap-ring-drop" });
  root.els["#dialog"].querySelector("#dlg-yes").onclick();
  await again;
  assert.equal(calls.at(-1).discard, true);
});

test("a device is found by typing and picked with the keys", () => {
  const { p } = makePanel({}, "capture");
  p._update = () => {};
  p._state.captureForm = { source: "", interface: "1-lan", seconds: 60, mb: 10, mac: "", bpf: "" };
  p._state.ringForm = { source: "", interface: "1-lan", minutes: 5, mb: 10, mac: "", bpf: "" };
  p._state.data = {
    nodes: [{ mac: "aa:00", name: "FRITZ!Box", ip: "192.168.178.1" }],
    clients: [
      { mac: "aa:01", name: "Anker-Solarbank", ip: "192.168.178.77", online: true },
      { mac: "aa:02", name: "Drucker", ip: "192.168.178.38", online: false },
    ],
  };
  const key = (id, name) => p._onKey({ target: { id, dataset: { devpick: "one" } }, key: name, preventDefault() {} });

  p._onInput({ target: { id: "cap-dev", value: "solar", dataset: { devpick: "one" } } });
  key("cap-dev", "Enter");
  assert.equal(p._state.captureForm.mac, "aa:01");
  assert.equal(p._state.devPick, null);
  // the change event of the field must not take what was typed for a device
  p._onChange({ target: { id: "cap-dev", value: "solar", dataset: { devpick: "one" } } });
  assert.equal(p._state.captureForm.mac, "aa:01");

  // by address, into the filter of the ring buffer; the box is offered there too
  p._onInput({ target: { id: "rg-bpf-add", value: ".38", dataset: { devpick: "add" } } });
  key("rg-bpf-add", "Enter");
  assert.equal(p._state.ringForm.bpf, "host 192.168.178.38");
  assert.equal(p._state.ringForm.dirty, true);
  key("rg-bpf-add", "ArrowDown");
  assert.equal(p._devOptions(p._state.devPick)[0].value, "192.168.178.1");
  key("rg-bpf-add", "Escape");
  assert.equal(p._state.devPick, null);
});

test("the field of a device marks the match, tells online and offline and what is in the filter", async () => {
  const pick = await import(`${base}panel-devpick.js`);
  const clients = [{ mac: "aa:02", name: "<Drucker>", ip: "192.168.178.38", online: false }, { mac: "aa:01", name: "Tablet", ip: "192.168.178.9", online: true }];
  assert.deepEqual(pick.pickOptions({ clients }, t).map((o) => o.value), ["", "aa:01", "aa:02"]);
  const html = pick.renderDevicePick({ id: "x", label: "L", placeholder: "P", clients, adds: true, added: new Set(["192.168.178.38"]), pick: { id: "x", query: "druck", at: 0 } }, t);
  assert.match(html, /&lt;<mark>Druck<\/mark>er&gt;/);
  assert.match(html, /class="off"/);
  assert.match(html, /im Filter/);
  assert.doesNotMatch(html, /Tablet/);
  assert.match(pick.renderDevicePick({ id: "x", label: "L", placeholder: "P", clients, pick: { id: "x", query: "zzz", at: 0 } }, t), /Kein Gerät gefunden/);
});

test("the device list closes when the focus leaves, not when the page is drawn, and on another page", () => {
  const { p } = makePanel({}, "capture");
  p._update = () => {};
  const combo = { contains: (x) => x === "inside" };
  const leave = (relatedTarget) => p._onDevBlur({ target: { closest: () => combo }, relatedTarget });
  p._state.devPick = { id: "cap-dev", query: "", at: 0 };
  p._drawing = true;
  leave(null);
  assert.ok(p._state.devPick);
  p._drawing = false;
  leave("inside");
  assert.ok(p._state.devPick);
  leave(null);
  assert.equal(p._state.devPick, null);
});

test("a failed read of the clean-up list or the filter stays on its page and the panel's error screen is not shown", async () => {
  const { p } = makePanel({ "cleanup/list": new Error("timeout"), "filter/preview": new Error("timeout") }, "cleanup");
  await p._loadCleanup();
  assert.equal(p._state.cleanupFailed, true);
  assert.equal(p._error, null);
  await p._loadFilter();
  assert.equal(p._state.filterFailed, true);
  assert.equal(p._error, null);
  const refused = makePanel({ "cleanup/list": Object.assign(new Error("No right"), { code: "unauthorized" }) }, "cleanup");
  await refused.p._loadCleanup();
  assert.equal(refused.p._error, "admin");
});
