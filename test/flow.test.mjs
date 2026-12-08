// Flow direction at passes and narrows (DJ, Dec 8): the falling tide runs out toward the Gulf by water.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWaterIndex, flowOut, gulfField } from '../collector/water.mjs';

const kx = 69.17 * Math.cos((29 * Math.PI) / 180), ky = 69.05, Q = (x, y) => [29 + y / ky, -95 + x / kx]; // miles -> [lat, lng]
const diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
// Gulf to the south. A barrier island along y = 0 with a 0.2 mi pass at x = 0; a bay 5 mi deep behind it, closed by
// the mainland. Inside the bay a spit at x = 5 with a 0.1 mi gap (a narrows) splits off an east arm with no other outlet.
const coast = [
  [Q(-20, 0), Q(-0.1, 0)], [Q(0.1, 0), Q(20, 0)],
  [Q(-20, 0), Q(-20, 5), Q(20, 5), Q(20, 0)],
  [Q(5, 0), Q(5, 2.4)], [Q(5, 2.5), Q(5, 5)],
  [Q(-20, -3), Q(-20.01, -3)] // a speck offshore, so the outline's box takes in some Gulf
];
const idx = buildWaterIndex({ coast, lakes: [] });

test('gulfField: the bay gets a distance to the Gulf by water, through the pass', () => {
  const F = gulfField(idx), { kx: X, ky: Y } = idx._ray, at = (x, y) => { const q = Q(x, y); return F.at(q[1] * X, q[0] * Y) / 1609.34; };
  assert.ok(F.stats.full && F.stats.seeds > 0);
  assert.ok(at(0, 1) > 0.4 && at(0, 1) < 1.3, `1 mi inside the pass: ${at(0, 1)}`);
  assert.ok(at(3, 2) > at(0, 1));
  // East arm: only through the narrows, so farther than the straight line from the pass.
  assert.ok(at(8, 1) > 7, `east arm: ${at(8, 1)}`);
});

test('flowOut: at the pass the out end is the Gulf side, wherever the open water lies', () => {
  const f = flowOut(idx, ...Q(0.02, 0.45)); // just inside the pass
  assert.ok(f.deg != null && diff(f.deg, 180) <= 35, JSON.stringify(f));
});

test('flowOut: at a narrows inside the bay the out end points along the water toward the pass', () => {
  const f = flowOut(idx, ...Q(5, 2.45)); // Gulf pass lies to the west
  assert.ok(f.deg != null && diff(f.deg, 270) <= 45, JSON.stringify(f));
  assert.ok(f.gulfMi > 5);
});

test('flowOut: water that never reaches the Gulf claims no side', () => {
  const pond = buildWaterIndex({ coast: coast.concat([[Q(-10, 1), Q(-9, 1), Q(-9, 2), Q(-10, 2), Q(-10, 1)]]), lakes: [] });
  assert.equal(flowOut(pond, ...Q(-9.5, 1.5)).deg, null);
});

test('flowOut: a pin right at the Gulf end claims no side (the field has no direction there)', () => {
  assert.equal(flowOut(idx, ...Q(0.05, 0.03)).deg, null);
});
