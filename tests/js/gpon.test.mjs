import assert from "node:assert/strict";
import test from "node:test";

import { renderGponPage } from "../../custom_components/fritz_box_settings/frontend/panel-gpon.js";

test("GPON page renders available optical readings and their units", () => {
  const entities = [
    { key: "rx_power", entity_id: "sensor.rx" },
    { key: "tx_power", entity_id: "sensor.tx" },
  ];
  const hass = {
    states: {
      "sensor.rx": { state: "-18.4", attributes: { unit_of_measurement: "dBm" } },
      "sensor.tx": { state: "2.1", attributes: { unit_of_measurement: "dBm" } },
    },
  };
  const html = renderGponPage(entities, hass, { language: "de" });
  assert.match(html, /Optische Empfangsleistung/);
  assert.match(html, /-18,4 dBm/);
  assert.match(html, /2,1 dBm/);
});

test("GPON page explains when no sensors have been registered", () => {
  const html = renderGponPage([], { states: {} }, { language: "de" });
  assert.match(html, /Noch keine GPON-Sensoren gefunden/);
});
