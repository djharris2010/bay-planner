import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applySpotDrops, applySpotPins, spotId, lastListIds } from '../collector/lib.mjs';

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

test('spotDrops: config list (15 narrows, 34 drains and channel edges, then 45 from the coast sweep, then 5 PR 93 adds, then 1 re-placed pin, then 32 structure pins, then 1 grass pin, then 9 grass pins from pre-2000 seagrass surveys), each unique with a reason', () => {
  const s = cfg.spotDrops.spots;
  assert.equal(s.length, 142);
  assert.equal(new Set(s.map((x) => x.id)).size, 142);
  for (const x of s) { assert.match(x.id, /^cand-(narrows|drain|channel|pass|structure|grass)-/); assert.ok(x.why && isFinite(x.lat) && isFinite(x.lng)); }
  assert.deepEqual(s.filter((x) => /^cand-pass-/.test(x.id)).map((x) => x.id), ['cand-pass-28_7290--95_6929'], 'only Brown Cedar Cut (sanded shut)');
  assert.equal(s.filter((x) => /^cand-narrows-/.test(x.id)).length, 18);
});

test('spotDrops: on the snapshot, every listed spot still there is dropped and nothing else of another kind', () => {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const listed = new Set(cfg.spotDrops.spots.map((x) => x.id)), present = snap.candidates.filter((c) => listed.has(c.id)).length;
  const n = snap.candidates.length, d = applySpotDrops(snap, cfg.spotDrops);
  assert.ok(d.length >= present);
  assert.equal(snap.candidates.length, n - d.length);
  for (const id of d) assert.match(id, /^cand-(narrows|drain|channel|pass|structure|grass)-/);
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

test('spotDrops moved twins (Dec 9): the pond drain that moved 0.3 mi is held; live pins and other kinds are not', () => {
  const drops = { nearFt: 300, spots: [{ id: 'cand-drain-29_5847--94_9218', lat: 29.58492, lng: -94.92214 }] };
  const mk = () => ({ candidates: [
    { id: 'cand-drain-29_5814--94_9263', lat: 29.5814, lng: -94.9263 }, // today's case: new id, ~1500 ft away
    { id: 'cand-drain-29_5800--94_9230', lat: 29.5800, lng: -94.9230 }, // a drain already on the last list: never touched
    { id: 'cand-channel-29_5830--94_9230', lat: 29.5830, lng: -94.9230 }, // another kind: never touched
    { id: 'cand-drain-29_6200--94_9218', lat: 29.62, lng: -94.9218 } // new but 2.5 mi away
  ] });
  const knownIds = new Set(['cand-drain-29_5800--94_9230', 'cand-channel-29_5830--94_9230']);
  let doc = mk(), twins = [];
  assert.deepEqual(applySpotDrops(doc, drops, { knownIds, twins }), ['cand-drain-29_5814--94_9263']);
  assert.equal(twins.length, 1);
  assert.match(twins[0], /^cand-drain-29_5814--94_9263 \(\d+ ft from cand-drain-29_5847--94_9218\)$/);
  assert.equal(doc.candidates.length, 3);
  // The listed id is still in this run (its pin did not move): nothing is held.
  doc = mk(); doc.candidates.push({ id: 'cand-drain-29_5847--94_9218', lat: 29.584, lng: -94.95 }); twins = [];
  applySpotDrops(doc, drops, { knownIds, twins });
  assert.deepEqual(twins, []);
  // Without a last list the rule is off.
  doc = mk(); twins = [];
  assert.deepEqual(applySpotDrops(doc, drops, { twins }), []);
});

test('spotDrops moved twins: on the snapshot with its own ids as the last list, no spot is held', () => {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const knownIds = new Set(snap.candidates.map((c) => c.id)), twins = [];
  applySpotDrops(snap, cfg.spotDrops, { knownIds, twins });
  assert.deepEqual(twins, []);
});

test('moved twins: the live list wins over a stale snapshot, so a pin already live is never held', () => {
  const drops = { nearFt: 300, spots: [{ id: 'cand-drain-29_5847--94_9218', lat: 29.58492, lng: -94.92214 }] };
  const live = { candidates: [{ id: 'cand-drain-29_5814--94_9263', lat: 29.5814, lng: -94.9263 }] }; // already published
  const staleSnap = { candidates: [{ id: 'cand-reef-1--1', lat: 1, lng: 1 }] }; // lags: does not have it
  const last = lastListIds(live, staleSnap);
  assert.equal(last.from, 'live list');
  const doc = { candidates: [{ id: 'cand-drain-29_5814--94_9263', lat: 29.5814, lng: -94.9263 }] }, twins = [];
  applySpotDrops(doc, drops, { knownIds: last.ids, twins });
  assert.deepEqual(twins, []);
  assert.equal(lastListIds(null, staleSnap).from, 'repo snapshot');
  assert.equal(lastListIds(null, null), null);
  assert.equal(lastListIds({ candidates: [] }, staleSnap).from, 'repo snapshot');
});

test('moved twins: an id on spotDrops.keep is released (photo-checked, DJ OK)', () => {
  const drops = { nearFt: 300, keep: [{ id: 'cand-drain-29_5814--94_9263', why: 'test' }], spots: [{ id: 'cand-drain-29_5847--94_9218', lat: 29.58492, lng: -94.92214 }] };
  const doc = { candidates: [{ id: 'cand-drain-29_5814--94_9263', lat: 29.5814, lng: -94.9263 }] }, twins = [];
  assert.deepEqual(applySpotDrops(doc, drops, { knownIds: new Set(), twins }), []);
  assert.deepEqual(twins, []);
  for (const k of cfg.spotDrops.keep || []) assert.ok(/^cand-[a-z]+-/.test(k.id) && k.why, 'each keep entry has an id and a why');
});
