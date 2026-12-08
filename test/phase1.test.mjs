// Coast expansion Phase 1 (Dec 8): mid-coast region, W1 wind-first tide weight, mid-coast rules R6/R8/R10.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { regionConfig, spotRegion } from '../collector/lib.mjs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));

const cond = { month: 12, dom: 8, waterF: 60, windMph: 10, windFromDeg: 160, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 65, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const spot = { id: 's', type: 'flat_edge', bottom: 'grass', depthShallowFt: 2, depthDeepFt: 4, orientationDeg: 180, fetchMi: 2, drain: 0, vintage: 2021 };

test('config: Phase 1 zones sit in the mid region, inside its box; Cedar Bayou is a named and a Gulf pass', () => {
  const mid = cfg.regions.find((r) => r.id === 'mid'); assert.ok(mid);
  const [[s, w], [n, e]] = mid.bounds;
  const zs = cfg.areas.filter((a) => a.region === 'mid').map((a) => a.id).sort();
  assert.deepEqual(zs, ['espiritu_santo', 'guadalupe', 'mesquite', 'san_antonio']);
  for (const a of cfg.areas.filter((x) => x.region === 'mid')) {
    assert.ok(a.center[0] > s && a.center[0] < n && a.center[1] > w && a.center[1] < e, a.id);
    assert.equal(a.marineZone, 'GMZ237');
  }
  assert.ok(cfg.namedPasses.list.some((p) => p.name === 'Cedar Bayou'));
  assert.ok(cfg.gulfPasses.list.some((p) => p.name === 'Cedar Bayou' && typeof p.lat === 'number'));
});

test('spotRegion: overlapping boxes give each spot one region; Lavaca and Port O\'Connor stay upper', () => {
  const up = regionConfig(cfg, 'upper'), mid = regionConfig(cfg, 'mid');
  const where = (lat, lng) => [spotRegion(up, lat, lng), spotRegion(mid, lat, lng)];
  assert.deepEqual(where(28.336, -96.454), ['mid', 'mid']);       // Espiritu Santo grass, inside both boxes
  assert.deepEqual(where(28.446, -96.406), ['upper', 'upper']);   // Port O'Connor
  assert.deepEqual(where(28.379, -96.397), ['mid', 'mid']);       // Pass Cavallo: just south of the upper box, so mid builds it
  assert.deepEqual(where(28.719, -96.66), ['upper', 'upper']);    // Lavaca drain outside both boxes: nearest zone is Lavaca Bay
  assert.deepEqual(where(28.061, -96.853), ['mid', 'mid']);       // Cedar Bayou
});

test('W1: open-bay spots keep 35% of the tide weight; cuts, drains, structure and pass spots keep all of it', () => {
  const C = Object.assign({}, P.DEFAULT_CONFIG, { species: 'trout' });
  assert.equal(P.scoreSpot(spot, cond, C).parts.tide.weight, 18 * 0.35);
  assert.equal(P.scoreSpot(Object.assign({}, spot, { type: 'cut' }), cond, C).parts.tide.weight, 18);
  assert.equal(P.scoreSpot(Object.assign({}, spot, { type: 'structure', bottom: 'shell' }), cond, C).parts.tide.weight, 18);
  assert.equal(P.scoreSpot(Object.assign({}, spot, { passMi: 0.5 }), cond, C).parts.tide.weight, 18);
  // A slack tide costs an open flat less than a cut.
  const slack = Object.assign({}, cond, { tideStage: 'slack' });
  const dFlat = P.scoreSpot(spot, cond, C).score - P.scoreSpot(spot, slack, C).score;
  const cut = Object.assign({}, spot, { type: 'cut', bottom: 'mud' });
  const dCut = P.scoreSpot(cut, cond, C).score - P.scoreSpot(cut, slack, C).score;
  assert.ok(dFlat < dCut, `${dFlat} < ${dCut}`);
});

test('R8: north blowout in a mid-coast zone leaves tide out and favors deep drains; Galveston zones unchanged', () => {
  const blow = Object.assign({}, cond, { phase: 'post', hoursSinceFront: 30, windMph: 18, windFromDeg: 350, zone: 'san_antonio' });
  const cut = Object.assign({}, spot, { type: 'cut', bottom: 'mud', depthDeepFt: 6 });
  const r = P.scoreSpot(cut, blow, Object.assign({}, P.DEFAULT_CONFIG, { species: 'redfish' }));
  assert.equal(r.parts.tide.missing, true); assert.equal(r.parts.tide.off, true);
  assert.match(r.why.map((w) => w.t).join(' | '), /blown the water out/);
  const g = P.scoreSpot(cut, Object.assign({}, blow, { zone: 'west_bay' }), Object.assign({}, P.DEFAULT_CONFIG, { species: 'redfish' }));
  assert.notEqual(g.parts.tide.missing, true);
  assert.doesNotMatch(g.why.map((w) => w.t).join(' | '), /blown the water out/);
});

test('R6: enclosed back-lake water gets a clarity nudge on windy days in mid-coast zones only', () => {
  const lake = Object.assign({}, spot, { fetchByDir: Array(16).fill(0.8) });
  const windy = Object.assign({}, cond, { windMph: 18, zone: 'espiritu_santo' });
  assert.match(P.research(lake, windy, 'trout').notes.map((n) => n.t).join(' | '), /Back lake/);
  assert.doesNotMatch(P.research(lake, Object.assign({}, windy, { zone: 'west_bay' }), 'trout').notes.map((n) => n.t).join(' | '), /Back lake/);
  assert.doesNotMatch(P.research(Object.assign({}, spot, { fetchByDir: Array(16).fill(4) }), windy, 'trout').notes.map((n) => n.t).join(' | '), /Back lake/);
});

test('R1: Galveston-only rules (Q3 tide-type bays, Q9 white shrimp bays) never fire in mid-coast zones', () => {
  for (const zone of ['espiritu_santo', 'san_antonio', 'guadalupe', 'mesquite']) {
    const c = Object.assign({}, cond, { zone, tideChanges: 4, month: 11, dom: 1, phase: 'post' });
    const t = P.research(Object.assign({}, spot, { type: 'cut' }), c, 'trout').notes.map((n) => n.t).join(' | ');
    assert.doesNotMatch(t, /Four-tide|White shrimp|Trinity|upper bay/);
  }
});
