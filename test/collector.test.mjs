import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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

import { waterLevelOffset, pressureToHourly, frontLines, simplify, overpassToLines } from '../collector/lib.mjs';

test('water level offset averages the last matched readings', () => {
  const pred = [['00:00', 1.0], ['00:06', 1.1], ['00:12', 1.2], ['00:18', 1.3]].map(([t, v]) => ({ t: '2026-12-05 ' + t, v: String(v) }));
  const obs = [['00:00', 0.5], ['00:06', 0.6], ['00:12', ''], ['00:18', 0.9], ['00:24', 1.0]].map(([t, v]) => ({ t: '2026-12-05 ' + t, v: String(v) }));
  const r = waterLevelOffset(obs, pred, 10);
  assert.equal(r.points, 3);
  assert.equal(r.offsetFt, -0.47); // (-0.5 - 0.5 - 0.4) / 3
  assert.equal(r.t, '2026-12-05 00:18');
  assert.equal(r.observedFt, 0.9);
  assert.equal(waterLevelOffset([], pred), null);
});

test('Open-Meteo pressure lands on the forecast hour grid', () => {
  const start = Date.UTC(2026, 11, 5, 6);
  const om = { hourly: { time: [start / 1000 - 3600, start / 1000, start / 1000 + 3600, start / 1000 + 7200], pressure_msl: [1010, 1011.04, null, 1013] } };
  assert.deepEqual(pressureToHourly(om, start, 3), [1011, null, 1013]);
  assert.deepEqual(pressureToHourly(null, start, 2), [null, null]);
});

test('front lines pulled from a forecast discussion (header, aviation and warnings skipped)', () => {
  const text = '000\nFXUS64 KHGX 042314\nAFDHGX\n\nArea Forecast Discussion\nNational Weather Service Houston/Galveston TX\n514 PM CST Fri Dec 4 2026\n\n...New AVIATION...\n\n.KEY MESSAGES...\n\n- Dense fog is expected again tonight near the coast.\n- A cold front moves through\n  Sunday night with cooler and drier air behind it.\n\n&&\n\n.SHORT TERM...\n(Tonight through Saturday night)\nIssued at 245 PM CST Fri Dec 4 2026\n\nSoutheast winds continue. The front stalls near the coast Monday.\n\n&&\n\n.AVIATION...\n(00Z TAF Issuance)\nVFR until the front arrives.\n\n&&\n\n.MARINE...\nNortherly winds 20 to 25 knots follow the front Monday.\n\n&&\n\n.HGX WATCHES/WARNINGS/ADVISORIES...\nTX...None.\n$$\n';
  assert.deepEqual(frontLines(text), [
    'A cold front moves through Sunday night with cooler and drier air behind it.',
    'The front stalls near the coast Monday.',
    'Northerly winds 20 to 25 knots follow the front Monday.'
  ]);
  assert.deepEqual(frontLines(''), []);
});

test('shoreline simplification keeps shape, drops collinear points', () => {
  const line = [[0, 0], [0, 0.0001], [0, 0.0002], [0.01, 0.0003], [0, 0.0004]];
  const s = simplify(line, 0.0003);
  assert.deepEqual(s[0], [0, 0]);
  assert.deepEqual(s[s.length - 1], [0, 0.0004]);
  assert.ok(s.some((p) => p[0] === 0.01));
  assert.ok(s.length < line.length);
  const ways = overpassToLines({ elements: [{ type: 'way', geometry: [{ lat: 29.123456, lon: -94.98771 }, { lat: 29.2, lon: -94.9 }] }, { type: 'node' }] });
  assert.deepEqual(ways, [[[29.1235, -94.9877], [29.2, -94.9]]]);
});

import { ringArea, ringCentroid, pointInRing, clusterPolys } from '../collector/lib.mjs';

