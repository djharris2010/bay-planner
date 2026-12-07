import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slimForecast } from '../collector/forecast-archive.mjs';
import { pickByLead, matchTides, scoreDay, summarize, toCsv, fromCsv, boatCall, hourlyBins, localWall, TRUTH } from '../collector/forecast-check.mjs';

const config = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
const area = config.areas.find((a) => a.id === 'west_bay');

// A 3-day forecast starting Dec 10 local: 18 mph all day, air 60 F, pressure 1020.
function fakeData(generatedAt, startDate = '2026-12-10', mph = 18) {
  const hourly = [...Array(72)].map((_, h) => ({ h, windMph: mph, gustMph: null, windFrom: 180, airF: 60, cloud: 0.2, pressure: 1020, known: true }));
  return {
    generatedAt, startDate, nDays: 3,
    areas: { west_bay: { id: 'west_bay', name: area.name, sources: { forecast: { issued: generatedAt }, tides: { station: '8771486' }, waterTemp: { station: '8771486', f: 65 } },
      hourly, tides: [{ h: 9, type: 'L', ft: -0.2, t: `${startDate} 09:00` }, { h: 18, type: 'H', ft: 1.0, t: `${startDate} 18:00` }], waterF: [65, 64, 63],
      waterLevel: { station: '8771486', t: `${startDate} 03:00`, offsetFt: 0.5 } } }
  };
}

test('slim archive keeps NWS hours, tides, boat call per day and drops uncovered hours', () => {
  const d = fakeData('2026-12-10T08:00:00Z');
  d.areas.west_bay.hourly[0].known = false;
  const s = slimForecast({ config, data: d, dayScores: false });
  const z = s.areas.west_bay;
  assert.equal(s.v, 1);
  assert.equal(z.hourly.length, 71);
  assert.deepEqual(z.hourly[0], [1, 18, 180, 60, 1020]);
  assert.equal(z.days[0].boat, 'caution');
  assert.equal(z.waterLevel.offsetFt, 0.5);
  assert.deepEqual(z.tides[1], ['2026-12-10 18:00', 'H', 1.0]);
});

test('lead picking: lead 0 only before 06:00 local, otherwise the last one each earlier day', () => {
  const a = [
    { generatedAt: '2026-12-10T10:00:00Z' }, // Dec 10 04:00 CT -> lead 0
    { generatedAt: '2026-12-10T13:00:00Z' }, // Dec 10 07:00 CT -> too late for lead 0
    { generatedAt: '2026-12-09T20:00:00Z' }, // Dec 9 14:00 CT
    { generatedAt: '2026-12-10T03:00:00Z' }, // Dec 9 21:00 CT -> lead 1 (latest that day)
    { generatedAt: '2026-12-01T03:00:00Z' }  // too old
  ];
  const p = pickByLead(a, '2026-12-10');
  assert.deepEqual(Object.keys(p).sort(), ['0', '1']);
  assert.equal(p[0].generatedAt, '2026-12-10T10:00:00Z');
  assert.equal(p[1].generatedAt, '2026-12-10T03:00:00Z');
  assert.equal(localWall('2026-12-10T03:00:00Z'), '2026-12-09 21:00');
});

test('observed tide turns are matched to the table within 3 hours', () => {
  const series = [];
  for (let m = 0; m < 24 * 60; m += 6) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
    // High at 19:00 (an hour late), 0.5 ft above a 1.0 ft table.
    series.push([`2026-12-10 ${hh}:${mm}`, 1.5 - Math.abs(m - 19 * 60) / 600]);
  }
  const [h] = matchTides(series, [['2026-12-10 18:00', 'H', 1.0]]);
  assert.ok(Math.abs(h.timeMin - 60) <= 6);
  assert.ok(Math.abs(h.obsFt - 1.5) < 0.05);
});

test('scoreDay compares the 06-17 wind, boat call, tides and water temp by lead', () => {
  const archives = [slimForecast({ config, data: fakeData('2026-12-10T03:00:00Z'), dayScores: false })];
  const g = {};
  for (let h = 0; h < 24; h++) g[`2026-12-10 ${String(h).padStart(2, '0')}`] = { w: 12, air: 62, p: 1019 };
  const wl = [];
  for (let m = 0; m < 24 * 60; m += 6) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0'), mm = String(m % 60).padStart(2, '0');
    wl.push([`2026-12-10 ${hh}:${mm}`, 1.5 - Math.abs(m - 18 * 60) / 600]);
  }
  const obs = { gauge: { [TRUTH.west_bay.gauge]: g }, asos: {}, waterLevel: { '8771486': wl }, waterTemp: { '8771486': { '2026-12-10': 66 } } };
  const preds = { '8771486': [['2026-12-10 18:00', 'H', 1.0]] };
  const rows = scoreDay({ date: '2026-12-10', archives, obs, preds });
  const r = rows.find((x) => x.zone === 'west_bay');
  assert.equal(r.lead, 1);
  assert.equal(r.fcWind, 18); assert.equal(r.obsWind, 12); assert.equal(r.windErr, 6);
  assert.equal(r.boatFc, 'caution'); assert.equal(r.boatObs, 'go');
  assert.equal(r.waterFc, 65); assert.equal(r.waterObs, 66);
  assert.equal(r.pressErr, 1);
  assert.equal(r.tideN, 1);
  assert.ok(r.tideHtBias > 0.45);
  assert.ok(r.tideHtMaeAdj < r.tideHtMae); // adding the live +0.5 ft offset helps

  const csv = toCsv(rows);
  assert.deepEqual(fromCsv(csv)[0].windErr, 6);
  const s = summarize(fromCsv(csv));
  assert.match(s, /\| 1 \| 1 \| \+6\.0 mph \| 6\.0 mph \| 0% \| 1 \| 0 \|/);
  assert.match(s, /2026-12-10 west_bay: forecast 18 mph \(caution\), measured 12 mph \(go\)/);
});

test('boat call uses the 15 / 20 lines and hourly bins centre on the hour', () => {
  const b = { greenMph: 15, amberMph: 20 };
  assert.equal(boatCall(15, b), 'go'); assert.equal(boatCall(15.1, b), 'caution'); assert.equal(boatCall(20.1, b), 'stay');
  const bins = hourlyBins([['2026-12-10 05:36', 10], ['2026-12-10 06:24', 20], ['2026-12-10 06:36', 30]]);
  assert.equal(bins['2026-12-10 06'], 15);
  assert.equal(bins['2026-12-10 07'], 30);
});
