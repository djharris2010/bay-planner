// Writes a SYNTHETIC latest.json for previewing the page offline. Not real data.
// Usage: node test/make-demo-data.mjs <out.json>
import { writeFileSync, readFileSync } from 'node:fs';
import { nwsToHourly, coopsHilo, projectWater, localMidnightMs } from '../collector/lib.mjs';
import { nwsGridFixture, hiloFixture } from './fixtures.mjs';
const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
const startDate = '2026-12-05';
const r = nwsToHourly(nwsGridFixture(), localMidnightMs(startDate), 168);
const tides = coopsHilo(hiloFixture, startDate);
const out = { generatedAt: new Date().toISOString(), startDate, timeZone: cfg.timeZone, nDays: 7, networkOk: { nws: true, coops: true }, areas: {} };
for (const a of cfg.areas) {
  out.areas[a.id] = {
    id: a.id, name: a.name, problems: ['DEMO DATA: synthetic, not a forecast'],
    sources: { forecast: { name: 'DEMO', office: 'DEMO', issued: out.generatedAt }, tides: { station: 'DEMO', stationName: 'Demo station', miles: 3 }, waterTemp: { station: 'DEMO', stationName: 'Demo gauge', miles: 3, f: 61, t: '2026-12-05 06:00' } },
    nearbyStations: [{ id: 'DEMO', name: 'Demo station', miles: 3, lat: a.center[0] + 0.02, lng: a.center[1] + 0.02, tidePredictions: true, waterLevel: true, waterTempListed: true }],
    hourly: r.hourly.map((h, i) => ({ ...h, pressure: Math.round((1016 - 6 * Math.sin(i / 20)) * 10) / 10 })), rain: r.rain, tides, waterF: projectWater(61, r.hourly, 7),
    waterLevel: { station: 'DEMO', stationName: 'Demo gauge', miles: 3, t: '2026-12-05 06:00', observedFt: 0.4, predictedFt: 0.9, offsetFt: -0.5, points: 10 },
    barometer: { station: 'DEMO', stationName: 'Demo gauge', hPa: 1018.2, t: '2026-12-05 06:00' }
  };
  out.areas[a.id].sources.forecast.office = 'HGX';
  out.areas[a.id].sources.pressure = { name: 'DEMO' };
}
out.ramps = [{ name: 'Demo ramp A', lat: 29.25, lng: -94.93 }, { name: 'Demo ramp B', lat: 29.10, lng: -95.10 }];
out.rampsSource = 'DEMO';
out.afd = { HGX: { office: 'HGX', issued: out.generatedAt, url: 'https://forecast.weather.gov/', lines: ['DEMO: A cold front pushes off the coast Sunday night with north winds 15 to 20 knots behind it.'] } };
writeFileSync(process.argv[2], JSON.stringify(out));
