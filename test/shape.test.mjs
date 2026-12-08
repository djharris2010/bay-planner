import { test } from 'node:test';
import assert from 'node:assert/strict';

test('shapeNear: a small ring comes back closed, a big one as the run of edge near the pin', async () => {
  const { shapeNear } = await import('../collector/lib.mjs');
  const ring = (r) => { const o = []; for (let i = 0; i <= 200; i++) { const t = (i / 200) * 2 * Math.PI; o.push([29.3 + r * Math.sin(t), -94.9 + r * 1.15 * Math.cos(t)]); } return o; };
  const small = shapeNear(ring(0.003), 29.3, -94.9, 0.6);
  assert.equal(small.closed, true);
  assert.ok(small.pts.length <= 60);
  const big = shapeNear(ring(0.05), 29.3, -94.9 + 0.05 * 1.15, 0.6);
  assert.equal(big.closed, false);
  assert.ok(big.pts.length >= 2 && big.pts.length <= 60);
  assert.ok(big.pts.every(([la, ln]) => Math.hypot(la - 29.3, (ln + 94.9 - 0.0575) * 0.87) < 0.02));
  assert.equal(shapeNear([[29, -95]], 29, -95), null);
});

test('linesNear: banks within reach come back as open pieces, nearest first; far lines are skipped', async () => {
  const { linesNear, shapeNear } = await import('../collector/lib.mjs');
  const line = (lat) => Array.from({ length: 41 }, (_, i) => [lat, -95 + (i - 20) * 0.001]);
  const got = linesNear([line(29.002), line(29.0008), line(29.2)], 29, -95, 0.25, 3);
  assert.equal(got.length, 2);
  assert.ok(Math.abs(got[0][0][0] - 29.0008) < 1e-6);
  // open: a line's two ends are never joined, even when every vertex is in reach
  const short = shapeNear(line(29.0005).slice(18, 23), 29, -95, 1, 60, true);
  assert.equal(short.closed, false);
  assert.deepEqual(short.pts[0], [29.0005, -95.002]);
});

test('openBayWithin: a mouth on the bay passes, a bayou 3 mi up does not, a bend in the bayou is followed', async () => {
  const { openBayWithin } = await import('../collector/lib.mjs');
  // Bay: big open square 10 mi wide south of lat 29.5. Bayou: 0.1 mi wide channel running north from the bay shore.
  const kx = 69.17 * Math.cos(29.5 * Math.PI / 180), ky = 69.05, P = (x, y) => [29.5 + y / ky, -95 + x / kx];
  const bay = [P(-5, 0), P(-0.05, 0), P(-0.05, 4), P(0.05, 4), P(0.05, 0), P(5, 0), P(5, -10), P(-5, -10), P(-5, 0)];
  assert.equal(openBayWithin(...P(0, -0.1), [bay]), 0);
  assert.ok(openBayWithin(...P(0, 0.6), [bay]) <= 1);
  assert.equal(openBayWithin(...P(0, 3), [bay]), null);
  // Dog-leg: the bayou goes north 0.5 mi, then east 0.5 mi; a pin at its end is 1 mi of water from the bay.
  const leg = [P(-5, 0), P(-0.05, 0), P(-0.05, 0.55), P(0.5, 0.55), P(0.5, 0.45), P(0.05, 0.45), P(0.05, 0), P(5, 0), P(5, -10), P(-5, -10), P(-5, 0)];
  assert.ok(openBayWithin(...P(0.45, 0.5), [leg], { mi: 1.25 }) != null);
});
