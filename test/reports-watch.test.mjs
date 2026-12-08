import test from 'node:test';
import assert from 'node:assert/strict';
import { weekOf, isNew } from '../collector/reports-watch.mjs';

test('reports watch: reads the week and only flags weeks after the hold', () => {
  assert.equal(weekOf('<h2>Week of February 25, 2026</h2>'), 'February 25, 2026');
  assert.equal(weekOf('nothing here'), null);
  assert.equal(isNew('February 25, 2026'), false);
  assert.equal(isNew('January 7, 2027'), true);
  assert.equal(isNew(null), false);
});