test('polygon helpers: area, centroid, inside test, clustering', () => {
  // ~0.001 deg square near Galveston: about 111 m x 97 m
  const sq = [[29.2, -95.0], [29.201, -95.0], [29.201, -94.999], [29.2, -94.999]];
  const a = ringArea(sq);
  assert.ok(a > 10000 && a < 11500, 'area ' + a);
  assert.deepEqual(ringCentroid(sq).map((v) => +v.toFixed(4)), [29.2005, -94.9995]);
  assert.equal(pointInRing([29.2005, -94.9995], sq), true);
  assert.equal(pointInRing([29.21, -94.9995], sq), false);
  const far = sq.map(([y, x]) => [y + 0.1, x]);          // ~7 mi north
  const near = sq.map(([y, x]) => [y + 0.003, x]);       // ~0.2 mi north
  const g = clusterPolys([sq, far, near], 0.5);
  assert.equal(g.length, 2);
  assert.equal(g.find((x) => x.length === 2).length, 2);
});

import { thinBySpacing, bearingName } from '../collector/lib.mjs';
test('candidate spacing and bearing names', () => {
  const kept = [{ lat: 29.2, lng: -95.0 }];
  assert.equal(thinBySpacing(kept, { lat: 29.205, lng: -95.0 }, 0.75), false); // ~0.35 mi
  assert.equal(thinBySpacing(kept, { lat: 29.22, lng: -95.0 }, 0.75), true);   // ~1.4 mi
  assert.equal(bearingName([29.2, -95.0], [29.3, -95.0]), 'N');
  assert.equal(bearingName([29.2, -95.0], [29.1, -94.9]), 'SE');
});

test('flounder structure helpers: seabed classes, shoreline distance, waterway mouths', async () => {
  const { seabedBottom, shoreIndex, distToShoreMi, waterwayMouths } = await import('../collector/lib.mjs');
  assert.equal(seabedBottom('clay,mud'), 'mud');
  assert.equal(seabedBottom('sand,shells'), 'sand');
  assert.equal(seabedBottom('shells'), 'shell');
  assert.equal(seabedBottom(''), null);
  const idx = shoreIndex([[[29.20, -95.00], [29.20, -94.99], [29.20, -94.98]]]);
  assert.ok(distToShoreMi(idx, 29.2001, -94.99) < 0.02);
  assert.equal(distToShoreMi(idx, 29.5, -94.5), Infinity);
  const ways = [
    { tags: { waterway: 'stream', name: 'Test Bayou' }, geometry: [{ lat: 29.25, lon: -94.99 }, { lat: 29.2003, lon: -94.99 }] },
    { tags: { waterway: 'canal' }, geometry: [{ lat: 29.3, lon: -94.9 }, { lat: 29.31, lon: -94.9 }] }
  ];
  const m = waterwayMouths(ways, idx);
  assert.equal(m.length, 1); assert.equal(m[0].name, 'Test Bayou'); assert.equal(m[0].lat, 29.2003);
});

test('topobathy: ring sampling and NAVD88 -> feet below MLLW', async () => {
  const { ringPoints, depthsFromRing, nearestDatum } = await import('../collector/dem.mjs');
  const r = ringPoints(29.2, -95.0);
  assert.equal(r.length, 65); assert.deepEqual(r[0], [29.2, -95.0]);
  // Galveston Pier 21: MLLW 1.336, NAVD88 1.43 -> MLLW is 0.094 m below NAVD88.
  const off = 1.336 - 1.43;
  const zs = [-1.5, ...new Array(8).fill(-1.2), ...new Array(7).fill(-2.5), 0.4];
  const d = depthsFromRing(zs, off);
  assert.equal(d.atFt, 4.6); assert.equal(d.shallowFt, 3.6); assert.equal(d.deepFt, 7.9);
  assert.equal(depthsFromRing([0.3, -1], off), null); // point above MLLW: keep chart depth
  assert.equal(depthsFromRing([null], off), null);
  assert.equal(nearestDatum([{ id: 'a', lat: 29, lng: -95 }, { id: 'b', lat: 28, lng: -96 }], 28.9, -95.1).id, 'a');
});

