// Fish the wind (DJ, Dec 8, after the TPWD wind test): shelter neutral below 15 mph, ramps in 15-20; no wind-side
// bonus; flounder keep a mild shelter preference from 8 mph. Plus the borderline boat-wind tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cond = { month: 4, dom: 10, waterF: 70, windMph: 12, windFromDeg: 180, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 75, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const dirs = (south) => Array.from({ length: 16 }, (_, i) => (i === 8 ? south : 0.05)); // open water only to the south
const windward = { id: 'w', type: 'shell_edge', bottom: 'shell', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 4, drain: 0, vintage: 2024, fetchByDir: dirs(6) };
const lee = Object.assign({}, windward, { id: 'l', fetchByDir: dirs(0.05) });
const at = (spot, mph, species = 'trout') => P.scoreSpot(spot, Object.assign({}, cond, { windMph: mph }), Object.assign({}, P.DEFAULT_CONFIG, { species }));

test('shelter: neutral under 15 mph, ramps in to full at 20', () => {
  for (const mph of [4, 10, 14, 15]) assert.equal(at(windward, mph).parts.shelter.value, 1, String(mph));
  assert.ok(at(windward, 17.5).parts.shelter.value < 1 && at(windward, 17.5).parts.shelter.value > at(windward, 20).parts.shelter.value);
  assert.ok(at(windward, 20).parts.shelter.value < 0.5);
  assert.ok(at(lee, 20).score > at(windward, 20).score);
});

test('no wind-side bonus: at 12 mph the windward shore does not outscore the lee', () => {
  assert.ok(at(windward, 12).score <= at(lee, 12).score + 1e-9);
  assert.equal(at(windward, 12).parts.windside, undefined);
  assert.doesNotMatch(at(windward, 12).why.map((w) => w.t).join(' | '), /Sheltered|Exposed/);
});

test('flounder: mild shelter preference from 8 mph, 30% of the full penalty at 15', () => {
  assert.equal(at(windward, 8, 'flounder').parts.shelter.value, 1);
  const f15 = at(windward, 15, 'flounder').parts.shelter.value, f20 = at(windward, 20, 'flounder').parts.shelter.value;
  assert.ok(f15 < 1 && f15 > 0.6, String(f15));
  assert.ok(Math.abs((1 - f15) / (1 - f20) - 0.3) < 1e-9);
  assert.ok(at(lee, 12, 'flounder').parts.shelter.value > at(windward, 12, 'flounder').parts.shelter.value);
});

test('boat borderline: tag only just over 15 (to 18) and just over 20 (to 23); exactly at the limit is not borderline, calls unchanged', () => {
  const b = { greenMph: 15, amberMph: 20 };
  for (const w of [13, 15, 18.1, 20, 23.1, 30]) assert.equal(P.boatBorderline(w, b), false, String(w));
  for (const w of [15.1, 16.5, 18, 20.1, 22, 23]) assert.equal(P.boatBorderline(w, b), true, String(w));
  assert.equal(P.boatStatus(14, b), 'go');
  assert.equal(P.boatStatus(16, b), 'caution');
});
