// Rule-conflict fixes (DJ, Dec 8): alert default 90, boat fallback 15/20, borderline-go days alert, days 4-5 early
// look, confidence from real data ages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');

test('defaults: alert 90, boat 15/20, data year is this year', async () => {
  const { ALERT_MIN } = await import('../collector/alert.mjs');
  assert.equal(ALERT_MIN, 90);
  assert.deepEqual(P.DEFAULT_CONFIG.boat, { greenMph: 15, amberMph: 20 });
  assert.equal(P.DEFAULT_CONFIG.year, new Date().getFullYear());
});

test('alert: go and borderline-go days count, plain caution days do not', async () => {
  const { goOrBorderline } = await import('../collector/alert.mjs');
  assert.equal(goOrBorderline({ boat: 'go' }), true);
  assert.equal(goOrBorderline({ boat: 'caution', boatBorderline: true }), true);
  assert.equal(goOrBorderline({ boat: 'caution', boatBorderline: false }), false);
  assert.equal(goOrBorderline({ boat: 'stay', boatBorderline: true }), false);
});

test('alert text: days 4-5 say early look, borderline days say so', async () => {
  const { alertText } = await import('../collector/alert.mjs');
  const h = { id: 'a', name: 'Reef edge, X', zone: 'West Bay', species: 'trout', day: 3, date: '2026-12-11', window: 'dawn', score: 92, windMph: 16, type: 'shell_edge', borderline: true, early: true };
  const m = alertText([h], 'https://x/', 5, 90);
  assert.match(m.title, /early look/);
  assert.match(m.body, /early look/); assert.match(m.body, /borderline/);
});

test('confidence: weekly/current sources are age 0, survey years age from this year', () => {
  const cond = { month: 4, dom: 10, waterF: 70, windMph: 6, windFromDeg: 180, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 75, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
  const spot = { id: 's', type: 'shell_edge', bottom: 'shell', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 2, drain: 0 };
  for (const v of ['weekly', 'current']) {
    const r = P.scoreSpot(Object.assign({}, spot, { vintage: v }), cond, P.DEFAULT_CONFIG);
    assert.equal(r.dataAgeYears, 0); assert.equal(r.confidence, 'High');
  }
  const unv = P.scoreSpot(Object.assign({}, spot, { vintage: 'weekly', status: 'unverified' }), cond, P.DEFAULT_CONFIG);
  assert.equal(unv.confidence, 'Medium');
  const old = P.scoreSpot(Object.assign({}, spot, { vintage: 2016 }), cond, Object.assign({}, P.DEFAULT_CONFIG, { year: 2026 }));
  assert.equal(old.dataAgeYears, 10); assert.equal(old.confidence, 'Low');
});