test('BlueTopo: survey labels say measured vs interpolated, with who and when', async () => {
  const { surveyLabel, ringPoints } = await import('../collector/dem.mjs');
  assert.equal(surveyLabel({ measured: true, by: 'Texas Parks and Wildlife Department', year: 2016 }), 'measured, TPWD 2016 survey');
  assert.equal(surveyLabel({ measured: false, by: 'DOC/NOAA/NOS/OCS -- Office of Coast Survey', year: 1935 }), 'interpolated from 1935 NOAA soundings');
  assert.equal(surveyLabel({ measured: true, by: 'DOD/USACE/JALBTCX -- Joint Airborne Lidar Bathymetry Technical Center of Expertise', year: 2016 }), 'measured, USACE lidar 2016 survey');
  assert.equal(surveyLabel({ measured: true, by: 'DOD/USACE -- US Army Corps of Engineers Galveston District', year: 2026 }), 'measured, USACE 2026 survey');
  assert.equal(surveyLabel(null), null);
  // The finest ring is 0.025 mi (~130 ft) out, every 22.5 degrees.
  const r = ringPoints(29.2, -95.0);
  assert.ok(Math.abs((r[1][0] - 29.2) * 69 - 0.025) < 1e-3);
});

test('river flow: percentile of the past year and 7-day trend', async () => {
  const { flowStats } = await import('../collector/lib.mjs');
  const year = Array.from({ length: 365 }, (_, i) => i + 1); // 1..365 cfs
  const s = flowStats(year, 300, 150);
  assert.equal(s.pct, 82); assert.equal(s.trend, 'rising fast'); assert.equal(s.change, 2);
  assert.equal(flowStats(year, 100, 100).trend, 'steady');
  assert.equal(flowStats(year, 100, 120).trend, 'falling');
  assert.equal(flowStats([1, 2], 5, null).pct, null);
  assert.equal(flowStats(year, NaN, 1), null);
});

test('pass currents: CO-OPS max/slack events on the hour axis', async () => {
  const { currentEvents } = await import('../collector/lib.mjs');
  const ev = currentEvents([
    { Type: 'slack', Time: '2026-12-05 00:15', Velocity_Major: 0 },
    { Type: 'ebb', Time: '2026-12-05 06:49', Velocity_Major: -2.39 },
    { Type: 'flood', Time: '2026-12-06 13:30', Velocity_Major: 1.94 },
    { Type: 'bogus', Time: '2026-12-05 01:00', Velocity_Major: 1 }
  ], '2026-12-05');
  assert.equal(ev.length, 3);
  assert.deepEqual(ev[1], { h: 6.82, type: 'ebb', kt: -2.4 });
  assert.equal(ev[2].h, 37.5); assert.equal(ev[2].kt, 1.9);
});

test('data watch: stale data and Esri key expiry', async () => {
  const { problems } = await import('../collector/watch.mjs');
  const now = Date.parse('2026-12-05T12:00:00Z');
  assert.equal(problems('2026-12-05T10:00:00Z', now, null).length, 0);
  assert.match(problems('2026-12-05T08:00:00Z', now, null)[0], /4.0 hours/);
  assert.match(problems(null, now, null)[0], /missing/);
  assert.match(problems('2026-12-05T11:00:00Z', now, '2026-12-20')[0], /expires in 14 days/);
  assert.equal(problems('2026-12-05T11:00:00Z', now, '2027-06-01').length, 0);
});

