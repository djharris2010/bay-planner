import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { coopsHilo, nwsToHourly } from '../collector/lib.mjs';
import { hiloFixture, nwsGridFixture } from './fixtures.mjs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');

const tides = coopsHilo(hiloFixture, '2026-12-05');

test('tide-day: two highs and two lows is a 4-tide day', () => {
  const d0 = P.tideDay(tides, 0, [6, 17], []);
  assert.equal(d0.changes, 4); assert.equal(d0.highs, 2); assert.equal(d0.lows, 2);
  assert.equal(d0.fourTide, true);
  assert.equal(d0.rangeFt, 1.2); // swings inside the day: 1.5-0.3, 0.3-1.2, 1.2-0.1
  // fishing window 06-17 (12 hours): turns at 08:00 and 14:00 knock out 07:00-08:59 and 13:00-14:59
  assert.equal(d0.movingHrs, 12 - 4);
});

test('tide-day: one high and one low is not highlighted', () => {
  const d1 = P.tideDay(tides, 1, [6, 17], []);
  assert.equal(d1.changes, 2); assert.equal(d1.fourTide, false);
  assert.equal(d1.rangeFt, 1.4); // 1.4 -> 0.0
});

test('tide-day: no tide data returns null and never guesses', () => {
  assert.equal(P.tideDay([], 0, [6, 17], []), null);
});

test('tide-day: strong north wind flags possible drained flats', () => {
  const hrs = Array.from({ length: 24 }, (_, h) => ({ windFrom: 350, windMph: h >= 6 && h < 14 ? 20 : 5 }));
  assert.equal(P.tideDay(tides, 0, [6, 17], hrs).northBlow, true);
});

test('buildDays runs on collector output with no pressure and attaches tide summary', () => {
  const r = nwsToHourly(nwsGridFixture(), Date.parse('2026-12-05T06:00:00Z'), 168);
  const b = P.buildDays({ hourly: r.hourly, tides, waterF: [62, 61, 60, 60, 60, 60, 60] }, { boat: { greenMph: 15, amberMph: 20 } });
  assert.equal(b.days.length, 7);
  assert.equal(b.days[0].windows.dawn.pressureTrend, 'steady');
  assert.equal(b.days[0].summary.tide.fourTide, true);
  assert.equal(b.days[0].summary.boat, 'go');
  assert.equal(b.days[3].summary.boat, 'caution'); // ~18.6 mph average: between 15 and 20 with DJ's limits
  const dj = P.buildDays({ hourly: r.hourly, tides, waterF: [62] }, { boat: { greenMph: 15, amberMph: 20 } });
  assert.equal(dj.days[3].summary.boat, 'caution');
  // average, not peak: one 25 mph hour in an otherwise 10 mph day stays 'go'
  const spiky = r.hourly.map((x) => ({ ...x, windMph: x.h === 10 ? 25 : 10 }));
  assert.equal(P.buildDays({ hourly: spiky, tides, waterF: [62] }, { boat: { greenMph: 15, amberMph: 20 } }).days[0].summary.boat, 'go');
});

test('weights: prototype values minus access (fish behavior only, DJ Dec 5)', () => {
  assert.deepEqual(P.DEFAULT_CONFIG.weights, { depth: 18, shelter: 20, tide: 18, species: 14, thermal: 10, clarity: 10, forage: 8, front: 10 });
  const pin = { id: 'p', type: 'cut', bottom: 'mud', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 0, fetchMi: 2, drain: 0.5, vintage: 2026 };
  const c0 = { window: 'dawn', windMph: 10, windFromDeg: 180, cloud: 0.3, waterF: 62, tideStage: 'falling', tideRangeFt: 1, phase: 'stable', horizonDays: 0 };
  const r0 = P.scoreSpot(pin, c0, P.DEFAULT_CONFIG, {});
  assert.ok(!('access' in r0.parts));
  assert.ok(r0.score > 0 && r0.score <= 100);
  assert.ok(r0.warn.every((w) => !/run/.test(w)));
  // A spot with a launch distance still scores the same: access isn't weighted.
  const withLaunch = P.scoreSpot({ ...pin, launch: { id: 'x', name: 'x', miles: 15 } }, c0, P.DEFAULT_CONFIG, {});
  assert.equal(withLaunch.score, r0.score);
});

test('fetchByDir measures open water to the shoreline in 16 directions', () => {
  // shoreline 0.01 deg north (~0.69 mi) and 0.02 deg east (~1.38 mi at the equator)
  const f = P.fetchByDir(0, 0, [[[0.01, -1], [0.01, 1]], [[-1, 0.02], [1, 0.02]]], 15);
  assert.equal(f.length, 16);
  assert.ok(Math.abs(f[0] - 0.69) < 0.01, 'N ' + f[0]);
  assert.ok(Math.abs(f[4] - 1.38) < 0.01, 'E ' + f[4]);
  assert.equal(f[8], 15); // open to the south, capped
});

