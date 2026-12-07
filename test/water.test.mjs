import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWaterIndex, checkPoint, fixPin, joinRings } from '../collector/water.mjs';

// Coastline running north along lng -95.0: OSM puts water on the right, so east is water and west is land.
const coast = [[[29.0, -95.0], [29.05, -95.0], [29.1, -95.0]]];
// A tidal back lake on the land side, split in two pieces like a multipolygon relation.
const lakeA = [[29.05, -95.02], [29.05, -95.01], [29.06, -95.01]];
const lakeB = [[29.06, -95.01], [29.06, -95.02], [29.05, -95.02]];
const idx = buildWaterIndex({ coast, lakes: [lakeA, lakeB] });
const ftE = (ft) => ft / (364000 * Math.cos((29.05 * Math.PI) / 180)); // degrees of longitude per ft at this latitude

test('water side of the coastline follows OSM (water on the right)', () => {
  const e = checkPoint(idx, 29.05, -95.0 + ftE(300)), w = checkPoint(idx, 29.05, -95.0 - ftE(300));
  assert.equal(e.water, true); assert.ok(Math.abs(e.bankFt - 300) < 10, `bank ${e.bankFt}`);
  assert.equal(w.water, false);
});

test('a pin 20 ft off the bank slides out to 35 ft or more; one already 300 ft out stays put', () => {
  const f = fixPin(idx, 29.05, -95.0 + ftE(20));
  assert.ok(f && f.movedFt > 0 && f.movedFt <= 30, JSON.stringify(f));
  assert.ok(checkPoint(idx, f.lat, f.lng).bankFt >= 34, 'ends at least ~35 ft off');
  assert.deepEqual(fixPin(idx, 29.05, -95.0 + ftE(300)).movedFt, 0);
});

test('a pin on land within 600 ft of water moves into the water; one far inland is dropped', () => {
  const near = fixPin(idx, 29.02, -95.0 - ftE(200));
  assert.ok(near && checkPoint(idx, near.lat, near.lng).water, JSON.stringify(near));
  assert.equal(fixPin(idx, 29.02, -95.0 - ftE(1500)), null);
});

test('inside a tidal back lake counts as water; multipolygon pieces join into a ring', () => {
  assert.equal(joinRings([lakeA, lakeB]).rings.length, 1);
  const r = checkPoint(idx, 29.055, -95.015);
  assert.equal(r.water, true); assert.ok(r.bankFt > 35);
});

import { channelLip, passEdge, inLake } from '../collector/water.mjs';
const ftN = (ft) => ft / 364000;

test('channel lip sits just outside the cut and the cut width is measured across', () => {
  // A cut running east-west, 200 ft wide (north-south), 3000 ft long.
  const lat0 = 29.3, w = ftE(3000), h = ftN(200);
  const ring = [[lat0, -95.0], [lat0, -95.0 + w / 2], [lat0, -95.0 + w], [lat0 + h, -95.0 + w], [lat0 + h, -95.0 + w / 2], [lat0 + h, -95.0]];
  const lip = channelLip(ring, 1, 30); // middle of the south edge
  assert.ok(Math.abs(lip.widthFt - 200) < 5, `width ${lip.widthFt}`);
  assert.ok(lip.lat < lat0 && Math.abs((lat0 - lip.lat) * 364000 - 30) < 2, 'pin 30 ft south of the south edge');
  const narrow = [[lat0, -95.0], [lat0, -95.0 + w / 2], [lat0, -95.0 + w], [lat0 + ftN(60), -95.0 + w], [lat0 + ftN(60), -95.0 + w / 2], [lat0 + ftN(60), -95.0]];
  assert.ok(channelLip(narrow, 1, 30).widthFt < 100, 'a 60 ft cut reads as narrow');
});

test('pass pin goes 150 ft off the nearer bank toward the center; narrow pass gets the midpoint', () => {
  const c = passEdge(idx, 29.05, -95.0 + ftE(1000), 150);
  assert.ok(Math.abs(c.bankFt - 150) < 1 && Math.abs(checkPoint(idx, c.lat, c.lng).bankFt - 150) < 10, JSON.stringify(c));
  const m = passEdge(idx, 29.05, -95.0 + ftE(200), 150);
  assert.ok(Math.abs(m.bankFt - 100) < 1, 'midpoint of a 200 ft gap');
  assert.equal(inLake(idx, 29.055, -95.015), true);
});

test('a negative lip offset puts the pin inside the cut (narrow cuts, Dec 7)', () => {
  const lat0 = 29.3, w = ftE(3000), h = ftN(200);
  const ring = [[lat0, -95.0], [lat0, -95.0 + w / 2], [lat0, -95.0 + w], [lat0 + h, -95.0 + w], [lat0 + h, -95.0 + w / 2], [lat0 + h, -95.0]];
  const p = channelLip(ring, 1, -30);
  assert.ok(p.lat > lat0 && Math.abs((p.lat - lat0) * 364000 - 30) < 2, 'pin 30 ft north of the south edge, inside the cut');
});

import { findNarrows } from '../collector/water.mjs';
// Shapes in feet around 29.5 N: [x east, y north] -> closed [lat, lng] ring.
const ring = (pts) => { const r = pts.map(([x, y]) => [29.5 + ftN(y), -95.05 + x / (364000 * Math.cos((29.5 * Math.PI) / 180))]); r.push(r[0]); return r; };

test('narrows: a 250 ft inlet between two lakes is found at its middle, either ring direction', () => {
  const pts = [[0, 0], [3000, 0], [3000, 3000], [1625, 3000], [1625, 3800], [3000, 3800], [3000, 6800], [0, 6800], [0, 3800], [1375, 3800], [1375, 3000], [0, 3000]];
  for (const r of [ring(pts), ring(pts).reverse()]) {
    const { narrows } = findNarrows(buildWaterIndex({ lakes: [r] }));
    assert.equal(narrows.length, 1, JSON.stringify(narrows));
    assert.ok(Math.abs(narrows[0].widthFt - 250) < 10, `width ${narrows[0].widthFt}`);
    assert.ok(Math.abs((narrows[0].lat - 29.5) * 364000 - 3400) < 300, 'pin in the inlet');
  }
});

test('narrows: the same inlet drawn as three touching polygons still counts (shared banks are not land)', () => {
  const A = ring([[0, 0], [3000, 0], [3000, 3000], [1625, 3000], [1375, 3000], [0, 3000]]);
  const I = ring([[1375, 3000], [1625, 3000], [1625, 3800], [1375, 3800]]);
  const B = ring([[0, 3800], [1375, 3800], [1625, 3800], [3000, 3800], [3000, 6800], [0, 6800]]);
  assert.equal(findNarrows(buildWaterIndex({ lakes: [A, I, B] })).narrows.length, 1);
});

test('narrows: a dead-end canal and a cut under 100 ft are not narrows', () => {
  const canal = ring([[0, 0], [3000, 0], [3000, 3000], [1600, 3000], [1600, 4500], [1400, 4500], [1400, 3000], [0, 3000]]);
  assert.equal(findNarrows(buildWaterIndex({ lakes: [canal] })).narrows.length, 0);
  const tiny = ring([[0, 0], [3000, 0], [3000, 3000], [1540, 3000], [1540, 3800], [3000, 3800], [3000, 6800], [0, 6800], [0, 3800], [1460, 3800], [1460, 3000], [0, 3000]]);
  assert.equal(findNarrows(buildWaterIndex({ lakes: [tiny] })).narrows.length, 0);
});
