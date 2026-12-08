// Tide gauge per spot (DJ, Dec 8): pins read the gauge on their own side of a restriction.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickSpotGauges, crossesLand } from '../collector/lib.mjs';
import { zoneBuilds } from '../collector/alert.mjs';

// A square "Clear Lake" with a gap (its mouth) on the east side; the bay lies east of it.
const lake = [[29.54, -95.10], [29.54, -95.04], [29.552, -95.04]]; // south shore + lower east shore
const lake2 = [[29.558, -95.04], [29.57, -95.04], [29.57, -95.10], [29.54, -95.10]]; // upper east shore, north, west
const backLake = [[29.60, -95.00], [29.60, -94.99], [29.61, -94.99], [29.61, -95.00], [29.60, -95.00]]; // closed ring
const lines = [lake, lake2, backLake];
const stations = [
  { id: '8770933', name: 'Clear Lake', lat: 29.563, lng: -95.07 },
  { id: '8770613', name: 'Morgans Point', lat: 29.68, lng: -94.985 },
  { id: '8771013', name: 'Eagle Point', lat: 29.48, lng: -94.92 },
  { id: '8771510', name: 'Galveston Pleasure Pier', lat: 29.55, lng: -95.0 }
];
const zone = { upper_gb: '8770613' };
const spots = [
  { id: 'in_lake', area: 'upper_gb', lat: 29.55, lng: -95.08 },
  { id: 'seabrook', area: 'upper_gb', lat: 29.56, lng: -95.02 }, // bay shore ~3 mi from the lake gauge
  { id: 'back', area: 'upper_gb', lat: 29.605, lng: -94.995 }
];

test('crossesLand: blocked through the shore, clear through the mouth', () => {
  assert.equal(crossesLand([29.56, -95.02], [29.563, -95.07], lines), true);
  assert.equal(crossesLand([29.555, -95.02], [29.555, -95.07], lines), false); // straight through the 29.552-29.558 gap
  assert.equal(crossesLand([29.542, -95.02], [29.563, -95.07], lines), true);
});

test('pins inside the lake get the lake gauge; the bay-shore pin does not; back lake is flagged', () => {
  const p = pickSpotGauges(spots, zone, stations, { lines, maxMi: 12, enclosed: (sp) => sp.id === 'back' });
  assert.equal(p.in_lake.id, '8770933'); assert.equal(p.in_lake.backWater, false);
  assert.ok(!p.seabrook || p.seabrook.id !== '8770933', 'Seabrook pin must not read Clear Lake');
  assert.equal(p.back.backWater, true); assert.equal(p.back.id, '8770613'); // keeps the zone gauge, flagged
  assert.ok(!Object.values(p).some((x) => x.id === '8771510'), 'never a Gulf-side gauge');
});

test('without a shoreline it falls back to straight-line nearest, no back-water flags', () => {
  const p = pickSpotGauges(spots, zone, stations, { maxMi: 12 });
  assert.equal(p.in_lake.id, '8770933'); assert.ok(!Object.values(p).some((x) => x.backWater));
});

test('zoneBuilds: a spot with its own gauge reads that gauge\'s tide stage', () => {
  const hourly = Array.from({ length: 72 }, (_, h) => ({ h, windMph: 8, windFrom: 160, airF: 65, cloud: 0.3, pressure: 1015 }));
  const tz = [{ h: -3, type: 'L', ft: 0.2 }, { h: 6, type: 'H', ft: 1.2 }, { h: 14, type: 'L', ft: 0.2 }, { h: 30, type: 'H', ft: 1.2 }, { h: 38, type: 'L', ft: 0.2 }, { h: 54, type: 'H', ft: 1.2 }, { h: 62, type: 'L', ft: 0.2 }];
  const tg = tz.map((e) => ({ ...e, h: e.h + 2.5, ft: e.ft * 0.5 }));
  const data = { startDate: '2026-12-10', areas: { upper_gb: { hourly, tides: tz, waterF: [60] } }, tideGauges: { 'upper_gb@8770933': { zone: 'upper_gb', tides: tg } }, spotTide: { in_lake: { key: 'upper_gb@8770933' } } };
  const a = { id: 'upper_gb', center: [29.6, -95.0] };
  const zb = zoneBuilds({ config: { fishingWindow: [6, 17] }, data, a, off: -6, boat: { greenMph: 15, amberMph: 20 } });
  const zoneDawn = zb.dayFor({ id: 'seabrook' }, 0).windows.dawn, lakeDawn = zb.dayFor({ id: 'in_lake' }, 0).windows.dawn;
  assert.equal(zoneDawn.tideStage, 'falling'); assert.equal(lakeDawn.tideStage, 'rising'); assert.notEqual(lakeDawn.tideStage, zoneDawn.tideStage);
});

test('enclosed back water reads the nearest gauge within 3 mi, flagged; farther keeps the zone gauge', () => {
  const st = [{ id: '8770933', name: 'Clear Lake', lat: 29.5633, lng: -95.0667 }, { id: '8770613', name: 'Morgans Point', lat: 29.6817, lng: -94.985 }];
  const wall = [[[29.555, -95.10], [29.555, -95.00]]];
  const pins = [{ id: 'taylor', area: 'upper_gb', lat: 29.549, lng: -95.053 }, { id: 'far', area: 'upper_gb', lat: 29.50, lng: -95.06 }];
  const p = pickSpotGauges(pins, zone, st, { lines: wall, maxMi: 8, enclosed: () => true });
  assert.equal(p.taylor.id, '8770933'); assert.equal(p.taylor.backWater, true);
  assert.equal(p.far.id, '8770613'); assert.equal(p.far.backWater, true);
});

test('review fixes: bay-shore drain with only the lake gauge in range keeps the zone gauge; open-bay pins are not flagged', () => {
  // DJ's screenshot drain north of Kemah: Morgans Point and Eagle Point just past 8 mi, Clear Lake ~3 mi across land.
  const drain = { id: 'cand-drain-29_5656--95_0152', area: 'upper_gb', lat: 29.5648, lng: -95.0154 };
  const st = [{ id: '8770933', name: 'Clear Lake', lat: 29.5625, lng: -95.0667 }, { id: '8770613', name: 'Morgans Point', lat: 29.6817, lng: -94.985 }];
  const shore = [[[29.54, -95.04], [29.59, -95.04]]]; // land between the drain and the lake gauge
  const p = pickSpotGauges([drain], zone, st, { lines: shore, maxMi: 8, enclosed: () => false });
  assert.equal(p[drain.id], undefined); // zone gauge (Morgans Point), no flag
  const q = pickSpotGauges([drain], zone, st, { lines: shore, maxMi: 8, enclosed: () => true });
  assert.equal(q[drain.id].id, '8770613'); assert.equal(q[drain.id].backWater, true); // never the across-land gauge
});
