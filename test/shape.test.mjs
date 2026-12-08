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
