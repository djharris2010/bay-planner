// Bait line (DJ, Dec 9): bait class by species x water temp (TPWD report bands), weight from fish depth, wind, current.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');
const cfg = (species) => Object.assign({}, P.DEFAULT_CONFIG, { species });
const cond = (waterF, windMph) => ({ waterF, windMph, windFromDeg: 0, tideStage: 'rising', month: 12, phase: 'stable', hour: 9, airF: 60, pressureHpa: 1018, cloud: 0.3, horizonDays: 0 });
const spot = (o) => Object.assign({ id: 't', type: 'shell_edge', bottom: 'shell', depthShallowFt: 2, depthDeepFt: 5, depthQuality: 'bluetopo', orientationDeg: 90 }, o);

test('bait class follows the TPWD water-temp bands', () => {
  assert.match(P.baitLine(spot(), cond(58, 8), cfg('trout')).text, /^shrimp or plastic/);
  assert.match(P.baitLine(spot(), cond(70, 8), cfg('trout')).text, /^shrimp under a cork/);
  assert.match(P.baitLine(spot(), cond(50, 8), cfg('redfish')).text, /^shrimp or cut bait/);
  assert.match(P.baitLine(spot(), cond(60, 8), cfg('drum')).text, /^cut crab or shrimp/);
  assert.equal(P.baitLine(spot(), { waterF: null }, cfg('trout')), null);
});

test('weight from fish depth, one size heavier in wind or current', () => {
  // trout target 5.5 ft at 58 F; deep side 5 ft -> fish 5 ft -> 1/8 oz
  const b = P.baitLine(spot(), cond(58, 8), cfg('trout'));
  assert.equal(b.weight, '1/8 oz'); assert.equal(b.fishFt, 5);
  assert.equal(P.baitLine(spot({ depthDeepFt: 2 }), cond(58, 8), cfg('trout')).weight, '1/16 oz');
  assert.equal(P.baitLine(spot(), cond(58, 8), cfg('trout'), { windAvgMph: 16 }).weight, '1/4 oz');
  assert.equal(P.baitLine(spot({ type: 'cut' }), cond(58, 8), cfg('trout')).weight, '1/4 oz');
  assert.equal(P.baitLine(spot({ type: 'cut' }), Object.assign(cond(58, 8), { tideStage: 'slack' }), cfg('trout')).weight, '1/8 oz');
  for (const [ft, oz] of [[2.7, '1/16 oz'], [2.8, '1/8 oz'], [3, '1/8 oz'], [5.7, '1/8 oz'], [5.8, '1/4 oz'], [6, '1/4 oz']]) {
    const s = spot({ depthDeepFt: ft });
    const c = cond(50, 8); // trout target 6.5 ft at 50 F, so fish depth = deep side
    assert.equal(P.baitLine(s, c, cfg('trout')).weight, oz, ft + ' ft');
  }
  assert.equal(P.baitLine(spot({ depthQuality: 'none' }), cond(58, 8), cfg('trout')).weight, '1/8-1/4 oz');
  assert.equal(P.baitLine(spot({ type: 'cut' }), Object.assign(cond(58, 8), { tideStage: 'unknown' }), cfg('trout')).weight, '1/8 oz');
  // shown depth and weight agree: 5.8 ft prints ~6 ft and gets the 6 ft weight
  assert.match(P.baitLine(spot({ depthDeepFt: 5.8 }), cond(50, 8), cfg('trout')).text, /1\/4 oz.*fish ~6 ft/);
});

test('cork rigs give a leader of fish depth minus 1 ft, 1.5-4 ft', () => {
  const b = P.baitLine(spot({ depthDeepFt: 8 }), cond(70, 8), cfg('trout')); // target 4 ft at 66-75 F
  assert.match(b.text, /3 ft leader/); assert.doesNotMatch(b.text, / oz/);
  assert.match(P.baitLine(spot(), cond(60, 8), cfg('drum')).text, /sinker/);
  assert.match(P.baitLine(spot({ depthQuality: 'dem' }), cond(58, 8), cfg('trout')).text, /interpolated/);
  assert.doesNotMatch(P.baitLine(spot({ depthQuality: 'none' }), cond(58, 8), cfg('trout')).text, /fish ~/);
});

test('bait on the bottom gets its own heavier sinker scale; plastic keeps the jig scale', () => {
  const drum = P.baitLine(spot({ depthDeepFt: 2 }), cond(60, 8), cfg('drum'));
  assert.equal(drum.weight, '1/8 oz'); assert.match(drum.text, /1\/8 oz sinker/); assert.doesNotMatch(drum.text, /1\/16/);
  assert.equal(P.baitLine(spot({ depthDeepFt: 8 }), cond(50, 8), cfg('drum')).sinker, '1/2 oz');
  const trout = P.baitLine(spot(), cond(58, 8), cfg('trout'));
  assert.match(trout.text, /1\/8 oz jighead \(bait: 1\/4 oz sinker\)/);
  assert.equal(P.baitLine(spot({ depthQuality: 'none' }), cond(60, 8), cfg('drum')).weight, '1/4-1/2 oz');
});

