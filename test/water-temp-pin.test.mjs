import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { waterTempTryIds } from '../collector/lib.mjs';

const near = [
  { id: '8770613', waterTempListed: true },  // nearest
  { id: '8770808', waterLevel: true },
  { id: '8771013', waterTempListed: true },
  { id: '9999999' }                          // no feed: never tried
];

test('no pin: nearest gauges with a feed, in distance order', () => {
  const r = waterTempTryIds({}, near);
  assert.deepEqual(r.ids, ['8770613', '8770808', '8771013']);
  assert.deepEqual(r.pinned, []);
});

test('pinned list first, then nearest as fallback, no repeats', () => {
  const r = waterTempTryIds({ waterTempStation: ['8771013'] }, near);
  assert.deepEqual(r.ids, ['8771013', '8770613', '8770808']);
  assert.deepEqual(r.pinned, ['8771013']);
});

test('a single pinned id (old form) still works and falls back', () => {
  const r = waterTempTryIds({ waterTempStation: 8771013 }, near);
  assert.deepEqual(r.ids.slice(0, 2), ['8771013', '8770613']);
});

test('config pins (DJ, Dec 9): Trinity reads Eagle Point, Tres Palacios reads Port Lavaca, no other zone pinned', () => {
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
  const pins = Object.fromEntries(cfg.areas.filter((a) => a.waterTempStation).map((a) => [a.id, a.waterTempStation]));
  assert.deepEqual(pins, { trinity: ['8771013'], tres_palacios: ['8773259'] });
});
