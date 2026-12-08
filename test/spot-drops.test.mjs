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

test('spotDrops: config list is 15 narrows, each with a reason, and drops exactly 15 from the snapshot', () => {
  const s = cfg.spotDrops.spots;
  assert.equal(s.length, 15);
  for (const x of s) { assert.match(x.id, /^cand-narrows-/); assert.ok(x.why && isFinite(x.lat) && isFinite(x.lng)); }
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const n = snap.candidates.length, d = applySpotDrops(snap, cfg.spotDrops);
  assert.equal(d.length, 15);
  assert.equal(snap.candidates.length, n - 15);
});

test('spotDrops: no list or empty doc is a no-op', () => {
  assert.deepEqual(applySpotDrops({ candidates: [{ id: 'cand-narrows-1--1', lat: 1, lng: 1 }] }, null), []);
  assert.deepEqual(applySpotDrops(null, cfg.spotDrops), []);
});