test('no overnight refresh (DJ, Dec 8): watch allows the gap, cron keeps the pre-06:00 run', async () => {
  const { problems } = await import('../collector/watch.mjs');
  const night = Date.parse('2026-12-05T08:00:00Z'); // 02:00 CST
  assert.equal(problems('2026-12-05T03:30:00Z', night, null).length, 0, 'last 21:17 run is expected at 02:00');
  assert.match(problems('2026-12-04T23:00:00Z', night, null)[0], /limit 8 h/);
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const hours = yml.match(/cron: '17 ([0-9,-]+) \* \* \*'/)[1].split(',').flatMap((r) => { const [a, b] = r.split('-').map(Number); return b == null ? [a] : Array.from({ length: b - a + 1 }, (_, i) => a + i); });
  const local = hours.map((h) => (h + 18) % 24).sort((a, b) => a - b); // CST
  assert.ok(local.includes(4) && local.includes(5), 'runs before 06:00 for the lead-0 forecast check');
  assert.ok(local.includes(21) && !local.includes(1), 'last evening run at 21:17, none overnight');
  for (let h = 6; h <= 20; h++) assert.ok(local.includes(h), `hourly at ${h}:17`);
  assert.equal(hours.length, 18);
});

test('flounder run trigger: first 7 F daily drop on or after Oct 1', async () => {
  const { dailyMeans, flounderRunStart } = await import('../collector/lib.mjs');
  const rows = [];
  const add = (d, f) => { for (let h = 0; h < 24; h += 6) rows.push({ t: `${d} ${String(h).padStart(2, '0')}:00`, v: f }); };
  add('2026-09-28', 82); add('2026-09-29', 72); // drop before Oct 1 does not count
  add('2026-10-10', 76); add('2026-10-11', 75); add('2026-10-12', 71); add('2026-10-13', 68.5);
  const days = dailyMeans(rows);
  assert.equal(days.length, 6); assert.equal(days[0].f, 82);
  const r = flounderRunStart(days);
  assert.equal(r.date, '2026-10-13'); assert.equal(r.dropF, 7.5); assert.equal(r.season, 2026);
  assert.equal(flounderRunStart(days.slice(0, 4)), null);
});

test('structure tip: the end farthest from shore', async () => {
  const { structureTip, shoreIndex } = await import('../collector/lib.mjs');
  const idx = shoreIndex([[[29.0, -95.0], [29.0, -94.99]]]);
  const el = { geometry: [{ lat: 29.0, lon: -95.0 }, { lat: 29.005, lon: -95.0 }, { lat: 29.01, lon: -95.0 }] };
  const t = structureTip(el, idx);
  assert.equal(t.lat, 29.01); assert.ok(t.lengthMi > 0.6 && t.lengthMi < 0.8);
  assert.equal(structureTip({ geometry: [] }, idx), null);
});

