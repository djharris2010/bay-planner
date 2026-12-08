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

/* ---------- Research rules (species research parts 1 and 2) ---------- */
const baseSpot = { id: 'x', type: 'cut', bottom: 'mud', depthShallowFt: 3, depthDeepFt: 8, orientationDeg: 0, fetchMi: 2, drain: 0.5, vintage: 2026 };
const baseCond = { month: 12, dom: 5, waterF: 60, windMph: 8, windFromDeg: 0, tideStage: 'rising', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const notesOf = (r) => r.notes.map((n) => n.t).join(' | ');

test('research: no calendar context means no change', () => {
  const r = P.research(baseSpot, { waterF: 60 }, 'trout');
  assert.equal(r.mult, 1); assert.equal(r.notes.length, 0);
});

test('research P1/Q7: flounder fall-run boost scales with distance to a pass', () => {
  const near = P.research(Object.assign({}, baseSpot, { passMi: 0 }), Object.assign({}, baseCond, { flounderRun: 'on' }), 'flounder');
  const far = P.research(Object.assign({}, baseSpot, { passMi: 20 }), Object.assign({}, baseCond, { flounderRun: 'on' }), 'flounder');
  const off = P.research(Object.assign({}, baseSpot, { passMi: 0 }), Object.assign({}, baseCond, { flounderRun: 'off' }), 'flounder');
  assert.ok(near.mult > far.mult); assert.ok(near.mult > off.mult);
  assert.match(notesOf(near), /Fall run is on/);
  assert.doesNotMatch(notesOf(off), /Fall run/);
});

test('research P2: winter trout favor cuts over flats', () => {
  const cut = P.research(baseSpot, baseCond, 'trout');
  const flat = P.research(Object.assign({}, baseSpot, { type: 'flat_edge' }), baseCond, 'trout');
  assert.ok(cut.mult > 1); assert.ok(flat.mult < 1);
});

test('research P8: redfish under 59 F leave flats for drains', () => {
  const c = Object.assign({}, baseCond, { month: 1, waterF: 55 });
  assert.ok(P.research(Object.assign({}, baseSpot, { type: 'flat_edge' }), c, 'redfish').mult < 1);
  assert.ok(P.research(Object.assign({}, baseSpot, { type: 'drain_mouth' }), c, 'redfish').mult > 1);
});

test('research Q1: trout dusk boost only on deep edges in Apr-Sep', () => {
  const c = Object.assign({}, baseCond, { month: 5, dom: 10, duskOverlap: true });
  assert.match(notesOf(P.research(baseSpot, c, 'trout')), /Dusk spawn/);
  assert.doesNotMatch(notesOf(P.research(baseSpot, Object.assign({}, c, { duskOverlap: false }), 'trout')), /Dusk spawn/);
  assert.doesNotMatch(notesOf(P.research(Object.assign({}, baseSpot, { depthDeepFt: 4 }), c, 'trout')), /Dusk spawn/);
});

test('research Q3: tide-count zone preference', () => {
  assert.match(notesOf(P.research(baseSpot, Object.assign({}, baseCond, { tideChanges: 4, zone: 'west_bay' }), 'trout')), /Four-tide day/);
  assert.doesNotMatch(notesOf(P.research(baseSpot, Object.assign({}, baseCond, { tideChanges: 4, zone: 'trinity' }), 'trout')), /Four-tide/);
  assert.match(notesOf(P.research(baseSpot, Object.assign({}, baseCond, { tideChanges: 1, zone: 'trinity' }), 'trout')), /Trinity/);
});

test('research Q5: drum mid-bay reef weight and Mar-Jun bonus', () => {
  const reef = Object.assign({}, baseSpot, { type: 'shell_edge', bottom: 'shell', depthDeepFt: 6, fetchByDir: new Array(16).fill(2) });
  const shore = Object.assign({}, reef, { fetchByDir: [0.1].concat(new Array(15).fill(2)) });
  assert.ok(P.speciesFit(reef, 'drum', 60) > P.speciesFit(shore, 'drum', 60));
  assert.match(notesOf(P.research(reef, Object.assign({}, baseCond, { month: 4 }), 'drum')), /mid-bay oyster/);
  assert.doesNotMatch(notesOf(P.research(shore, Object.assign({}, baseCond, { month: 4 }), 'drum')), /mid-bay oyster/);
});

test('research rules move their own factor, so scores never stack past 100 (DJ, Dec 7)', () => {
  // adjustFactor: a boost closes 2x its bonus of the gap to 1; a penalty scales down; always stays in 0-1.
  assert.equal(+P.adjustFactor(0.7, 1.15).toFixed(3), 0.79);
  assert.equal(+P.adjustFactor(0.95, 1.15).toFixed(3), 0.965);
  assert.equal(+P.adjustFactor(0.7, 0.9).toFixed(3), 0.63);
  assert.equal(P.adjustFactor(0.9, 2), 1);
  assert.equal(P.adjustFactor(null, 1.2), null);
  const c = Object.assign({}, baseCond, { flounderRun: 'on', tideChanges: 4, zone: 'west_bay', month: 11, dom: 1, phase: 'post', cloud: 0.2, tideRangeFt: 1.2, airF: 65, window: 'dawn', windMph: 6 });
  const r = P.research(Object.assign({}, baseSpot, { passMi: 0 }), c, 'flounder');
  assert.ok(r.adj.species && r.adj.species.length >= 1); // fall run -> species fit
  assert.ok(r.adj.tide); // four-tide day in West Bay -> tide
  r.notes.forEach((n) => assert.ok(n.factor));
  // Heavy boosts used to cut off at 100 and tie; now both stay under 100 and the better base spot stays ahead.
  const bias = { cut: { mult: 1.15 } };
  const a = P.scoreSpot(Object.assign({}, baseSpot, { passMi: 0 }), c, Object.assign({}, P.DEFAULT_CONFIG, { species: 'flounder' }), bias);
  const b = P.scoreSpot(Object.assign({}, baseSpot, { passMi: 0, depthDeepFt: baseSpot.depthDeepFt + 3 }), c, Object.assign({}, P.DEFAULT_CONFIG, { species: 'flounder' }), bias);
  assert.ok(a.score <= 100 && b.score <= 100);
  assert.notEqual(Math.round(a.score), Math.round(b.score));
  assert.equal(a.mult, 1);
});

test('buildDays: research context on each window', () => {
  const hourly = []; for (let h = 0; h < 72; h++) hourly.push({ windMph: 5, windFrom: 180, airF: 75, cloud: 0.1, pressure: 1015 });
  const b = P.buildDays({ hourly, tides, waterF: [62] }, { startDate: '2026-12-05', center: [29.19, -94.99], utcOffsetH: -6, zone: 'west_bay', flounderRun: { date: '2026-11-20' } });
  const w = b.days[0].windows;
  assert.equal(w.dawn.month, 12); assert.equal(w.dawn.dom, 5); assert.equal(w.dawn.zone, 'west_bay');
  assert.equal(w.dawn.duskOverlap, false); assert.equal(w.evening.duskOverlap, true); // Dec sunset about 17:25
  assert.equal(w.dawn.tideChanges, 4);
  assert.equal(w.dawn.flounderRun, 'on');
  assert.equal(b.days[2].windows.dawn.sunnyWarmDays, 3);
  const nb = P.buildDays({ hourly, tides, waterF: [62] }, { startDate: '2026-12-05', flounderRun: { date: null } });
  assert.equal(nb.days[0].windows.dawn.flounderRun, 'off');
  const none = P.buildDays({ hourly, tides, waterF: [62] }, {});
  assert.equal(none.days[0].windows.dawn.month, null);
});

test('gig night and bait calendar', () => {
  const calm = [1, 2, 3, 4].map(() => ({ windMph: 5 })), windy = [1, 2, 3, 4].map(() => ({ windMph: 14 }));
  assert.equal(P.gigNight(calm, 0.1, 0.2).ok, true);
  assert.equal(P.gigNight(calm, 0.6, 0.2).ok, false);
  assert.equal(P.gigNight(windy, 0.1, null).ok, false);
  assert.equal(P.gigNight(calm, 0.1, 0.8).ok, false);
  assert.equal(P.baitNote(6, 15, 'west_bay').length, 1);
  assert.equal(P.baitNote(3, 1, 'west_bay').length, 0);
});

test('bite curve: per-hour conditions 06-20 with the window each hour falls in', () => {
  const P = require('../site/js/engine.js');
  const hourly = Array.from({ length: 48 }, (_, h) => ({ h, windMph: h % 24 < 12 ? 6 : 16, windFrom: 160, airF: 70, cloud: 0.3, pressure: 1015 }));
  const b = P.buildDays({ hourly, tides: [], waterF: [68] }, { startDate: '2026-12-07', center: [29.2, -95], utcOffsetH: -6 });
  const hrs = b.days[0].hours;
  assert.deepEqual(Object.keys(hrs).map(Number), Array.from({ length: 15 }, (_, i) => i + 6));
  assert.equal(hrs[6].window, 'dawn'); assert.equal(hrs[12].window, 'midday'); assert.equal(hrs[20].window, 'evening');
  assert.equal(hrs[8].windMph, 6); assert.equal(hrs[15].windMph, 16); // single-hour wind, not the window mean
});

test('night 20-06 window: built from the next morning, dawn-level heating, moon light, low confidence (DJ, Dec 8)', async () => {
  const { buildDays, scoreSpot, moonAltitude, WINDOWS, DEFAULT_CONFIG } = (await import('../site/js/engine.js')).default || await import('../site/js/engine.js');
  const hourly = Array.from({ length: 72 }, (_, h) => ({ h, windMph: 6, windFrom: 180, airF: 60, cloud: 0, pressure: 1016 }));
  const tides = [{ h: 2, type: 'H', ft: 1.2 }, { h: 14, type: 'L', ft: 0.1 }, { h: 26, type: 'H', ft: 1.2 }, { h: 38, type: 'L', ft: 0.1 }, { h: 50, type: 'H', ft: 1.2 }, { h: 62, type: 'L', ft: 0.1 }];
  const b = buildDays({ hourly, tides, waterF: [58, 58, 58] }, { startDate: '2026-12-07', center: [29.3, -94.9], utcOffsetH: -6 });
  assert.ok(!('night' in WINDOWS), 'night stays out of WINDOWS (day scores, alerts, archive)');
  assert.ok(b.days[0].windows.night && b.days[1].night[29], 'days with a next morning have a night');
  assert.equal(b.days[2].windows.night, undefined, 'last day has no next morning');
  const n = b.days[0].windows.night;
  assert.equal(n.night, true); assert.ok(n.moonLight >= 0 && n.moonLight <= 1);
  const spot = { id: 'x', type: 'flat_edge', bottom: 'mud', depthShallowFt: 2, depthDeepFt: 5, orientationDeg: 180, fetchMi: 1, vintage: 2026 };
  const cfg = Object.assign({}, DEFAULT_CONFIG, { species: 'flounder', year: 2026 });
  const rn = scoreSpot(spot, n, cfg), rd = scoreSpot(spot, b.days[0].windows.dawn, cfg);
  assert.ok(rn.parts.thermal.value <= rd.parts.thermal.value + 1e-9, 'no more sun heating at night than at dawn');
  assert.ok(rn.confidenceValue < rd.confidenceValue);
  assert.ok(rn.why.some((w) => /Dark, calm night/.test(w.t)), 'flounder dark calm rule fires near new moon');
  // Moon altitude sanity: full moon (Dec 24, 2026) is up at local midnight and down at local noon.
  assert.ok(moonAltitude(Date.UTC(2026, 11, 24, 6), 29.3, -94.9) > 30);
  assert.ok(moonAltitude(Date.UTC(2026, 11, 24, 18), 29.3, -94.9) < 0);
});

test('catch log: result from count and CSV export', () => {
  assert.equal(P.catchResult(0), 0); assert.equal(P.catchResult(1), 1); assert.equal(P.catchResult(5), 2);
  const csv = P.catchCsv([{ fishedAt: '2026-12-05T13:00:00Z', spotName: 'Reef, "West"', spotType: 'shell_edge', species: 'trout', count: 3, kept: 2, biggestIn: 19.5, lure: 'paddle tail', notes: 'birds, working', conditions: { windMph: 9, tideStage: 'rising', score: 71 }, measured: { wind: { mph: 12.3, fromDeg: 135, station: '8771013' }, tide: { stage: 'falling', changeFt: -0.3, station: '8771013' } } }]);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 2); assert.match(lines[0], /^fishedAt,hoursFished,spot,/); assert.match(lines[0], /measWindMph/);
  assert.match(lines[1], /"Reef, ""West"""/); assert.match(lines[1], /"birds, working"/); assert.match(lines[1], /,rising,/); assert.match(lines[1], /,12\.3,135,/); assert.match(lines[1], /,falling,-0\.3,8771013 8771013$/);
});
