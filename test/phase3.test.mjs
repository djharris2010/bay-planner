// Coast expansion Phase 3 (research pt 6): Aransas region, Copano fresh flag (AR5), summer mid-bay reefs (AR6), R6/R8
// extended to the Aransas zones, Aransas Pass as a Gulf pass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { regionConfig, spotRegion } from '../collector/lib.mjs';
import { LAYERS } from '../collector/candidates.mjs';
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
  for (const k of ['oyster_copano', 'oyster_aransas_2023', 'seagrass_aransas_2023']) assert.ok(LAYERS.some((L) => L.key === k), k);
});

test('AR5: high rivers lower trout in Copano only; reds, drum and other Aransas zones unchanged', () => {
  const hi = Object.assign({}, cond, { riverHigh: true });
  assert.match(notes(P.research(reef, Object.assign({}, hi, { zone: 'copano' }), 'trout')), /out of Copano/);
  for (const sp of ['redfish', 'drum']) assert.doesNotMatch(notes(P.research(reef, Object.assign({}, hi, { zone: 'copano' }), sp)), /Rivers running high/);
  assert.doesNotMatch(notes(P.research(reef, Object.assign({}, hi, { zone: 'aransas_bay' }), 'trout')), /Rivers running high/);
  assert.doesNotMatch(notes(P.research(reef, Object.assign({}, cond, { zone: 'copano' }), 'trout')), /Rivers running high/);
});

test('AR6: summer trout on mid-bay reefs in the Aransas zones only', () => {
  const mid = Object.assign({}, reef, { fetchByDir: Array(16).fill(1.5) });
  const c = Object.assign({}, cond, { month: 7, zone: 'aransas_bay' });
  assert.match(notes(P.research(mid, c, 'trout')), /mid-bay reefs/);
  assert.doesNotMatch(notes(P.research(mid, Object.assign({}, c, { month: 12 }), 'trout')), /mid-bay reefs/);
  assert.doesNotMatch(notes(P.research(mid, Object.assign({}, c, { zone: 'west_bay' }), 'trout')), /Rockport trout/);
});

test('R6/R8 now apply in the Aransas zones too (shallow, wind-driven bays)', () => {
  const blow = Object.assign({}, cond, { zone: 'redfish_bay', phase: 'post', hoursSinceFront: 30, windMph: 18, windFromDeg: 0 });
  assert.match(notes(P.research(Object.assign({}, reef, { type: 'flat_edge' }), blow, 'redfish')), /blown the water out/);
  assert.doesNotMatch(notes(P.research(Object.assign({}, reef, { type: 'flat_edge' }), Object.assign({}, blow, { zone: 'sabine_south' }), 'redfish')), /blown the water out/);
});