test('satellite: newest clear scene per zone', async () => {
  const { pickPass, inRings } = await import('../collector/satellite.mjs');
  const sq = (x0, y0, x1, y1) => ({ rings: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
  const areas = [{ id: 'west_bay', center: [29.2, -95.0] }, { id: 'bolivar_east', center: [29.5, -94.7] }, { id: 'mat_west', center: [28.5, -96.4] }];
  const f = (day, cloud, g, id) => ({ attributes: { objectid: id, acquisitiondate: Date.parse(day + 'T17:00:00Z'), cloudcover: cloud }, geometry: g });
  const all = sq(-97, 28, -94, 30), east = sq(-95.5, 29, -94, 30), west = sq(-97, 28, -95.5, 29.4);
  assert.equal(inRings(all, [29.2, -95.0]), true); assert.equal(inRings(east, [28.5, -96.4]), false);
  const cov = (x, c) => inRings(x.geometry, c);
  // Dec 4 cloudy everywhere; Dec 3 clear over the east only; Dec 1 clear over the west; Nov 20 clear everywhere.
  const r = pickPass([f('2026-12-04', 0.8, all, 1), f('2026-12-03', 0.05, east, 2), f('2026-12-01', 0.03, west, 3), f('2026-11-20', 0, all, 4)], areas, cov);
  assert.deepEqual(r.byZone, { west_bay: '2026-12-03', bolivar_east: '2026-12-03', mat_west: '2026-12-01' });
  assert.equal(r.date, '2026-12-03'); assert.equal(r.oldest, '2026-12-01'); assert.deepEqual(r.ids.sort(), [2, 3]);
  assert.equal(pickPass([f('2026-12-04', 0.8, all, 1)], areas, cov), null);
});

test('satellite: overlapping footprint rings still count as covered', async () => {
  const { inRings } = await import('../collector/satellite.mjs');
  const r = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
  assert.equal(inRings({ rings: [r(-96, 28, -94, 30), r(-95.5, 28.5, -94.5, 29.5)] }, [29, -95]), true);
});

test('finder caps: 5-mile grid cells', async () => {
  const { gridCell } = await import('../collector/lib.mjs');
  // Clear Lake and the open bay off Kemah/Seabrook fall in different cells; two points 1 mi apart usually share one.
  assert.notEqual(gridCell(29.555, -95.06, 5), gridCell(29.55, -94.93, 5));
  assert.equal(gridCell(29.551, -95.051, 5), gridCell(29.552, -95.052, 5));
});

test('tidal back lakes: water areas touching the coastline join the shoreline, inland ponds do not', async () => {
  const { tidalWaterLines } = await import('../collector/lib.mjs');
  const coast = [[[29.55, -95.02], [29.55, -95.00]]]; // bay shore ending at a lake entrance
  const box = (s, w, n, e) => [[s, w], [s, e], [n, e], [n, w], [s, w]].map(([lat, lon]) => ({ lat, lon }));
  const els = [
    { type: 'way', tags: { name: 'Clear Lake' }, geometry: box(29.551, -95.09, 29.58, -95.021) },   // touches the coast end
    { type: 'way', tags: { name: 'Taylor Lake' }, geometry: box(29.581, -95.091, 29.60, -95.08) }, // touches Clear Lake's corner (2nd hop)
    { type: 'way', tags: { name: 'Katy pond' }, geometry: box(29.70, -95.80, 29.72, -95.78) },       // inland
    { type: 'way', tags: { name: 'Tiny' }, geometry: box(29.5501, -95.0101, 29.5502, -95.0100) },   // under 10 acres
    { type: 'way', tags: { name: 'Industrial Reservoir', water: 'reservoir' }, geometry: box(29.40, -95.021, 29.549, -95.00) }, // touches coast, man-made
    { type: 'way', tags: { name: 'Moses Lake', water: 'reservoir' }, geometry: box(29.30, -95.001, 29.549, -94.99) } // tidal despite the tag
  ];
  const r = tidalWaterLines(els, coast);
  assert.deepEqual(r.names.sort(), ['Clear Lake', 'Moses Lake', 'Taylor Lake']);
});

test('tidal water, wholeRelations (Sabine): a lake drawn in pieces joins whole, so rivers past its far shore connect', async () => {
  const { tidalWaterLines } = await import('../collector/lib.mjs');
  const coast = [[[29.70, -93.90], [29.70, -93.87], [29.70, -93.84]]];
  const line = (pts) => pts.map(([lat, lon]) => ({ lat, lon }));
  // Lake relation in 4 chained pieces running north from the coast; a river area touches only the last piece.
  const lake = { type: 'relation', id: 1, tags: { name: 'Sabine Lake', water: 'lake' }, members: [0, 1, 2, 3].map((k) => ({ role: 'outer', geometry: line([[29.701 + k * 0.05, -93.87], [29.75 + k * 0.05, -93.87]]) })) };
  const river = { type: 'relation', id: 2, tags: { water: 'river' }, members: [{ role: 'outer', geometry: line([[29.901, -93.87], [29.95, -93.87]]) }] };
  assert.deepEqual(tidalWaterLines([lake, river], coast).rings.length, 2); // per piece: 2 hops reach pieces 1-2 only
  assert.deepEqual(tidalWaterLines([lake, river], coast, { hops: 4, wholeRelations: true }).rings.length, 5);
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.regions.find((r) => r.id === 'sabine').shoreline.wholeRelations, true);
});

test('spot alert: threshold and lookahead from config (DJ, Dec 8: 90, 5 days; DJ turned it off Dec 8 08:02 CT)', async () => {
  const { alertMin, alertDays } = await import('../collector/alert.mjs');
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.alert.enabled, false); assert.equal(alertMin(cfg), 90); assert.equal(alertDays(cfg), 5);
  assert.equal(alertMin({ alert: { minScore: 90 } }), 90); assert.equal(alertDays({}), 5);
});

