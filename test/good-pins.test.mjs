import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goodPinsMissing } from '../collector/lib.mjs';

const good = JSON.parse(readFileSync(new URL('../collector/good-pins.json', import.meta.url), 'utf8'));
const g = (pins, released = []) => ({ nearFt: 300, released, pins });
const P = { id: 'cand-drain-29_0000--95_0000', lat: 29.0, lng: -95.0, name: 'A drain', check: 'test' };

test('good pins: present by id, or same kind nudged within 300 ft', () => {
  assert.deepEqual(goodPinsMissing([{ id: P.id, lat: P.lat, lng: P.lng }], g([P])), []);
  assert.deepEqual(goodPinsMissing([{ id: 'cand-drain-29_0005--95_0000', lat: 29.0005, lng: -95.0 }], g([P])), []); // ~180 ft
});

test('good pins: gone, moved past 300 ft, or only another kind nearby = missing', () => {
  assert.deepEqual(goodPinsMissing([], g([P])).map((p) => p.id), [P.id]);
  assert.deepEqual(goodPinsMissing([{ id: 'cand-drain-29_0020--95_0000', lat: 29.002, lng: -95.0 }], g([P])).length, 1); // ~730 ft
  assert.deepEqual(goodPinsMissing([{ id: 'cand-channel-29_0000--95_0000', lat: 29.0, lng: -95.0 }], g([P])).length, 1);
});

test('good pins: released by id, or hand-dropped on spotDrops (by id or same kind near the point)', () => {
  assert.deepEqual(goodPinsMissing([], g([P], [{ id: P.id, why: 'photo + DJ OK' }])), []);
  assert.deepEqual(goodPinsMissing([], g([P]), { nearFt: 300, spots: [{ id: P.id, lat: 29.0, lng: -95.0 }] }), []);
  assert.deepEqual(goodPinsMissing([], g([P]), { nearFt: 300, spots: [{ id: 'cand-drain-x', lat: 29.0005, lng: -95.0 }] }), []);
  assert.equal(goodPinsMissing([], g([P]), { nearFt: 300, spots: [{ id: 'cand-reef-x', lat: 29.0, lng: -95.0 }] }).length, 1);
});

// File shape only; never compared with snapshots/ (an hourly deploy rewrites that, PR 91 lesson).
test('good-pins.json: 396 pins (Dec 8 105 + later sweeps, DJ Dec 11), unique ids with a point, name and check; released need a why', () => {
  assert.equal(good.pins.length, 396);
  assert.equal(new Set(good.pins.map((p) => p.id)).size, good.pins.length);
  for (const p of good.pins) assert.ok(/^cand-[a-z]+-/.test(p.id) && isFinite(p.lat) && isFinite(p.lng) && p.name && p.check, p.id);
  assert.equal(good.pins.filter((p) => p.check.startsWith('Dec 8 drains')).length, 105);
  for (const r of good.released || []) assert.ok(r.id && r.why, 'released entry needs id and why');
});
