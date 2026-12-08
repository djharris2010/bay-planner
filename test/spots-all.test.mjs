import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planRegion, stampAfter } from '../collector/spots-all.mjs';

const DAY = 86400000;
const base = { candAgeMs: 2 * DAY, candStamp: 'v20', shoreStamp: 'v5', candVersion: 'v20', shoreVersion: 'v5' };

test('spot plan: fresh cache with matching stamps is reused', () => {
  assert.deepEqual(planRegion(base), { shoreReset: false, force: false, rebuild: false });
});
test('spot plan: 7+ days old or missing rebuilds without --force', () => {
  assert.deepEqual(planRegion({ ...base, candAgeMs: 8 * DAY }), { shoreReset: false, force: false, rebuild: true });
  assert.equal(planRegion({ ...base, candAgeMs: Infinity }).rebuild, true);
});
test('spot plan: version bump forces a rebuild and a shoreline refetch', () => {
  assert.deepEqual(planRegion({ ...base, candVersion: 'v21', shoreVersion: 'v6' }), { shoreReset: true, force: true, rebuild: true });
});
test('spot plan: a shoreline bump alone also rebuilds the spots', () => {
  assert.deepEqual(planRegion({ ...base, shoreVersion: 'v6' }), { shoreReset: true, force: true, rebuild: true });
});
test('spot plan: a missing stamp (carried over from the old per-region caches) counts as current', () => {
  assert.deepEqual(planRegion({ ...base, candStamp: null, shoreStamp: null }), { shoreReset: false, force: false, rebuild: false });
});

test('version stamp is written only when the run wrote a new cached list', () => {
  const b = { rebuild: true, candVersion: 'v26', before: 1000, after: 2000 };
  assert.equal(stampAfter(b), true);
  assert.equal(stampAfter({ ...b, before: null }), true);            // first list for a region
  assert.equal(stampAfter({ ...b, after: 1000 }), false);            // drop guard kept the old list
  assert.equal(stampAfter({ ...b, after: null }), false);
  assert.equal(stampAfter({ ...b, rebuild: false }), false);
  assert.equal(stampAfter({ ...b, candVersion: '' }), false);
});
test('a partial spot list is cached with a short retry, not dropped', () => {
  const src = readFileSync(new URL('../collector/candidates.mjs', import.meta.url), 'utf8');
  const tail = src.slice(src.indexOf('if (guard.tripped)'));
  assert.match(tail, /await writeFile\(cachePath, JSON\.stringify\(doc\)\);\n  if \(doc\.partial\) \{[\s\S]*?utimes\(cachePath/);
  assert.doesNotMatch(src, /published but not cached/);
});

test('deploy workflow is one job and still saves the hourly forecast archive for 35 days', () => {
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const jobs = yml.slice(yml.indexOf('\njobs:')).match(/^  [a-z-]+:$/gm);
  assert.deepEqual(jobs, ['  refresh:']);
  assert.match(yml, /name: forecast-archive\n\s+path: \/tmp\/forecast-archive\/\n\s+retention-days: 35/);
  assert.match(yml, /actions\/deploy-pages@v4/);
  assert.match(yml, /node test\/smoke\.mjs "https:\/\/djharris2010\.github\.io\/bay-planner\/\?smoke=/);
});