test('spot alert: CST offset and the issue text', async () => {
  const { utcOffsetH, alertText } = await import('../collector/alert.mjs');
  assert.equal(utcOffsetH('2026-12-07', 'America/Chicago'), -6);
  assert.equal(utcOffsetH('2026-07-07', 'America/Chicago'), -5);
  assert.equal(alertText([], 'https://x/'), null);
  const h = (id, score, name) => ({ id, name, zone: 'West Bay', species: 'trout', day: 0, date: '2026-12-07', window: 'dawn', score, windMph: 9 });
  const m = alertText([h('a', 88, 'Reef edge, Confederate Reef, West Bay, 2 mi N of X'), h('a', 84, 'same'), h('b', 82, 'Drain mouth, Y')], 'https://x/');
  assert.equal(m.title, 'Bay Planner: 88 at Reef edge, Confederate Reef, Mon, Dec 7 06-09 (speckled trout)');
  assert.equal((m.body.match(/^\| 8\d /gm) || []).length, 2); // one row per spot
});

test('habitat layers: rings flattened and rounded, repeats across region boxes skipped, index carries years and sizes', async () => {
  const { toPolys, labelYears, indexEntry, classTally, notReef, surveyYears } = await import('../collector/habitat.mjs');
  const seen = new Set();
  const f = [
    { attributes: { OBJECTID: 1 }, geometry: { rings: [[[-95.123456, 29.123456], [-95.1, 29.1], [-95.1, 29.2], [-95.123456, 29.123456]], [[-95, 29], [-94.9, 29]]] } },
    { attributes: { OBJECTID: 2 }, geometry: null }
  ];
  const p = toPolys(f, 0, seen);
  assert.equal(p.length, 1); assert.equal(p[0][0], 0);
  assert.equal(p[0][1].length, 1, 'the 2-point ring is dropped');
  assert.deepEqual(p[0][1][0].slice(0, 4), [29.12346, -95.12346, 29.1, -95.1]);
  assert.equal(toPolys(f, 0, seen).length, 0, 'the same feature from an overlapping box is not drawn twice');
  assert.equal(toPolys(f, 1, seen).length, 1, 'the same id in another survey layer is a different feature');
  const g = [{ attributes: { GID: 7 }, geometry: f[0].geometry }], seen2 = new Set();
  assert.equal(toPolys(g, 0, seen2, 'GID').length + toPolys(g, 0, seen2, 'GID').length, 1, 'the service\'s own id field is used for repeats');
  // Non-reef classes in an oyster survey (spoil, channel) are left off; the tally lists every class-like field.
  const cls = [{ attributes: { OBJECTID: 5, Habitat: 'Oyster Reef' }, geometry: f[0].geometry }, { attributes: { OBJECTID: 6, Habitat: 'Dredge Spoil' }, geometry: f[0].geometry }];
  assert.equal(toPolys(cls, 2, new Set(), 'OBJECTID', notReef(cls)).length, 1);
  assert.equal(notReef(cls)(cls[1].attributes), 'Habitat=Dredge Spoil');
  // A name field (more than 15 different values) is never tested: a reef named after a channel stays.
  const named = Array.from({ length: 20 }, (_, i) => ({ attributes: { OBJECTID: i, Habitat: 'Oyster Reef', Name: i ? 'Reef ' + i : 'Ship Channel Reef' }, geometry: f[0].geometry }));
  assert.equal(toPolys(named, 3, new Set(), 'OBJECTID', notReef(named)).length, 20);
  assert.deepEqual(classTally(cls), { Habitat: { 'Oyster Reef': 1, 'Dredge Spoil': 1 } });
  assert.deepEqual(labelYears({ label: 'TPWD oyster habitat, Galveston Bay 2008-2016', year: 2016 }), [2008, 2016]);
  assert.deepEqual(labelYears({ label: 'no year here', year: 2021 }), [2021, 2021]);
  // The merged seagrass layer: survey years come from each feature's Survey value, not the 2021 merge date.
  const sv = ['GalvST1987', 'AransasCCBEP1994', 'XmasST1998', 'MataSABEG2001', 'NOAA2004', 'NOAA2007SAB', 'MataTPWD2015Manual', 'WBayTPWD2017'].map((v) => ({ attributes: { Survey: v, SurveyName: 'TPWD TOP 15' } }));
  assert.deepEqual(surveyYears(sv), [1987, 2017]);
  assert.equal(surveyYears(cls), null, 'no Survey field: the label years stand');
  assert.deepEqual(indexEntry('grass', [{ label: 'TPWD seagrass, merged 2021', year: 2021, years: [1987, 2017] }], [[0, []]], 10).years, [1987, 2017]);
  const e = indexEntry('reef', [{ label: 'A 2007', year: 2007 }, { label: 'B 2008-2016', year: 2016 }], [[0, []], [1, []], [1, []]], 2048);
  assert.deepEqual([e.file, e.years, e.polygons, e.kb, e.layers.map((x) => x.n)], ['data/habitat-reef.json', [2007, 2016], 3, 2, [1, 2]]);
});

