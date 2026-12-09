import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applySpotDrops } from '../collector/lib.mjs';

const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));

test('spotDrops: drops by id, and a nudged pin of the same kind within nearFt', () => {
  const doc = { candidates: [
    { id: 'cand-narrows-29_0191--95_2192', lat: 29.01918, lng: -95.21924 },
    { id: 'cand-narrows-29_0192--95_2193', lat: 29.0192, lng: -95.2193 }, // nudged ~25 ft by a rebuild
    { id: 'cand-drain-29_0191--95_2192', lat: 29.01918, lng: -95.21924 }, // other kind at the same point stays
    { id: 'cand-narrows-29_0300--95_2192', lat: 29.03, lng: -95.21924 }, // ~0.7 mi away stays
  ] };
  const d = applySpotDrops(doc, { nearFt: 300, spots: [{ id: 'cand-narrows-29_0191--95_2192', lat: 29.01918, lng: -95.21924 }] });
  assert.deepEqual(d, ['cand-narrows-29_0191--95_2192', 'cand-narrows-29_0192--95_2193']);
  assert.deepEqual(doc.candidates.map((c) => c.id), ['cand-drain-29_0191--95_2192', 'cand-narrows-29_0300--95_2192']);
});

test('spotDrops: config list (15 narrows Dec 8, then 34 drains and channel edges), each unique with a reason', () => {
  const s = cfg.spotDrops.spots;
  assert.equal(s.length, 49);
  assert.equal(new Set(s.map((x) => x.id)).size, 49);
  for (const x of s) { assert.match(x.id, /^cand-(narrows|drain|channel)-/); assert.ok(x.why && isFinite(x.lat) && isFinite(x.lng)); }
  assert.equal(s.filter((x) => /^cand-narrows-/.test(x.id)).length, 15);
});

test('spotDrops: on the snapshot, every listed spot still there is dropped and nothing else of another kind', () => {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const listed = new Set(cfg.spotDrops.spots.map((x) => x.id)), present = snap.candidates.filter((c) => listed.has(c.id)).length;
  const n = snap.candidates.length, d = applySpotDrops(snap, cfg.spotDrops);
  assert.ok(d.length >= present);
  assert.equal(snap.candidates.length, n - d.length);
  for (const id of d) assert.match(id, /^cand-(narrows|drain|channel)-/);
});

test('spotDrops: no list or empty doc is a no-op', () => {
  assert.deepEqual(applySpotDrops({ candidates: [{ id: 'cand-narrows-1--1', lat: 1, lng: 1 }] }, null), []);
  assert.deepEqual(applySpotDrops(null, cfg.spotDrops), []);
});
