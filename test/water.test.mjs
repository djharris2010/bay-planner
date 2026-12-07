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
