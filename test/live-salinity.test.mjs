// Live salinity, two zones only (DJ, Dec 8, option 2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { salinity24h } from '../collector/lib.mjs';
const P = createRequire(import.meta.url)('../site/js/engine.js');

const now = Date.parse('2026-12-08T12:00:00Z');
const rows = (n, v, lastH = 0.5) => Array.from({ length: n }, (_, i) => { const ms = now - (lastH + (n - 1 - i)) * 3600000; return { t: new Date(ms).toISOString().slice(0, 16).replace('T', ' '), s: String(typeof v === 'function' ? v(i) : v) }; });

test('salinity24h: 24 h mean, drops out-of-range, rejects stale and thin', () => {
  const r = salinity24h(rows(30, (i) => (i === 29 ? 99 : 20 + (i % 2))), now);
  assert.equal(r.n, 24); assert.equal(r.ppt, 20.5); assert.equal(r.ageH, 1.5);
  assert.equal(salinity24h(rows(30, 20, 13), now), null); // latest 13 h old
  assert.equal(salinity24h(rows(4, 20), now), null); // fewer than 6
  assert.equal(salinity24h([], now), null);
});

test('config: only Upper (Morgans Point) and Lower Galveston (Eagle Point) are live', () => {
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
  assert.deepEqual(cfg.liveSalinity.stations, { upper_gb: '8770613', lower_gb: '8771013' });
});

test('engine: live today, fades to the monthly normal over 5 days, none without a gauge', () => {
  const hourly = Array.from({ length: 168 }, (_, h) => ({ h, windMph: 8, gustMph: null, windFrom: 160, airF: 65, cloud: 0.3, pressure: 1015 }));
  const tides = [{ h: 2, type: 'H', ft: 1 }, { h: 14, type: 'L', ft: 0 }];
  const opts = { startDate: '2026-12-08', zone: 'lower_gb', center: [29.4, -94.9], utcOffsetH: -6 };
  const live = P.buildDays({ hourly, tides, waterF: [62] }, { ...opts, liveSalinity: { ppt: 10 } });
  const norm = live.days[0].windows.dawn.salinityNormal;
  assert.ok(norm > 10);
  assert.equal(live.days[0].windows.dawn.salinityPpt, 10); assert.equal(live.days[0].windows.dawn.salinityLiveWeight, 1);
  assert.equal(live.days[1].windows.dawn.salinityPpt, Math.round((0.8 * 10 + 0.2 * norm) * 10) / 10);
  assert.equal(live.days[5].windows.dawn.salinityPpt, undefined);
  const off = P.buildDays({ hourly, tides, waterF: [62] }, opts);
  assert.equal(off.days[0].windows.dawn.salinityPpt, undefined);
});
