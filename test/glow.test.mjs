import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { clockwiseRing, shapeNear, milesBetween } from '../collector/lib.mjs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');

const kx = 69.17 * Math.cos(29.5 * Math.PI / 180), ky = 69.05, Q = (x, y) => [29.5 + y / ky, -95 + x / kx];
const xy = (q) => [(q[1] + 95) * kx, (q[0] - 29.5) * ky];
const pin = (x, y) => ({ lat: Q(x, y)[0], lng: Q(x, y)[1] });

test('zoneGlow: on a reef the windward face is bright, the lee face dim, and the fish sits on the bright face', () => {
  // A 0.2 mi square reef, drawn counterclockwise on purpose: the finder rewinds it clockwise.
  const ring = clockwiseRing([Q(-0.1, -0.1), Q(0.1, -0.1), Q(0.1, 0.1), Q(-0.1, 0.1), Q(-0.1, -0.1)]);
  const shape = { ...shapeNear(ring, ...Q(0, -0.1), 0.6), in: 'R' };
  assert.equal(shape.closed, true);
  const g = P.zoneGlow(pin(0, -0.1), shape, { brightDeg: 0, dimDeg: 180 }); // wind from the north
  assert.ok(g.onEdge && g.bright.every((q) => Math.abs(xy(q)[1] - 0.1) < 2e-3), 'bright = north face');
  assert.ok(g.dim.every((q) => Math.abs(xy(q)[1] + 0.1) < 2e-3), 'dim = south face');
  assert.ok(Math.abs(xy(g.fish)[1] - 0.1) < 2e-3 && Math.abs(xy(g.fish)[0]) < 2e-3, 'fish mid north face');
  // East wind: the east face.
  const e = P.zoneGlow(pin(0, -0.1), shape, { brightDeg: 90 });
  assert.ok(e.bright.every((q) => Math.abs(xy(q)[0] - 0.1) < 2e-3) && e.dim == null);
});

test('zoneGlow: a long channel edge lights only the stretch near the pin, and nothing past 0.3 mi', () => {
  const line = []; for (let x = -2; x <= 2.001; x += 0.1) line.push(Q(x, 0.05));
  const g = P.zoneGlow(pin(0, 0), { closed: false, pts: line }, { brightDeg: 0 });
  assert.ok(g.onEdge);
  for (const q of g.bright) assert.ok(milesBetween(q, Q(0, 0)) <= 0.3 + 1e-6);
  assert.ok(milesBetween(g.fish, Q(0, 0)) <= 0.1);
  // Wind the other way: the edge is behind the pin, so the fish goes just off the pin on that side.
  const b = P.zoneGlow(pin(0, 0), { closed: false, pts: line }, { brightDeg: 180 });
  assert.equal(b.onEdge, false);
  assert.ok(xy(b.fish)[1] < 0 && milesBetween(b.fish, Q(0, 0)) < 0.05);
});

test('zoneGlow: no shape or no side still gives a fish at or by the pin', () => {
  assert.deepEqual(P.zoneGlow(pin(0, 0), null, { brightDeg: null }).fish.map((v) => +v.toFixed(6)), Q(0, 0).map((v) => +v.toFixed(6)));
  assert.ok(milesBetween(P.zoneGlow(pin(0, 0), null, { brightDeg: 45 }).fish, Q(0, 0)) < 0.05);
});

// DJ, Dec 8: the fish must sit by its number. Every saved spot, every pin position, 16 wind directions.
test('zoneGlow: every spot in the snapshot, every station, 16 winds: fish and glow within 0.3 mi of the pin', () => {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  let n = 0, worst = 0;
  for (const c of snap.candidates) {
    const pins = c.stations && c.stations.length ? c.stations.map((t) => ({ lat: t.lat, lng: t.lng, shape: t.shape || c.shape })) : [{ lat: c.lat, lng: c.lng, shape: c.shape }];
    for (const p of pins) for (let k = 0; k < 16; k++) {
      const reef = c.type === 'shell_edge', g = P.zoneGlow(p, p.shape, { brightDeg: k * 22.5, dimDeg: reef ? (k * 22.5 + 180) % 360 : null });
      const d = milesBetween(g.fish, [p.lat, p.lng]); worst = Math.max(worst, d); n++;
      assert.ok(d <= 0.3 + 1e-6, `${c.id} wind ${k * 22.5}: fish ${d.toFixed(2)} mi from the pin`);
      for (const run of [g.bright, g.dim]) if (run) for (const q of run) assert.ok(milesBetween(q, [p.lat, p.lng]) <= 0.3 + 1e-3, `${c.id}: glow past 0.3 mi`);
    }
  }
  assert.ok(n > 5000, 'checked ' + n);
});

test('zoneGlow: no side picked lights the outline stretch nearest the pin, 0.15 mi each way, and puts the fish on it', () => {
  const line = []; for (let i = -50; i <= 50; i++) line.push(Q(i * 0.02, 0.02)); // 2 mi edge running east-west, 0.02 mi north of the pin
  const g = P.zoneGlow(pin(0, 0), { closed: false, pts: line }, { brightDeg: null, nearMi: 0.15 });
  assert.ok(g.bright && g.near && g.onEdge);
  const xs = g.bright.map((q) => xy(q)[0]);
  assert.ok(Math.max(...xs) <= 0.151 && Math.min(...xs) >= -0.151 && Math.max(...xs) - Math.min(...xs) > 0.25);
  assert.ok(Math.abs(xy(g.fish)[0]) < 0.005 && Math.abs(xy(g.fish)[1] - 0.02) < 0.005, 'fish at the closest point of the stretch');
  // An outline farther than 0.15 mi away lights nothing, and a picked side is not overridden.
  assert.equal(P.zoneGlow(pin(0, -0.3), { closed: false, pts: line }, { brightDeg: null, nearMi: 0.15 }).bright, null);
  assert.equal(P.zoneGlow(pin(0, 0), { closed: false, pts: line }, { brightDeg: 0, nearMi: 0.15 }).near, false);
});
