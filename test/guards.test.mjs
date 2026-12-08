import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flowGuard, localStampAgeH } from '../collector/lib.mjs';

const pn = (n, withFlow) => Array.from({ length: n }, (_, i) => ({ id: (i % 2 ? 'cand-pass-' : 'cand-narrows-') + i, ...(i < withFlow ? { flowOutDeg: (i * 37) % 360 } : {}) }));

test('flow guard: passes when most passes and narrows carry a direction', () => {
  const g = flowGuard([...pn(61, 59), { id: 'cand-drain-1' }, { id: 'cand-reef-2' }]);
  assert.equal(g.ok, true); assert.equal(g.n, 61); assert.equal(g.withFlow, 59);
});
test('flow guard: fails when the direction fell off the list (the Dec 8 miss)', () => {
  const g = flowGuard(pn(61, 0));
  assert.equal(g.ok, false); assert.match(g.reason, /0 of 61/);
  assert.equal(flowGuard(pn(61, 30)).ok, false);
  assert.equal(flowGuard(pn(61, 31)).ok, true);
});
test('flow guard: a direction of 0 degrees counts, and too few passes to judge is not a failure', () => {
  assert.equal(flowGuard([{ id: 'cand-pass-a', flowOutDeg: 0 }, ...pn(5, 5)]).withFlow, 6);
  assert.equal(flowGuard(pn(4, 0)).ok, true);
  assert.equal(flowGuard([]).ok, true);
  assert.equal(flowGuard(undefined).ok, true);
});
test('gauge stamp age: local stamp against the same local clock, winter and summer', () => {
  assert.equal(localStampAgeH('2026-12-08 13:12', Date.parse('2026-12-08T21:12:00Z')), 2);   // CST, UTC-6
  assert.equal(localStampAgeH('2026-07-08 13:12', Date.parse('2026-07-08T20:12:00Z')), 2);   // CDT, UTC-5
  assert.equal(localStampAgeH('2026-12-05 06:00', Date.parse('2026-12-08T12:00:00Z')), 72);
  assert.equal(localStampAgeH('', Date.now()), null);
  assert.equal(localStampAgeH(undefined, Date.now()), null);
});
test('collector skips a stale water temperature reading, and both workflows run the spot check before the page ships', () => {
  const c = readFileSync(new URL('../collector/collect.mjs', import.meta.url), 'utf8');
  assert.match(c, /ageH == null \|\| ageH > wtMaxAgeH\) \{[^}]*continue; \}/);
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.waterTemp.maxAgeH, 12);
  const pages = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  assert.ok(pages.indexOf('collector/check-spots.mjs') > pages.indexOf('collector/merge-regions.mjs'));
  assert.ok(pages.indexOf('collector/check-spots.mjs') < pages.indexOf('actions/deploy-pages'));
  assert.match(readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8'), /collector\/check-spots\.mjs/);
});
