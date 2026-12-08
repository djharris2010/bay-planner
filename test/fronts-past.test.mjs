// Fronts before day 0 (review, Dec 8): a front that passed overnight must still make the next morning "post-front".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');
import { openMeteoRows } from '../collector/lib.mjs';

const row = (warm) => ({ windMph: warm ? 10 : 18, windFrom: warm ? 160 : 350, airF: warm ? 72 : 55, cloud: 0.2, pressure: warm ? 1010 : 1022 });
// Front at hour -5 (19:00 yesterday): southerly warm before it, northerly cold after.
const past = Array.from({ length: 96 }, (_, k) => row(k < 91));
const hourly = Array.from({ length: 72 }, () => row(false));
const tides = [{ h: 2, type: 'H', ft: 1.2 }, { h: 9, type: 'L', ft: 0.2 }, { h: 16, type: 'H', ft: 1.1 }, { h: 26, type: 'L', ft: 0.3 }, { h: 40, type: 'H', ft: 1.2 }, { h: 52, type: 'L', ft: 0.2 }, { h: 64, type: 'H', ft: 1.1 }, { h: 76, type: 'L', ft: 0.3 }];
const opts = { startDate: '2026-12-08', center: [29.3, -94.9], utcOffsetH: -6, zone: 'west_bay' };

test('front that passed last night is seen with past hours', () => {
  const b = P.buildDays({ hourly, past, tides, waterF: [60] }, opts);
  assert.deepEqual(b.fronts, [-6]); // detector fires an hour early when 2 of the next 3 hours are northerly
  const dawn = b.days[0].windows.dawn;
  assert.equal(dawn.phase, 'post'); assert.equal(dawn.hoursSinceFront, 7.5 + 6);
  assert.equal(b.days[2].windows.dawn.phase, 'warming');
  assert.equal(b.days[0].summary.frontToday, false);
});

test('without past hours the same morning reads stable (old behavior, still the fallback)', () => {
  const b = P.buildDays({ hourly, tides, waterF: [60] }, opts);
  assert.deepEqual(b.fronts, []);
  assert.equal(b.days[0].windows.dawn.phase, 'stable');
});

test('frontChecks reads pressure across the midnight join', () => {
  const [k] = P.frontChecks(hourly, [-5], past);
  assert.equal(k.h, -5); assert.equal(k.confirmed, true); assert.equal(k.riseHpa, 12);
});

test('openMeteoRows maps unix hours onto the plan grid, negative before midnight', () => {
  const start = Date.UTC(2026, 11, 8, 6);
  const t = [-2, -1, 0, 1].map((h) => start / 1000 + h * 3600);
  const rows = openMeteoRows({ hourly: { time: t, temperature_2m: [60, 59, 58, 57], wind_speed_10m: [5, 6, 7, 8], wind_direction_10m: [10, 20, 30, 40], cloud_cover: [50, null, 0, 100], pressure_msl: [1015, 1016, null, 1018] } }, start, 2, 1);
  assert.deepEqual([...rows.keys()], [-2, -1, 0]);
  assert.equal(rows.get(-1).cloud, 0.5); assert.equal(rows.get(0).pressure, null); assert.equal(rows.get(-2).windFrom, 10);
});
