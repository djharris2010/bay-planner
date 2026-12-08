// Fish the wind (DJ, Dec 8): wind-side bonus 8-20 mph (full 12-15, max +5), shelter only from 15 mph (full at 20).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cond = { month: 4, dom: 10, waterF: 70, windMph: 12, windFromDeg: 180, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 75, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const dirs = (south) => Array.from({ length: 16 }, (_, i) => (i === 8 ? south : 0.05)); // open water only to the south
const windward = { id: 'w', type: 'shell_edge', bottom: 'shell', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 4, drain: 0, vintage: 2024, fetchByDir: dirs(6) };
const lee = Object.assign({}, windward, { id: 'l', fetchByDir: dirs(0.05) });
const cfg = Object.assign({}, P.DEFAULT_CONFIG, { species: 'trout' });
const at = (spot, mph) => P.scoreSpot(spot, Object.assign({}, cond, { windMph: mph }), cfg);

test('wind side: windward spot gets up to +5 at 12-15 mph, nothing at or under 8 or at 20+', () => {
  for (const mph of [12, 14, 15]) assert.ok(Math.abs(at(windward, mph).parts.windside.points - 5) < 1e-9, String(mph));
  assert.ok(Math.abs(at(windward, 10).parts.windside.points - 2.5) < 1e-9);
  assert.ok(Math.abs(at(windward, 17.5).parts.windside.points - 2.5) < 1e-9);
  for (const mph of [3, 8, 20, 25]) assert.equal(at(windward, mph).parts.windside, undefined, String(mph));
  assert.ok(!at(lee, 12).parts.windside || at(lee, 12).parts.windside.points < 0.5);
});

test('shelter: no lee reward under 15 mph, full reward by 20', () => {
  assert.equal(at(windward, 14).parts.shelter.value, 1);
  assert.equal(at(lee, 14).parts.shelter.value, 1);
  assert.ok(at(windward, 20).parts.shelter.value < 0.5);
  assert.ok(at(lee, 20).score > at(windward, 20).score);
});

test('fish the wind: at 12 mph the windward shore outscores the lee; on a calm day only clarity separates them', () => {
  assert.ok(at(windward, 12).score > at(lee, 12).score + 2); // +5 wind side, minus a little clarity (onshore chop)
  assert.equal(at(windward, 4).parts.shelter.points, at(lee, 4).parts.shelter.points);
  assert.ok(Math.abs(at(windward, 4).score - at(lee, 4).score) < 1);
  assert.match(at(windward, 12).why.map((w) => w.t).join(' | '), /Wind side/);
});

test('boat borderline: tag within 2 mph of 15 or 20, calls unchanged', () => {
  const b = { greenMph: 15, amberMph: 20 };
  assert.equal(P.boatBorderline(12.9, b), false);
  assert.equal(P.boatBorderline(13, b), true);
  assert.equal(P.boatBorderline(17, b), true);
  assert.equal(P.boatBorderline(17.5, b), false);
  assert.equal(P.boatBorderline(22, b), true);
  assert.equal(P.boatStatus(14, b), 'go');
  assert.equal(P.boatStatus(16, b), 'caution');
});
