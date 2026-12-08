// Coast expansion Phase 2 (Dec 8): Sabine region, fresh-water flag (SB1/SB2), summer pass shift (SB4), two-state flounder tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { regionConfig, spotRegion } from '../collector/lib.mjs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));

const cond = { month: 12, dom: 8, waterF: 60, windMph: 10, windFromDeg: 160, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 65, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const reef = { id: 'r', type: 'shell_edge', bottom: 'shell', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 2, drain: 0, vintage: 2019 };
const notes = (r) => r.notes.map((n) => n.t).join(' | ');

test('config: Sabine zones in the sabine region, GMZ430, river gauges and Sabine Pass listed', () => {
  const zs = cfg.areas.filter((a) => a.region === 'sabine');
  assert.deepEqual(zs.map((a) => a.id), ['sabine_north', 'sabine_south', 'sabine_pass']);
  const [[s, w], [n, e]] = cfg.regions.find((r) => r.id === 'sabine').bounds;
  for (const a of zs) { assert.equal(a.marineZone, 'GMZ430'); assert.ok(a.center[0] > s && a.center[0] < n && a.center[1] > w && a.center[1] < e, a.id); }
  assert.ok(cfg.rivers.gauges.some((g) => g.id === '08030500' && g.zones.includes('sabine_north')));
  assert.ok(cfg.namedPasses.list.some((p) => p.name === 'Sabine Pass'));
  assert.ok(cfg.gulfPasses.list.some((p) => p.name === 'Sabine Pass'));
  const sab = regionConfig(cfg, 'sabine');
  assert.equal(spotRegion(sab, 29.9, -93.86), 'sabine');
  assert.equal(spotRegion(sab, 29.5, -94.6), 'upper'); // Bolivar stays upper
});

test('SB1/SB2: high river pushes trout out of the north end and onto south reefs; incoming tide helps; reds unchanged', () => {
  const hi = Object.assign({}, cond, { riverHigh: true });
  assert.match(notes(P.research(reef, Object.assign({}, hi, { zone: 'sabine_north' }), 'trout')), /north end/);
  const south = notes(P.research(reef, Object.assign({}, hi, { zone: 'sabine_south' }), 'trout'));
  assert.match(south, /south-end reefs/); assert.match(south, /Incoming tide/);
  assert.doesNotMatch(notes(P.research(reef, Object.assign({}, hi, { zone: 'sabine_south' }), 'redfish')), /River running high/);
  assert.doesNotMatch(notes(P.research(reef, Object.assign({}, cond, { zone: 'sabine_south' }), 'trout')), /River running high/);
  assert.doesNotMatch(notes(P.research(reef, Object.assign({}, hi, { zone: 'trinity' }), 'trout')), /River running high/);
});

test('SB4: summer trout shift to the pass channel and jetties', () => {
  const c = Object.assign({}, cond, { month: 7, zone: 'sabine_pass' });
  assert.match(notes(P.research(Object.assign({}, reef, { type: 'structure' }), c, 'trout')), /ship channel and jetties/);
  assert.doesNotMatch(notes(P.research(Object.assign({}, reef, { type: 'structure' }), Object.assign({}, c, { month: 12 }), 'trout')), /Summer/);
});

test('flounder release-only tag: Sabine covers Louisiana Oct 15-Nov 30 and Texas Nov 1-Dec 14; elsewhere Texas only', () => {
  assert.match(P.seasonNote('flounder', 10, 20, 'sabine_south'), /Louisiana waters Oct 15/);
  assert.match(P.seasonNote('flounder', 12, 10, 'sabine_pass'), /release only/);
  assert.equal(P.seasonNote('flounder', 12, 20, 'sabine_pass'), null);
  assert.equal(P.seasonNote('flounder', 10, 20, 'west_bay'), null);
  assert.match(P.seasonNote('flounder', 11, 5, 'west_bay'), /Nov 1 to Dec 14/);
  assert.equal(P.seasonNote('flounder', 10, 20), null);
});
