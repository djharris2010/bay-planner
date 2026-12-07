import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dropGuard } from '../collector/lib.mjs';
import { overpass, fallbacks } from '../collector/overpass.mjs';

const spots = (counts) => ({ generated: 'g', candidates: Object.entries(counts).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => ({ id: `cand-${k}-${i}` }))) });

test('drop guard trips when a type with 8+ spots loses over 30%', () => {
  const g = dropGuard(spots({ structure: 68, drain: 90 }), spots({ structure: 0, drain: 90 }));
  assert.equal(g.tripped, true); assert.match(g.reason, /structure 68 -> 0/);
});
test('drop guard: small types, small drops, growth and no last good list all pass', () => {
  assert.equal(dropGuard(spots({ pass: 7 }), spots({ pass: 0 })).tripped, false);
  assert.equal(dropGuard(spots({ drain: 90 }), spots({ drain: 70 })).tripped, false);
  assert.equal(dropGuard(spots({ drain: 90 }), spots({ drain: 120, narrows: 30 })).tripped, false);
  assert.equal(dropGuard(null, spots({ drain: 1 })).tripped, false);
});
test('drop guard is off once when the finder version changed', () => {
  const prev = { ...spots({ channel: 73 }), finderVersion: 'v18' };
  assert.equal(dropGuard(prev, spots({ channel: 10 }), { finderVersion: 'v19' }).tripped, false);
  assert.equal(dropGuard(prev, spots({ channel: 10 }), { finderVersion: 'v18' }).tripped, true);
});

test('overpass: saves a good answer, then returns it when every server fails', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'osm-')), realFetch = globalThis.fetch, realTimeout = globalThis.setTimeout;
  t.after(() => { globalThis.fetch = realFetch; globalThis.setTimeout = realTimeout; });
  globalThis.setTimeout = (fn) => realTimeout(fn, 0); // skip the retry pauses
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ elements: [{ id: 1 }] }) });
  assert.deepEqual(await overpass('q1', 'drains', { cacheDir: dir }), { elements: [{ id: 1 }] });
  assert.equal(readdirSync(dir).length, 1);
  globalThis.fetch = async () => ({ ok: false, status: 502 });
  const before = fallbacks.length;
  assert.deepEqual(await overpass('q1', 'drains', { cacheDir: dir }), { elements: [{ id: 1 }] });
  assert.equal(fallbacks.length, before + 1); assert.equal(fallbacks.at(-1).tag, 'drains');
  await assert.rejects(overpass('other query', 'drains', { cacheDir: dir }), /HTTP 502/);
});
test('overpass: a server-side timeout remark counts as a failure, not a good answer', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'osm-')), realFetch = globalThis.fetch, realTimeout = globalThis.setTimeout;
  t.after(() => { globalThis.fetch = realFetch; globalThis.setTimeout = realTimeout; });
  globalThis.setTimeout = (fn) => realTimeout(fn, 0);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 181 seconds.' }) });
  await assert.rejects(overpass('q2', 'structure', { cacheDir: dir }), /timed out/);
  assert.equal(readdirSync(dir).length, 0);
});

test('drop guard with a snapshot stand-in: same finder version guards, a bumped one passes', () => {
  const snap = { ...spots({ drain: 90 }), finderVersion: 'v18' };
  assert.equal(dropGuard(snap, spots({ drain: 0 }), { finderVersion: 'v18' }).tripped, true);
  assert.equal(dropGuard(snap, spots({ drain: 0 }), { finderVersion: 'v19' }).tripped, false);
});