import { applyTideOffset } from '../collector/lib.mjs';
test('tide offset is full up to the measurement, then fades to zero over the fade window', () => {
  const t = applyTideOffset([{ h: 2, type: 'L', ft: -0.2 }, { h: 10, type: 'H', ft: 1.0 }, { h: 34, type: 'L', ft: -0.3 }, { h: 70, type: 'H', ft: 1.1 }], 0.6, 10, 48);
  assert.deepEqual(t.map((e) => e.offsetFt), [0.6, 0.6, 0.3, 0]);
  assert.deepEqual(t.map((e) => e.ft), [0.4, 1.6, 0, 1.1]);
  assert.equal(t[1].ftTable, 1.0);
  assert.equal(applyTideOffset(t, NaN, 10), t);
});

test('finder feedback: latest verdict per user, counts only', async () => {
  const { summarize } = await import('../collector/feedback.mjs');
  const cands = [{ id: 'c1', type: 'cut' }, { id: 'c2', type: 'shell_edge' }];
  const fb = [
    { user_id: 'u1', spot_id: 'c1', data: { verdict: 'down', at: '2026-12-05T01:00:00Z' } },
    { user_id: 'u1', spot_id: 'c2', data: { verdict: 'down', at: '2026-12-05T01:00:00Z' } },
    { user_id: 'u1', spot_id: 'c2', data: { verdict: 'up', at: '2026-12-05T02:00:00Z' } },
    { user_id: 'u1', spot_id: 'mine-1', data: { verdict: 'down', at: '2026-12-05T02:00:00Z' } }
  ];
  const rs = [{ data: { spotType: 'cut', species: 'redfish', result: 2 } }, { data: { spotType: 'cut', species: 'redfish', result: 0 } }, { deleted: true, data: { spotType: 'cut', result: 2 } }];
  const s = summarize(fb, rs, cands);
  assert.deepEqual(s.downIds, ['c1']);
  assert.deepEqual(s.upIds, ['c2'], 'latest verdict wins; your own spots (mine-1) never listed');
  assert.deepEqual(s.thumbsByType, { cut: { up: 0, down: 1 }, shell_edge: { up: 1, down: 0 } });
  assert.deepEqual(s.resultsByType, [{ type: 'cut', species: 'redfish', n: 2, mean: 1 }]);
});

