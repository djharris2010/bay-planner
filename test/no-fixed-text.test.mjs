// DJ, Dec 8: "If it's stagnant text, it needs to go." The page shows labels, units and live data only.
// This guards the fixed sentences removed in the Dec 8 cleanup (and retired-rule wording) from creeping back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = (f) => readFileSync(new URL('../site/' + f, import.meta.url), 'utf8');
const SRC = { 'index.html': read('index.html'), 'js/app.js': read('js/app.js'), 'js/engine.js': read('js/engine.js') };
const GONE = [
  'Big number =', '+ Drop a spot', 'No trips logged yet', 'Sign in to keep your spots', 'Confirm it is a usable ramp',
  'Rankings use the model alone', 'suggested, unverified', 'wind-blown edge, your rule', 'bait stacks', 'stacks bait',
  'Long run (', 'Onshore wind will stain the water'
];

test('no fixed sentences or retired-rule wording in the page, app or engine', () => {
  for (const [f, s] of Object.entries(SRC)) for (const g of GONE) {
    const i = s.indexOf(g);
    // Comments may name a retired rule to explain why it is gone; shown strings may not.
    if (i < 0) continue;
    const line = s.slice(s.lastIndexOf('\n', i) + 1, s.indexOf('\n', i));
    assert.ok(/^\s*(\/\/|\*)/.test(line), `${f}: "${g}" is back in shown text: ${line.trim().slice(0, 120)}`);
  }
});

test('species carry no fixed habitat lines or caveat paragraphs', () => {
  const P = createRequire(import.meta.url)('../site/js/engine.js');
  for (const [k, sp] of Object.entries(P.SPECIES)) {
    assert.equal(sp.caveat, undefined, k + ' caveat');
    assert.equal(sp.note, undefined, k + ' note');
  }
});

test('thumbs never teach the score: learnLog reads the trip and catch log only (DJ, Dec 8)', () => {
  const m = SRC['js/app.js'].match(/function learnLog\(\)\s*\{([^}]*)\}/);
  assert.ok(m, 'learnLog found');
  assert.ok(!/feedback|verdict/.test(m[1]), 'learnLog must not read thumbs verdicts');
});
