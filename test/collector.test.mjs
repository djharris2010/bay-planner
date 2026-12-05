import test from 'node:test';
import assert from 'node:assert/strict';
import { durationHours, localStampToH, localMidnightMs, localDate, expandLayer, fillGaps, nwsToHourly, coopsHilo, nearestStations, projectWater } from '../collector/lib.mjs';
import { nwsGridFixture, hiloFixture } from './fixtures.mjs';

test('ISO durations', () => {
  assert.equal(durationHours('PT1H'), 1);
  assert.equal(durationHours('PT6H'), 6);
  assert.equal(durationHours('P1DT3H'), 27);
  assert.equal(durationHours('PT30M'), 0.5);
});

test('Chicago local midnight', () => {
  assert.equal(new Date(localMidnightMs('2026-12-05')).toISOString(), '2026-12-05T06:00:00.000Z'); // CST
  assert.equal(new Date(localMidnightMs('2026-07-04')).toISOString(), '2026-07-04T05:00:00.000Z'); // CDT
  assert.equal(localDate(Date.parse('2026-12-05T03:54:00Z')), '2026-12-04'); // still Dec 4 in Houston
});

test('local tide stamps to forecast hours', () => {
  assert.equal(localStampToH('2026-12-05 03:30', '2026-12-05'), 3.5);
  assert.equal(localStampToH('2026-12-07 00:00', '2026-12-05'), 48);
});

test('NWS layers expand to hourly with unit conversion', () => {
  const start = Date.parse('2026-12-05T06:00:00Z');
  const w = expandLayer({ uom: 'wmoUnit:km_h-1', values: [{ validTime: '2026-12-05T06:00:00+00:00/PT2H', value: 10 }] }, start, 4);
  assert.ok(Math.abs(w[0] - 6.21371) < 1e-4); assert.ok(Math.abs(w[1] - 6.21371) < 1e-4); assert.equal(w[2], null);
  const r = expandLayer({ uom: 'wmoUnit:mm', values: [{ validTime: '2026-12-05T06:00:00+00:00/PT2H', value: 25.4 }] }, start, 4, 'split');
  assert.equal(r[0], 0.5); assert.equal(r[1], 0.5);
  const t = expandLayer({ uom: 'wmoUnit:degC', values: [{ validTime: '2026-12-05T06:00:00+00:00/PT1H', value: 20 }] }, start, 1);
  assert.equal(t[0], 68);
});

test('gap fill carries nearest value and counts it', () => {
  const f = fillGaps([null, 2, null, 4, null]);
  assert.deepEqual(f.values, [2, 2, 2, 4, 4]); assert.equal(f.filled, 3);
});

test('nwsToHourly builds the engine contract', () => {
  const start = Date.parse('2026-12-05T06:00:00Z');
  const r = nwsToHourly(nwsGridFixture(), start, 168);
  assert.equal(r.hourly.length, 168);
  const h0 = r.hourly[0];
  assert.deepEqual(Object.keys(h0).sort(), ['airF', 'cloud', 'gustMph', 'h', 'known', 'pressure', 'windFrom', 'windMph'].sort());
  assert.equal(h0.windMph, 9.3); assert.equal(h0.windFrom, 180); assert.equal(h0.airF, 71.6); assert.equal(h0.cloud, 0.4); assert.equal(h0.pressure, null);
  assert.equal(r.coveredHours, 156); assert.equal(r.hourly[167].known, false);
  assert.equal(r.rain[0].pct, 60); assert.equal(r.rain[0].inches, 0.4); assert.equal(r.rain[2].pct, 10);
});

test('CO-OPS hilo predictions', () => {
  const t = coopsHilo(hiloFixture, '2026-12-05');
  assert.equal(t.length, 7);
  assert.deepEqual(t[0], { h: 2, type: 'H', ft: 1.5, t: '2026-12-05 02:00' });
  assert.equal(t[4].h, 33);
});

test('nearest stations sort and filter by distance', () => {
  const list = [{ id: 'far', name: 'Far', lat: 30.5, lng: -94 }, { id: 'near', name: 'Near', lat: 29.2, lng: -95 }, { id: 'bad', name: 'Bad', lat: 'x', lng: 0 }];
  const n = nearestStations(list, [29.19, -94.99], 30);
  assert.deepEqual(n.map((s) => s.id), ['near']);
  assert.ok(n[0].miles < 1);
});

test('water temp: day 0 measured, later days damped from air trend', () => {
  const hourly = Array.from({ length: 72 }, (_, h) => ({ airF: h < 24 ? 70 : 60 }));
  assert.deepEqual(projectWater(65, hourly, 3), [65, 62, 62]);
  assert.equal(projectWater(null, hourly, 3), null);
});

import { parseRamps } from '../collector/lib.mjs';
test('ramps parse from an ArcGIS query (TPWD fields)', () => {
  const t = parseRamps([{ attributes: { AccessType: 'Bay/Beach', AccessTypeDescription: 'Galveston Island State Park - Oak Bayou' }, geometry: { x: -94.9571, y: 29.2048 } }]);
  assert.equal(t[0].name, 'Galveston Island State Park - Oak Bayou'); assert.equal(t[0].note, 'Bay/Beach');
  const r = parseRamps([{ attributes: { name: 'Eight Mile Road', descriptio: '2 lanes' }, geometry: { x: -94.95, y: 29.24 } }, { attributes: {}, geometry: { x: -95, y: 29 } }, { attributes: { name: 'no geom' } }]);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { name: 'Eight Mile Road', note: '2 lanes', address: null, lat: 29.24, lng: -94.95 });
  assert.equal(r[1].name, 'Public ramp');
});
