import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../site/js/sync.js');

const spot = (id, name) => ({ id, name, lat: 29.2, lng: -94.9, type: 'cut' });

test('sync: first sign-in uploads everything here and pulls everything there (one-time import)', () => {
  const local = { a: spot('a', 'A') }, server = { b: { data: spot('b', 'B'), deleted: false } };
  const m = S.merge3(local, server, {});
  assert.deepEqual(Object.keys(m.merged).sort(), ['a', 'b']);
  assert.deepEqual(m.push.map((p) => p.id), ['a']);
});

test('sync: unchanged here takes the server copy; a server delete removes it here', () => {
  const base = S.snapshot({ spots: { a: spot('a', 'A'), b: spot('b', 'B') }, feedback: {}, results: {} }).spots;
  const local = { a: spot('a', 'A'), b: spot('b', 'B') };
  const server = { a: { data: spot('a', 'A renamed'), deleted: false }, b: { data: spot('b', 'B'), deleted: true } };
  const m = S.merge3(local, server, base);
  assert.equal(m.merged.a.name, 'A renamed'); assert.equal(m.merged.b, undefined); assert.equal(m.push.length, 0);
});

test('sync: edits and removals here are pushed', () => {
  const base = S.snapshot({ spots: { a: spot('a', 'A'), b: spot('b', 'B') }, feedback: {}, results: {} }).spots;
  const local = { a: spot('a', 'A2') };
  const server = { a: { data: spot('a', 'A'), deleted: false }, b: { data: spot('b', 'B'), deleted: false } };
  const m = S.merge3(local, server, base);
  assert.equal(m.merged.a.name, 'A2');
  assert.deepEqual(m.push.map((p) => [p.id, p.deleted]).sort(), [['a', false], ['b', true]]);
});

test('sync: thumbs are never deleted', () => {
  const base = { x: '{"at":"t","spotId":"s","verdict":"up"}' };
  const m = S.merge3({}, { x: { data: { spotId: 's', at: 't', verdict: 'up' }, deleted: false } }, base, true);
  assert.ok(m.merged.x); assert.equal(m.push.length, 0);
});

test('sync: app state round-trips through rows', () => {
  const st = { mine: [spot('a', 'A')], feedback: { s1: [{ at: '2026-12-05T01:00:00Z', verdict: 'up' }] }, log: [{ spotId: 's1', result: 2, at: '2026-12-05T02:00:00Z' }] };
  const rows = S.toRows(st);
  assert.ok(rows.feedback['s1|2026-12-05T01:00:00Z']);
  assert.deepEqual(S.fromRows(rows), st);
  assert.equal(S.stable({ b: 1, a: [1, { d: 2, c: 3 }] }), S.stable({ a: [1, { c: 3, d: 2 }], b: 1 }));
});

test('sync: session from the sign-in link hash', () => {
  const h = S.parseHash('#access_token=x.eyJzdWIiOiJ1MSJ9.y&refresh_token=r&expires_in=3600&token_type=bearer');
  assert.equal(h.refresh_token, 'r'); assert.ok(h.expires_at > Date.now() / 1000);
  assert.equal(S.jwtSub(h.access_token), 'u1');
  assert.equal(S.parseHash('#error=access_denied'), null);
});