test('measured upwind fetch drives shelter when present', () => {
  const spot = { id: 'x', name: 'x', type: 'flat_edge', bottom: 'grass', depthShallowFt: 2, depthDeepFt: 4, orientationDeg: 180, fetchMi: 4, drain: 0, vintage: 2026 };
  const c = { windMph: 18, windFromDeg: 0, waterF: 62, cloud: 0.2, window: 'dawn', tideStage: 'rising', tideRangeFt: 1, phase: 'stable', horizonDays: 0 };
  const open = new Array(16).fill(10), lee = new Array(16).fill(10); lee[0] = 0.05;
  const sOpen = P.scoreSpot({ ...spot, fetchByDir: open }, c, { ...P.DEFAULT_CONFIG, species: 'trout' });
  const sLee = P.scoreSpot({ ...spot, fetchByDir: lee }, c, { ...P.DEFAULT_CONFIG, species: 'trout' });
  assert.ok(sLee.parts.shelter.value > 0.9);
  assert.ok(sOpen.parts.shelter.value < 0.5);
  assert.match(sLee.why.map((w) => w.t).join(' '), /Sheltered from the 18 mph N wind: under 0\.1 mi of open water upwind/);
});

test('front check reads the pressure jump behind a front', () => {
  const hourly = Array.from({ length: 48 }, (_, i) => ({ pressure: i < 20 ? 1012 - i * 0.1 : 1010 + (i - 20) * 0.5 }));
  const [k] = P.frontChecks(hourly, [20]);
  assert.equal(k.confirmed, true);
  assert.ok(k.riseHpa >= 5);
  assert.equal(P.frontChecks([{ pressure: null }, { pressure: null }], [1])[0].confirmed, null);
});

test('sunrise and sunset for Galveston in early December', () => {
  const s = P.sunTimes(Date.UTC(2026, 11, 5), 29.2, -94.95);
  const ct = (ms) => { const d = new Date(ms - 6 * 3600000); return d.getUTCHours() + d.getUTCMinutes() / 60; };
  assert.ok(ct(s.riseMs) > 6.8 && ct(s.riseMs) < 7.2, 'rise ' + ct(s.riseMs));
  assert.ok(ct(s.setMs) > 17.2 && ct(s.setMs) < 17.5, 'set ' + ct(s.setMs));
  const m = P.moonPhase(Date.UTC(2026, 11, 9, 12)); // near the Dec 9 2026 new moon
  assert.ok(m.illum < 0.05, 'illum ' + m.illum);
});

test('species fit gate: flounder stays off reefs and grass; trout leaves grass in cold water', () => {
  const reef = { type: 'shell_edge', bottom: 'shell' }, grass = { type: 'flat_edge', bottom: 'grass' };
  assert.equal(P.fitsSpecies(reef, 'trout', 60), true);
  assert.equal(P.fitsSpecies(reef, 'redfish', 60), true);
  assert.equal(P.fitsSpecies(reef, 'sheepshead', 60), true);
  assert.equal(P.fitsSpecies(reef, 'flounder', 60), false);
  assert.equal(P.fitsSpecies(grass, 'flounder', 60), false);
  assert.equal(P.fitsSpecies(grass, 'drum', 60), false);
  assert.equal(P.fitsSpecies(grass, 'trout', 60), true);
  assert.equal(P.fitsSpecies(grass, 'trout', 48), false);
  assert.equal(P.fitsSpecies(grass, 'redfish', 60), true);
});

test('flounder closed season: release-only note Nov 1 to Dec 14, never a score change', () => {
  assert.match(P.seasonNote('flounder', 12, 5), /release only/);
  assert.match(P.seasonNote('flounder', 11, 1), /release only/);
  assert.equal(P.seasonNote('flounder', 12, 15), null);
  assert.equal(P.seasonNote('flounder', 10, 31), null);
  assert.equal(P.seasonNote('trout', 12, 5), null);
  // Flounder structure fits flounder (and drains fit reds) so flounder always has suggestions.
  assert.equal(P.fitsSpecies({ type: 'cut', bottom: 'mud' }, 'flounder', 60), true);
  assert.equal(P.fitsSpecies({ type: 'drain_mouth', bottom: 'mixed' }, 'flounder', 60), true);
  assert.equal(P.fitsSpecies({ type: 'drain_mouth', bottom: 'mixed' }, 'redfish', 60), true);
});
