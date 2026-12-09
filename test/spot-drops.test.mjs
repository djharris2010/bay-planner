import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applySpotDrops, applySpotPins, spotId } from '../collector/lib.mjs';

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

test('spotDrops: config list (15 narrows, 34 drains and channel edges, then 45 from the coast sweep, then 5 PR 93 adds, then 1 re-placed pin, then 32 structure pins), each unique with a reason', () => {
  const s = cfg.spotDrops.spots;
  assert.equal(s.length, 132);
  assert.equal(new Set(s.map((x) => x.id)).size, 132);
  for (const x of s) { assert.match(x.id, /^cand-(narrows|drain|channel|pass|structure)-/); assert.ok(x.why && isFinite(x.lat) && isFinite(x.lng)); }
  assert.deepEqual(s.filter((x) => /^cand-pass-/.test(x.id)).map((x) => x.id), ['cand-pass-28_7290--95_6929'], 'only Brown Cedar Cut (sanded shut)');
  assert.equal(s.filter((x) => /^cand-narrows-/.test(x.id)).length, 18);
});

test('spotDrops: on the snapshot, every listed spot still there is dropped and nothing else of another kind', () => {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const listed = new Set(cfg.spotDrops.spots.map((x) => x.id)), present = snap.candidates.filter((c) => listed.has(c.id)).length;
  const n = snap.candidates.length, d = applySpotDrops(snap, cfg.spotDrops);
  assert.ok(d.length >= present);
  assert.equal(snap.candidates.length, n - d.length);
  for (const id of d) assert.match(id, /^cand-(narrows|drain|channel|pass|structure)-/);
});

test('spotDrops: no list or empty doc is a no-op', () => {
  assert.deepEqual(applySpotDrops({ candidates: [{ id: 'cand-narrows-1--1', lat: 1, lng: 1 }] }, null), []);
  assert.deepEqual(applySpotDrops(null, cfg.spotDrops), []);
});

test('spotPins: moves the nearest spot of that kind to the photo-checked point, once; other kinds and far spots stay', () => {
  const doc = { candidates: [
    { id: 'cand-pass-29_0848--95_1191', lat: 29.08483, lng: -95.11913, basis: 'San Luis Pass', depthMeasured: true, depthNote: 'measured, USACE lidar 2016', demFt: { atFt: 4 }, chartFt: [1, 3], flowOutDeg: 118, depthKnown: true, depthQuality: 'bluetopo' },
    { id: 'cand-drain-29_0848--95_1191', lat: 29.08483, lng: -95.11913 },
    { id: 'cand-pass-29_0701--95_1443', lat: 29.0701, lng: -95.1443 },
  ] };
  const pins = { nearFt: 600, spots: [{ kind: 'pass', near: [29.08483, -95.11913], to: [29.08131, -95.12027], why: 'test' }] };
  const r = applySpotPins(doc, pins);
  assert.equal(r.length, 1); assert.match(r[0], /^cand-pass-29_0848--95_1191 \(moved \d+ ft\)$/);
  const c = doc.candidates[0];
  assert.deepEqual([c.lat, c.lng], [29.08131, -95.12027]);
  // Depth, chart band and flow direction were worked out at the old point: cleared, never carried to the new one.
  for (const k of ['depthMeasured', 'depthNote', 'demFt', 'chartFt', 'flowOutDeg']) assert.equal(c[k], undefined, k);
  assert.equal(c.depthKnown, false); assert.equal(c.depthQuality, 'none'); assert.match(c.basis, /depth not measured at this pin/);
  assert.deepEqual([doc.candidates[1].lat, doc.candidates[2].lat], [29.08483, 29.0701]);
  assert.deepEqual(applySpotPins(doc, pins), ['cand-pass-29_0848--95_1191 (already in place)']); // finder placed it: kept as is
  assert.equal((doc.candidates[0].basis.match(/pin moved by hand/g) || []).length, 1);
  assert.deepEqual(applySpotPins(doc, null), []);
});

test('spotPins: config moves San Luis Pass and Cedar Bayou, each with a reason', () => {
  const s = cfg.spotPins.spots;
  assert.deepEqual(s.map((x) => x.name), ['San Luis Pass', 'Cedar Bayou']);
  for (const x of s) { assert.equal(x.kind, 'pass'); assert.ok(x.why && x.near.length === 2 && x.to.length === 2); }
  assert.deepEqual(s.filter((x) => x.keepIfDry).map((x) => x.name), ['Cedar Bayou'], 'only Cedar Bayou skips the topobathy veto (DJ, Dec 9)');
});

test('spotPins: finder path and merge fallback give the same id (the pre-move pin), so logs stay attached', () => {
  const live = { id: 'cand-pass-29_0848--95_1191', lat: 29.08483, lng: -95.11913 };
  assert.equal(spotId('pass', [29.08483, -95.11913]), live.id); // finder: id from idAt, the pin before the hand move
  const doc = { candidates: [{ ...live }] };
  applySpotPins(doc, cfg.spotPins);
  assert.equal(doc.candidates[0].id, live.id);
  assert.deepEqual([doc.candidates[0].lat, doc.candidates[0].lng], cfg.spotPins.spots[0].to);
  assert.deepEqual([doc.candidates[0].depthShallowFt, doc.candidates[0].depthDeepFt], [3, 8]);
});
