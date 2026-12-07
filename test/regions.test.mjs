import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { regionsOf, regionConfig, mergeCandidateDocs, mergeShorelineDocs } from '../collector/lib.mjs';

const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));

test('config regions: every zone belongs to a listed region, and region.bounds covers all of them', () => {
  const regions = regionsOf(cfg), ids = regions.map((r) => r.id);
  assert.ok(regions.length >= 1);
  for (const a of cfg.areas) assert.ok(ids.includes(a.region || ids[0]), `${a.name} region`);
  const [[s, w], [n, e]] = cfg.region.bounds;
  for (const r of regions) assert.ok(r.bounds[0][0] >= s && r.bounds[0][1] >= w && r.bounds[1][0] <= n && r.bounds[1][1] <= e, `${r.id} inside region.bounds`);
});

test('regionConfig: one region keeps every zone and the same box (Phase 0 changes nothing)', () => {
  const only = regionsOf(cfg)[0], rc = regionConfig(cfg, only.id);
  assert.deepEqual(rc.region.bounds, only.bounds);
  if (regionsOf(cfg).length === 1) { assert.equal(rc.areas.length, cfg.areas.length); assert.deepEqual(rc.region.bounds, cfg.region.bounds); }
  assert.throws(() => regionConfig(cfg, 'nope'), /unknown region/);
});

test('regionConfig splits zones by region id; unnamed zones go to the first region', () => {
  const c = { region: { bounds: [[26, -98], [30, -93]] }, regions: [{ id: 'a', bounds: [[29, -96], [30, -94]] }, { id: 'b', bounds: [[26, -98], [28, -97]] }],
    areas: [{ id: 'z1' }, { id: 'z2', region: 'b' }, { id: 'z3', region: 'a' }] };
  assert.deepEqual(regionConfig(c, 'a').areas.map((x) => x.id), ['z1', 'z3']);
  assert.deepEqual(regionConfig(c, 'b').areas.map((x) => x.id), ['z2']);
  assert.deepEqual(regionConfig(c, 'b').region.bounds, [[26, -98], [28, -97]]);
});

test('mergeCandidateDocs: one region passes through unchanged', () => {
  const doc = { generated: '2026-12-07T00:00:00Z', demCheck: { x: 1 }, rules: { perZone: 12 }, sources: { s: { label: 'L', features: 3 } }, problems: ['Dropped a'], partial: false, candidates: [{ id: 'c1' }, { id: 'c2' }] };
  const m = mergeCandidateDocs([{ id: 'upper', doc }]);
  for (const k of ['generated', 'demCheck', 'rules', 'sources', 'problems', 'partial', 'candidates']) assert.deepEqual(m[k], doc[k], k);
  assert.equal(m.regions.upper.spots, 2);
});

test('mergeCandidateDocs: several regions join, dedupe ids, sum sources, prefix problems, carry partial', () => {
  const a = { generated: '2026-12-07T02:00:00Z', sources: { s: { label: 'L', features: 3 } }, problems: ['p1'], candidates: [{ id: 'c1' }, { id: 'c2' }] };
  const b = { generated: '2026-12-07T01:00:00Z', partial: true, sources: { s: { label: 'L', features: 2 }, t: { label: 'T', features: 1 } }, problems: ['p2'], candidates: [{ id: 'c2' }, { id: 'c3' }] };
  const m = mergeCandidateDocs([{ id: 'a', doc: a }, { id: 'b', doc: b }]);
  assert.deepEqual(m.candidates.map((c) => c.id), ['c1', 'c2', 'c3']);
  assert.equal(m.sources.s.features, 5); assert.equal(m.sources.t.features, 1);
  assert.deepEqual(m.problems, ['a: p1', 'b: p2']);
  assert.equal(m.partial, true); assert.equal(m.generated, '2026-12-07T01:00:00Z');
});

test('mergeShorelineDocs: lines join, bounds grow, oldest fetch time kept', () => {
  const m = mergeShorelineDocs([
    { id: 'a', doc: { fetched: '2026-12-07T02:00:00Z', bounds: [[29, -96], [30, -94]], tidalLakes: ['Clear Lake'], lines: [[[29.5, -95]]] } },
    { id: 'b', doc: { fetched: '2026-12-06T02:00:00Z', bounds: [[26, -98], [28, -97]], tidalLakes: ['Clear Lake', 'Baffin'], lines: [[[27, -97.5]]] } }
  ]);
  assert.equal(m.lines.length, 2); assert.deepEqual(m.bounds, [[26, -98], [30, -94]]);
  assert.deepEqual(m.tidalLakes, ['Clear Lake', 'Baffin']); assert.equal(m.fetched, '2026-12-06T02:00:00Z');
});
