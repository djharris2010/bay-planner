// Coast expansion Phase 3 (research pt 6, Fable code review Dec 8): Aransas region, summer mid-bay reefs (AR6), R8 extended
// to the Aransas zones (flat penalty trout only), R6 kept Phase 1 only, AR5 not scored yet, Aransas Pass as a Gulf pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { regionConfig, spotRegion } from '../collector/lib.mjs';
import { LAYERS, outerRings } from '../collector/candidates.mjs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));

const cond = { month: 12, dom: 8, waterF: 60, windMph: 10, windFromDeg: 160, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 65, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const reef = { id: 'r', type: 'shell_edge', bottom: 'shell', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 2, drain: 0, vintage: 2019 };
const notes = (r) => r.notes.map((n) => n.t).join(' | ');

test('config: Aransas zones in the aransas region, GMZ236, Mission/Aransas gauges on Copano, Aransas Pass listed', () => {
  const zs = cfg.areas.filter((a) => a.region === 'aransas');
  assert.deepEqual(zs.map((a) => a.id), ['copano', 'st_charles', 'aransas_bay', 'redfish_bay']);
  const [[s, w], [n, e]] = cfg.regions.find((r) => r.id === 'aransas').bounds;
  for (const a of zs) { assert.equal(a.marineZone, 'GMZ236'); assert.ok(a.center[0] > s && a.center[0] < n && a.center[1] > w && a.center[1] < e, a.id); }
  for (const id of ['08189500', '08189700']) assert.deepEqual(cfg.rivers.gauges.find((g) => g.id === id).zones, ['copano']);
  assert.ok(cfg.namedPasses.list.some((p) => p.name === 'Aransas Pass'));
  assert.ok(cfg.gulfPasses.list.some((p) => p.name === 'Aransas Pass' && p.lat > s && p.lat < n));
  const [[S, W], [N, E]] = cfg.region.bounds; // whole-coast box grew to hold the new region
  assert.ok(S <= s && W <= w && N >= n && E >= e);
  const ar = regionConfig(cfg, 'aransas');
  assert.equal(spotRegion(ar, 28.12, -97.12), 'aransas'); // mid Copano
  assert.equal(spotRegion(ar, 28.13, -96.84), 'mid');     // Mesquite stays mid
  assert.equal(spotRegion(ar, 28.35, -96.55), 'mid');     // Espiritu Santo, outside the aransas box
  const mid = regionConfig(cfg, 'mid'); // both regions give the same answer, so no spot is built twice
  for (const [lat, lng, want] of [[28.185, -96.937, 'aransas'], [28.11, -96.90, 'mid'], [28.061, -96.853, 'mid'], [28.06, -96.94, 'aransas']]) {
    assert.equal(spotRegion(ar, lat, lng), want, `${lat},${lng}`); assert.equal(spotRegion(mid, lat, lng), want, `${lat},${lng} (mid)`);
  }
  for (const k of ['oyster_copano', 'oyster_aransas_2023', 'seagrass_aransas_2023']) assert.ok(LAYERS.some((L) => L.key === k), k);
});

test('AR5 is not scored yet (waits for a flow floor): a high Copano river changes nothing', () => {
  const hi = Object.assign({}, cond, { riverHigh: true, zone: 'copano' });
  for (const sp of ['trout', 'redfish', 'drum']) assert.doesNotMatch(notes(P.research(reef, hi, sp)), /River/);
  assert.deepEqual(P.research(reef, hi, 'trout').notes, P.research(reef, Object.assign({}, hi, { riverHigh: false }), 'trout').notes);
});

test('AR6: summer trout on mid-bay reefs in the Aransas zones only', () => {
  const mid = Object.assign({}, reef, { fetchByDir: Array(16).fill(3) });
  const c = Object.assign({}, cond, { month: 7, zone: 'aransas_bay' });
  assert.match(notes(P.research(mid, c, 'trout')), /mid-bay reefs/);
  assert.doesNotMatch(notes(P.research(Object.assign({}, mid, { fetchByDir: Array(16).fill(0.2) }), c, 'trout')), /mid-bay reefs/); // shoreline reef
  assert.doesNotMatch(notes(P.research(mid, c, 'redfish')), /mid-bay reefs/);
  assert.doesNotMatch(notes(P.research(mid, Object.assign({}, c, { month: 12 }), 'trout')), /mid-bay reefs/);
  assert.doesNotMatch(notes(P.research(mid, Object.assign({}, c, { zone: 'west_bay' }), 'trout')), /Rockport trout/);
});

test('R8 applies in the Aransas zones with the flat penalty for trout only; R6 stays Phase 1 only', () => {
  const flat = Object.assign({}, reef, { type: 'flat_edge' });
  const blow = Object.assign({}, cond, { zone: 'redfish_bay', phase: 'post', hoursSinceFront: 30, windMph: 18, windFromDeg: 0 });
  assert.match(notes(P.research(flat, blow, 'trout')), /flats are too shallow/);
  assert.doesNotMatch(notes(P.research(flat, blow, 'redfish')), /flats are too shallow/);
  assert.match(notes(P.research(Object.assign({}, reef, { type: 'cut' }), blow, 'redfish')), /deep drains and cuts/);
  assert.match(notes(P.research(flat, Object.assign({}, blow, { zone: 'mesquite' }), 'redfish')), /flats are too shallow/); // Phase 1 unchanged
  assert.doesNotMatch(notes(P.research(flat, Object.assign({}, blow, { zone: 'sabine_south' }), 'trout')), /blown the water out/);
  const lake = Object.assign({}, reef, { fetchByDir: Array(16).fill(1) });
  const windy = Object.assign({}, cond, { windMph: 18 });
  assert.doesNotMatch(notes(P.research(lake, Object.assign({}, windy, { zone: 'aransas_bay' }), 'trout')), /Back lake/);
  assert.match(notes(P.research(lake, Object.assign({}, windy, { zone: 'mesquite' }), 'trout')), /Back lake/);
});

test('Aransas zones score without error and leave tide out on a north blowout', () => {
  const spot = Object.assign({}, reef, { type: 'cut', fetchByDir: Array(16).fill(2), passMi: 3 });
  const blow = Object.assign({}, cond, { zone: 'aransas_bay', phase: 'post', hoursSinceFront: 30, windMph: 18, windFromDeg: 0 });
  const r = P.scoreSpot(spot, blow, Object.assign({}, P.DEFAULT_CONFIG, { species: 'trout' }), null);
  assert.ok(Number.isFinite(r.score));
  assert.ok(r.parts.tide && r.parts.tide.off && r.parts.tide.missing);
});

test('multipart habitat layers: every clockwise (outer) Esri ring is kept, holes dropped', () => {
  const cw = [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]], hole = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8], [0.2, 0.2]], cw2 = cw.map(([x, y]) => [x + 5, y]);
  assert.deepEqual(outerRings([cw, hole, cw2]), [cw, cw2]);
  for (const k of ['oyster_copano', 'oyster_aransas_2023', 'seagrass_aransas_2023']) assert.equal(LAYERS.find((L) => L.key === k).multipart, true);
  assert.equal(LAYERS.find((L) => L.key === 'seagrass_aransas_2023').year, 2018);
});
