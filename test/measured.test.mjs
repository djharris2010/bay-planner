import test from 'node:test';
import assert from 'node:assert/strict';
import { catchWindow, needsMeasuring, stationsFor, windSummary, tideSummary, waterSummary } from '../collector/measured.mjs';

test('measured: window, who needs measuring, retries', () => {
  const d = { fishedAt: '2026-12-08T13:00:00Z', hoursFished: 3 };
  const w = catchWindow(d); assert.equal(w.end - w.start, 3 * 3600000);
  assert.equal(catchWindow({ fishedAt: '2026-12-08T13:00:00Z' }).hours, 1);
  const t = Date.parse('2026-12-08T16:10:00Z');
  assert.equal(needsMeasuring({ data: d }, t), false, 'window over less than 30 min ago');
  assert.equal(needsMeasuring({ data: d }, t + 30 * 60000), true);
  assert.equal(needsMeasuring({ data: d, deleted: true }, t + 3600000), false);
  const done = { ...d, measured: { at: '2026-12-08T17:00:00Z', missing: [] } };
  assert.equal(needsMeasuring({ data: done }, t + 7200000), false);
  const part = { ...d, measured: { at: '2026-12-08T17:00:00Z', missing: ['waterTemp'] } };
  assert.equal(needsMeasuring({ data: part }, Date.parse('2026-12-08T19:00:00Z')), true, 'partial retried');
  assert.equal(needsMeasuring({ data: part }, Date.parse('2026-12-11T19:00:00Z')), false, 'gives up after 48 h');
  assert.equal(needsMeasuring({ data: { at: '2026-12-01T00:00:00Z' } }, t), true, 'catch without fishedAt uses logged time (back-fill)');
});

test('measured: stations nearest the catch within 30 mi', () => {
  const area = { nearbyStations: [{ id: 'far', lat: 30, lng: -94 }, { id: 'b', lat: 29.3, lng: -94.8 }, { id: 'a', lat: 29.25, lng: -94.9 }] };
  assert.deepEqual(stationsFor([29.24, -94.9], area).map((s) => s.id), ['a', 'b']);
});

test('measured: wind, tide and water summaries', () => {
  const w = windSummary([{ s: '10', d: '350', g: '14' }, { s: '10', d: '10', g: '16' }, { s: '', d: '', g: '' }]);
  assert.equal(w.mph, 11.5); assert.equal(w.fromDeg, 0); assert.equal(w.gustMph, 18.4);
  assert.equal(windSummary([{ s: '5', d: '90' }]), null, 'one reading is not enough');
  const lv = (a) => a.map((v) => ({ v: String(v) }));
  assert.equal(tideSummary(lv([0.5, 0.6, 0.7, 0.8])).stage, 'rising');
  assert.equal(tideSummary(lv([0.8, 0.7, 0.6, 0.5])).stage, 'falling');
  assert.equal(tideSummary(lv([0.5, 0.7, 0.7, 0.52])).stage, 'turning');
  assert.equal(tideSummary(lv([0.5, 0.52, 0.51, 0.53])).stage, 'slack');
  assert.equal(tideSummary(lv([0.5, 0.6])), null);
  assert.equal(waterSummary(lv([60, 62, ''])).f, 61);
});

test('side fished vs the wind', async () => {
  const P = (await import('../site/js/engine.js')).default;
  assert.equal(P.sideVsWind('SE', 135, 12), 'windward'); assert.equal(P.sideVsWind('NW', 135, 12), 'lee');
  assert.equal(P.sideVsWind('NE', 135, 12), 'crosswind'); assert.equal(P.sideVsWind('SE', 135, 2), null, 'calm');
  assert.equal(P.sideVsWind(null, 135, 12), null);
});