test('OSM repo backup: packs saved answers gzipped, skips unchanged and truncated files, never deletes', async () => {
  const { packBackup } = await import('../collector/osm-backup.mjs');
  const { savedPath } = await import('../collector/overpass.mjs');
  const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  const { join } = await import('node:path'); const { tmpdir } = await import('node:os');
  const root = mkdtempSync(join(tmpdir(), 'osmb-')), cache = join(root, 'c'), bak = join(root, 'b');
  mkdirSync(join(cache, 'sabine', 'osm'), { recursive: true });
  const good = savedPath(join(cache, 'sabine', 'osm'), 'q1', 'drains');
  writeFileSync(good, JSON.stringify({ saved: 'x', tag: 'drains', data: { elements: [1] } }));
  writeFileSync(join(cache, 'sabine', 'osm', 'broken.json'), '{"saved":');
  let r = packBackup(cache, bak);
  assert.equal(r.written.length, 1);
  const dest = savedPath(join(bak, 'sabine'), 'q1', 'drains') + '.gz'; // the name overpass.mjs reads back
  assert.deepEqual(JSON.parse(gunzipSync(readFileSync(dest))).data, { elements: [1] });
  assert.equal(packBackup(cache, bak).same, 1);
  writeFileSync(join(bak, 'sabine', 'old.json.gz'), 'kept');
  packBackup(cache, bak); assert.ok(existsSync(join(bak, 'sabine', 'old.json.gz')));
});

test('hazard layers: ENC layer names map to kinds, a coarser chart never repeats a finer one, same-chart neighbours stay', async () => {
  const { layerKind, dedupe, toItems, KINDS } = await import('../collector/hazards.mjs');
  assert.deepEqual(layerKind('Harbor.Wreck_point'), { kind: 'wreck', shape: 'point', drawn: true });
  assert.equal(layerKind('Approach.Pipeline_Submarine_on_land_line').drawn, false, 'pipelines are listed, never drawn');
  assert.equal(layerKind('Harbor.Pipeline_Overhead_line').drawn, false);
  assert.deepEqual(layerKind('Harbor.Dumping_Ground_area'), { kind: 'spoil', shape: 'area', drawn: true });
  assert.equal(layerKind('Harbor.Obstruction_area').drawn, false, 'listed in the log, not drawn');
  assert.equal(layerKind('Harbor.Depth_Area_area'), null);
  const dd = dedupe(), two = [{ geometry: { x: -95, y: 29 } }, { geometry: { x: -95.0002, y: 29.0001 } }];
  assert.equal(toItems(two, 'pile', 'point', dd).pts.length, 2, 'two piles 70 ft apart on one chart are two piles');
  dd.commit();
  assert.equal(toItems(two, 'pile', 'point', dd).pts.length, 0, 'the coarser chart repeats them: dropped');
  assert.equal(toItems(two, 'pile', 'point', dd).copies, 2);
  assert.equal(toItems([{ geometry: { x: -95.003, y: 29 } }], 'pile', 'point', dd).pts.length, 1, 'a pile 950 ft from the finer chart\'s is its own object, not a copy');
  assert.equal(toItems(two, 'wreck', 'point', dd).pts.length, 2, 'another kind at the same place is kept');
  const ring = [{ geometry: { rings: [[[-95.1, 29.1], [-95.11, 29.1], [-95.11, 29.11], [-95.1, 29.1]]] } }];
  const first = toItems(ring, 'spoil', 'area', dd);
  assert.deepEqual(first.paths[0], [KINDS.indexOf('spoil'), [[29.1, -95.1, 29.1, -95.11, 29.11, -95.11, 29.1, -95.1]]]);
  dd.commit();
  assert.equal(toItems(ring, 'spoil', 'area', dd).paths.length, 0);
});
