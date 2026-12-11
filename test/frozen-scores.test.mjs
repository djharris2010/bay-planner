import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compute, cases } from './frozen-scores.mjs';

// Cleanup guard (Dec 11): every spot x 576 weather cases x every species must score exactly as frozen.
// A PR that means to change scores re-freezes (node test/frozen-scores.mjs --update) and says so in the PR.
test('frozen scores: no score moved', () => {
  const want = JSON.parse(readFileSync(new URL('./frozen/scores.json', import.meta.url), 'utf8'));
  const got = compute(), cs = cases(), bad = [];
  assert.equal(want.cases, cs.length, 'weather grid changed; re-freeze');
  for (const sp of Object.keys(want.species)) want.species[sp].forEach((w, i) => {
    const g = got[sp] && got[sp][i];
    if (!g || g.hash !== w.hash) bad.push(sp + ' case ' + i + ' ' + JSON.stringify(cs[i]) + '\n  frozen top 3: ' + w.top.join(' ') + '\n  now top 3:     ' + (g ? g.top.join(' ') : 'none'));
  });
  assert.deepEqual(Object.keys(got).sort(), Object.keys(want.species).sort(), 'species list changed');
  assert.equal(bad.length, 0, bad.length + ' cases moved (first 3):\n' + bad.slice(0, 3).join('\n'));
});
