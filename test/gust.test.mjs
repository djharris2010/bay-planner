// Real NWS gust forecast (DJ, Dec 8): no invented gust; boat call stays on sustained wind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');
const mk = (gust) => Array.from({ length: 48 }, (_, h) => ({ h, windMph: 12, gustMph: gust(h), windFrom: 160, airF: 70, cloud: 0.3, pressure: 1015 }));
const tides = [{ h: 2, type: 'H', ft: 1 }, { h: 12, type: 'L', ft: 0 }, { h: 26, type: 'H', ft: 1 }, { h: 36, type: 'L', ft: 0 }];

test('gust = the NWS gust forecast in the window, never wind x1.3', () => {
  const b = P.buildDays({ hourly: mk((h) => (h === 7 ? 21 : 17)), tides, waterF: [65] }, {});
  assert.equal(b.days[0].windows.dawn.gustMph, 21);
  assert.equal(b.days[0].windows.midday.gustMph, 17);
});

test('no NWS gust -> null, and the boat call is the same', () => {
  const none = P.buildDays({ hourly: mk(() => null), tides, waterF: [65] }, {});
  const big = P.buildDays({ hourly: mk(() => 35), tides, waterF: [65] }, {});
  assert.equal(none.days[0].windows.dawn.gustMph, null);
  assert.equal(none.days[0].summary.boat, big.days[0].summary.boat);
});
