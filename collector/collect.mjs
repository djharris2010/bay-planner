#!/usr/bin/env node
// Bay Planner collector. Pulls NWS gridded forecast and NOAA CO-OPS tides and water temperature
// for each area in site/config.json and writes site/data/latest.json for the page.
// Fails soft: a source that is down is recorded as missing, never guessed.
//
// Usage: node collector/collect.mjs [--out site/data/latest.json]

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');
import {
  flowStats, freshFlag, currentEvents, dailyMeans, flounderRunStart,
  localDate, localMidnightMs, nearestStations, milesBetween, nwsToHourly, coopsHilo, projectWater, round1, round2, parseRamps,
  waterLevelOffset, pressureToHourly, openMeteoRows, pickSpotGauges, crossesLand, salinity24h, frontLines, applyTideOffset, localStampToH, localStampAgeH
} from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const outPath = resolve(ROOT, outArg || 'site/data/latest.json');

const UA = 'bay-planner (https://github.com/djharris2010/bay-planner)';
const NWS = 'https://api.weather.gov';
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const MDAPI = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json';
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
const N_DAYS = 7, N_HOURS = N_DAYS * 24, PAST_HOURS = 96;
const ymd = (ms, tz) => localDate(ms, tz).replaceAll('-', '');

async function getJson(url, { tries = 3, headers = {} } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/geo+json, application/json', ...headers } });
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return await r.json();
    } catch (e) {
      last = e;
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
    }
  }
  throw last;
}

async function stationList(type) {
  try {
    const j = await getJson(`${MDAPI}?type=${type}`);
    return j.stations || [];
  } catch (e) {
    console.warn(`station list ${type}: ${e.message}`);
    return [];
  }
}

async function nwsArea(area, startMs) {
  const [lat, lon] = area.forecastPoint;
  const pt = await getJson(`${NWS}/points/${lat.toFixed(4)},${lon.toFixed(4)}`);
  const gridUrl = pt.properties.forecastGridData;
  const grid = await getJson(gridUrl);
  const res = nwsToHourly(grid.properties, startMs, N_HOURS);
  return { ...res, gridUrl, office: pt.properties.gridId };
}

async function tidesFor(stationId, startDate) {
  const begin = startDate.replaceAll('-', '');
  const url = `${COOPS}?product=predictions&interval=hilo&datum=MLLW&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${stationId}&begin_date=${begin}&range=${N_HOURS + 24}`;
  const j = await getJson(url);
  if (j.error) throw new Error(j.error.message);
  return coopsHilo(j.predictions, startDate);
}

async function waterTempFor(stationId) {
  const url = `${COOPS}?product=water_temperature&date=latest&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${stationId}`;
  const j = await getJson(url, { tries: 1 });
  if (j.error || !j.data || !j.data.length) throw new Error((j.error && j.error.message) || 'no data');
  const last = j.data[j.data.length - 1];
  const v = Number(last.v);
  if (!Number.isFinite(v)) throw new Error('blank reading');
  return { f: round1(v), t: last.t };
}

// Live water level vs the gauge's own 6-minute prediction (both MLLW). Tells you whether the water is running above or below the table.
async function waterLevelAt(stationId, now, tz) {
  const base = `${COOPS}?datum=MLLW&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${stationId}`;
  const obs = await getJson(`${base}&product=water_level&date=recent`, { tries: 1 });
  if (obs.error || !obs.data || !obs.data.length) throw new Error((obs.error && obs.error.message) || 'no observations');
  const pred = await getJson(`${base}&product=predictions&interval=6&begin_date=${ymd(now - 86400000, tz)}&end_date=${ymd(now + 86400000, tz)}`, { tries: 1 });
  if (pred.error || !pred.predictions) throw new Error((pred.error && pred.error.message) || 'no predictions');
  const r = waterLevelOffset(obs.data, pred.predictions);
  if (!r) throw new Error('observations and predictions do not overlap');
  return r;
}

// Latest barometer reading at a CO-OPS gauge (mb). Many gauges have one; fails soft.
async function barometerAt(stationId) {
  const j = await getJson(`${COOPS}?product=air_pressure&date=latest&units=metric&time_zone=lst_ldt&format=json&application=bay_planner&station=${stationId}`, { tries: 1 });
  const last = j.data && j.data[j.data.length - 1];
  const v = last && Number(last.v);
  if (!last || last.v === '' || !Number.isFinite(v)) throw new Error('no reading');
  return { hPa: round1(v), t: last.t };
}

// Open-Meteo hourly sea-level pressure for all areas in one call (free, no key, non-commercial; CC BY 4.0).
async function pressureFor(areas, startMs) {
  const q = new URLSearchParams({
    latitude: areas.map((a) => a.forecastPoint[0]).join(','), longitude: areas.map((a) => a.forecastPoint[1]).join(','),
    hourly: 'pressure_msl', timeformat: 'unixtime', past_days: '1', forecast_days: String(N_DAYS + 1)
  });
  const j = await getJson(`${OPEN_METEO}?${q}`);
  const list = Array.isArray(j) ? j : [j];
  return list.map((om) => pressureToHourly(om, startMs, N_HOURS));
}

// Latest NWS Houston/Galveston Area Forecast Discussion: the forecasters' own read on front timing.
async function latestAfd(office) {
  const idx = await getJson(`${NWS}/products/types/AFD/locations/${office}`);
  const first = idx['@graph'] && idx['@graph'][0];
  if (!first) throw new Error('no AFD listed');
  const p = await getJson(first['@id']);
  return { office, issued: p.issuanceTime, url: `https://forecast.weather.gov/product.php?site=${office}&issuedby=${office}&product=AFD`, lines: frontLines(p.productText) };
}

async function rampsIn(layerUrl, bounds) {
  const [[s, w], [n, e]] = bounds;
  const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', f: 'json' });
  const j = await getJson(`${layerUrl}/query?${q}`);
  if (j.error) throw new Error(j.error.message || 'query error');
  return parseRamps(j.features);
}

async function main() {
  const config = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const now = Date.now();
  const startDate = localDate(now, config.timeZone);
  const startMs = localMidnightMs(startDate, config.timeZone);
  const maxMi = config.stationSearchMiles || 30;

  const [tideStations, wlStations, wtStations] = await Promise.all([
    stationList('tidepredictions'), stationList('waterlevels'), stationList('watertemp')
  ]);

  const out = {
    generatedAt: new Date(now).toISOString(),
    startDate, timeZone: config.timeZone, nDays: N_DAYS,
    networkOk: { nws: false, coops: tideStations.length > 0 },
    areas: {}
  };

  for (const area of config.areas) {
    const a = { id: area.id, name: area.name, sources: {}, problems: [] };

    // Step 1 output: every CO-OPS station near the area, with what it reports, so DJ can pick one per area.
    const near = new Map();
    const add = (list, key) => nearestStations(list, area.center, maxMi).forEach((s) => {
      const e = near.get(s.id) || { id: s.id, name: s.name, miles: round1(s.miles), lat: s.lat, lng: s.lng, tidePredictions: false, waterLevel: false, waterTempListed: false, subordinate: false };
      e[key] = true;
      if (key === 'tidePredictions' && s.type === 'S') e.subordinate = true;
      near.set(s.id, e);
    });
    add(tideStations, 'tidePredictions');
    add(wlStations, 'waterLevel');
    add(wtStations, 'waterTempListed');
    a.nearbyStations = [...near.values()].sort((x, y) => x.miles - y.miles);

    // Forecast (NWS gridded).
    try {
      const f = await nwsArea(area, startMs);
      out.networkOk.nws = true;
      a.hourly = f.hourly;
      a.rain = f.rain;
      a.sources.forecast = { name: 'NWS gridded forecast', office: f.office, url: f.gridUrl, issued: f.updateTime, coveredHours: f.coveredHours, lastKnownHour: f.lastKnownHour };
    } catch (e) {
      a.problems.push(`Forecast: ${e.message}`);
      a.hourly = null;
    }

    // Tides (one station, no averaging).
    const tidePick = area.tideStation
      ? { id: String(area.tideStation), pinned: true }
      : a.nearbyStations.find((s) => s.tidePredictions);
    if (tidePick) {
      try {
        a.tides = await tidesFor(tidePick.id, startDate);
        const meta = a.nearbyStations.find((s) => s.id === tidePick.id) || {};
        a.sources.tides = { name: 'NOAA CO-OPS predictions (hilo, MLLW)', station: tidePick.id, stationName: meta.name || null, miles: meta.miles ?? null, pinned: !!tidePick.pinned, subordinate: !!meta.subordinate };
      } catch (e) {
        a.problems.push(`Tides (${tidePick.id}): ${e.message}`);
        a.tides = [];
      }
    } else {
      a.problems.push(`Tides: no prediction station within ${maxMi} mi`);
      a.tides = [];
    }

    // Water temperature: pinned station, else nearest gauges that answer with a reading.
    const tryIds = area.waterTempStation
      ? [String(area.waterTempStation)]
      : a.nearbyStations.filter((s) => s.waterTempListed || s.waterLevel).slice(0, 6).map((s) => s.id);
    // A stuck gauge keeps answering with its last reading (DJ, Dec 8): one older than config waterTemp.maxAgeH
    // (12 h) is skipped like a gauge with no reading, so the next gauge is tried and, with none, the zone has no
    // live water temperature this run.
    const wtMaxAgeH = (config.waterTemp && config.waterTemp.maxAgeH) ?? 12;
    let water = null;
    for (const id of tryIds) {
      try {
        const r = await waterTempFor(id);
        const ageH = localStampAgeH(r.t, Date.now(), config.timeZone || 'America/Chicago');
        if (ageH == null || ageH > wtMaxAgeH) { a.problems.push(`Water temperature: gauge ${id} reading from ${r.t} is ${ageH == null ? 'undated' : Math.round(ageH) + ' h old'}, ignored`); continue; }
        const meta = a.nearbyStations.find((s) => s.id === id) || {};
        water = { ...r, station: id, stationName: meta.name || null, miles: meta.miles ?? null, pinned: !!area.waterTempStation };
        break;
      } catch { /* try the next gauge */ }
    }
    if (water) {
      // Flounder fall-run trigger: water temperature history at the same gauge since Oct 1 (or Aug 1 back to Oct 1 last year in Jan).
      try {
        const [yy, mm] = startDate.split('-').map(Number);
        const from = mm >= 10 ? `${yy}0926` : mm <= 1 ? `${yy - 1}0926` : null;
        if (from) {
          const end = startDate.replaceAll('-', '');
          const j = await getJson(`${COOPS}?product=water_temperature&interval=h&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${water.station}&begin_date=${from}&end_date=${end}`);
          const run = flounderRunStart(dailyMeans((j.data || []).map((x) => ({ t: x.t, v: x.v }))));
          a.flounderRun = run ? { ...run, station: water.station, stationName: water.stationName } : { date: null, station: water.station, stationName: water.stationName };
        }
      } catch (e) { a.problems.push(`Flounder run check: ${e.message}`); }
      a.sources.waterTemp = { name: 'NOAA CO-OPS gauge', ...water };
      a.waterF = a.hourly ? projectWater(water.f, a.hourly, N_DAYS) : [water.f];
    } else {
      a.problems.push(`Water temperature: no gauge reading within ${maxMi} mi`);
      a.waterF = null;
    }

    // Live water level: pinned gauge, else nearest gauges with a water-level feed (tide station first if it has one).
    const wlIds = area.waterLevelStation ? [String(area.waterLevelStation)]
      : [...new Set([tidePick && a.nearbyStations.find((s) => s.id === tidePick.id && s.waterLevel) ? tidePick.id : null, ...a.nearbyStations.filter((s) => s.waterLevel).map((s) => s.id)].filter(Boolean))].slice(0, 4);
    for (const id of wlIds) {
      try {
        const r = await waterLevelAt(id, now, config.timeZone);
        const meta = a.nearbyStations.find((s) => s.id === id) || {};
        a.waterLevel = { name: 'NOAA CO-OPS water level vs prediction (MLLW)', station: id, stationName: meta.name || null, miles: meta.miles ?? null, ...r };
        break;
      } catch { /* next gauge */ }
    }
    if (!a.waterLevel) a.problems.push('Water level: no gauge with both observations and predictions nearby');
    // Day-card tide heights = table + the measured offset, fading to zero (config tideOffset.fadeHours, default 48).
    const fadeH = config.tideOffset && Number.isFinite(config.tideOffset.fadeHours) ? config.tideOffset.fadeHours : 48;
    if (a.waterLevel && a.tides && a.tides.length && fadeH > 0) {
      const atH = localStampToH(a.waterLevel.t, startDate);
      a.tides = applyTideOffset(a.tides, a.waterLevel.offsetFt, atH, fadeH);
      a.tideOffset = { ft: a.waterLevel.offsetFt, atH: round2(atH), fadeHours: fadeH, station: a.waterLevel.station };
    }
    for (const id of [a.waterLevel && a.waterLevel.station, ...a.nearbyStations.filter((s) => s.waterLevel).slice(0, 3).map((s) => s.id)].filter(Boolean)) {
      try { const b = await barometerAt(id); const meta = a.nearbyStations.find((s) => s.id === id) || {}; a.barometer = { station: id, stationName: meta.name || null, ...b }; break; } catch { /* next */ }
    }

    out.areas[area.id] = a;
    console.log(`${area.name}: forecast ${a.hourly ? 'ok' : 'MISSING'}, tides ${a.tides.length} events, water ${water ? water.f + ' F @ ' + water.stationName : 'MISSING'}, ${a.nearbyStations.length} stations nearby`);
    if (a.waterLevel) console.log(`  water level ${a.waterLevel.offsetFt >= 0 ? '+' : ''}${a.waterLevel.offsetFt} ft vs table @ ${a.waterLevel.stationName}`);
    if (a.problems.length) console.log('  problems: ' + a.problems.join(' | '));
  }

  // Pressure (Open-Meteo) onto each area's hourly forecast.
  try {
    const pr = await pressureFor(config.areas, startMs);
    let n = 0;
    config.areas.forEach((area, i) => {
      const a = out.areas[area.id];
      if (!a.hourly || !pr[i]) return;
      a.hourly.forEach((h, k) => { h.pressure = pr[i][k] ?? null; });
      if (pr[i].some((v) => v != null)) { a.sources.pressure = { name: 'Open-Meteo forecast (pressure_msl, hPa)', url: 'https://open-meteo.com/' }; n++; }
    });
    out.networkOk.openMeteo = true;
    console.log(`pressure: ${n} areas`);
  } catch (e) {
    out.networkOk.openMeteo = false;
    console.warn(`pressure: ${e.message}`);
  }

  // Past 4 days (Open-Meteo model analysis, same call style as pressure): lets the engine see a front that passed
  // yesterday or overnight (review, Dec 8). Also fills today's hours before the NWS forecast starts, which NWS leaves
  // blank and fillGaps would otherwise copy from the first forecast hour (hiding an overnight wind shift).
  try {
    const nowH = Math.floor((now - startMs) / 3600000);
    const q = new URLSearchParams({
      latitude: config.areas.map((a) => a.forecastPoint[0]).join(','), longitude: config.areas.map((a) => a.forecastPoint[1]).join(','),
      hourly: 'temperature_2m,wind_speed_10m,wind_direction_10m,cloud_cover,pressure_msl', temperature_unit: 'fahrenheit', wind_speed_unit: 'mph',
      timeformat: 'unixtime', past_days: '5', forecast_days: '1'
    });
    const j = await getJson(`${OPEN_METEO}?${q}`);
    const list = Array.isArray(j) ? j : [j];
    let n = 0;
    config.areas.forEach((area, i) => {
      const a = out.areas[area.id];
      if (!a.hourly || !list[i]) return;
      const rows = openMeteoRows(list[i], startMs, PAST_HOURS, nowH + 1);
      const past = [];
      for (let h = -PAST_HOURS; h < 0; h++) past.push(rows.get(h) || null);
      if (past.some((r) => r == null)) { a.problems.push('Past hours: gaps in Open-Meteo history, fronts before today not checked'); return; }
      a.past = past;
      a.hourly.forEach((r, h) => { if (!r.known && rows.has(h)) Object.assign(r, rows.get(h), { h }); });
      a.sources.past = { name: 'Open-Meteo past hours (model analysis), 96 h before today', url: 'https://open-meteo.com/' };
      n++;
    });
    console.log(`past hours: ${n} areas`);
  } catch (e) {
    console.warn(`past hours: ${e.message}`);
  }

  // Live salinity (DJ, Dec 8, option 2): only zones with their own NOAA salinity gauge (config liveSalinity.stations).
  // 24 h mean; stale (> maxAgeH) or out-of-range readings are ignored and the zone keeps its TPWD monthly normal.
  const ls = config.liveSalinity || {};
  for (const [zid, sid] of Object.entries(ls.stations || {})) {
    const a = out.areas[zid]; if (!a) continue;
    try {
      const j = await getJson(`${COOPS}?product=salinity&date=recent&units=english&time_zone=gmt&format=json&application=bay_planner&station=${sid}`, { tries: 2 });
      if (j.error) throw new Error(j.error.message);
      const r = salinity24h(j.data, now, { maxAgeH: ls.maxAgeH ?? 12, minN: ls.minN ?? 6 }); // stamps in UTC (time_zone=gmt)
      if (!r) { a.problems.push(`Salinity (${sid}): no fresh 24 h reading, monthly normal used`); continue; }
      const meta = a.nearbyStations.find((s) => s.id === String(sid)) || {};
      a.salinity = { name: 'NOAA CO-OPS salinity, 24 h mean', station: String(sid), stationName: meta.name || null, ...r };
      console.log(`salinity ${zid}: ${r.ppt} ppt (24 h mean of ${r.n}) @ ${sid}, latest ${r.latestT}`);
    } catch (e) {
      a.problems.push(`Salinity (${sid}): ${e.message}`);
    }
  }

  // Tide gauge per spot (DJ, Dec 8): spots inside a lake or behind a pass read the gauge on their own water.
  // Predictions for each extra gauge, with the zone's measured water-level offset applied the same way as the zone's tides.
  out.tideGauges = {}; out.spotTide = {};
  try {
    const tg = config.tideGauges || {};
    const readSpots = async (f, key) => { try { return JSON.parse(await readFile(resolve(ROOT, f), 'utf8'))[key] || []; } catch { return []; } };
    // zone = nearest area center, the same rule as the page (app.js zoneOf) and the alert
    const zoneOf = (s) => { let best = null, bd = Infinity; for (const z of config.areas) { const d = milesBetween([s.lat, s.lng], z.center); if (d < bd) { bd = d; best = z.id; } } return best; };
    const spots = [...await readSpots('site/data/candidates.json', 'candidates'), ...await readSpots('site/data/spots.json', 'spots')]
      .filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number').map((s) => ({ ...s, area: zoneOf(s) }));
    const zoneGauge = {};
    Object.values(out.areas).forEach((a) => { if (a.sources.tides && a.tides && a.tides.length) zoneGauge[a.id] = a.sources.tides.station; });
    let lines = null; try { lines = JSON.parse(await readFile(resolve(ROOT, 'site/data/shoreline.json'), 'utf8')).lines; } catch { console.warn('tide gauge per spot: no shoreline, straight-line nearest gauge'); }
    // Enclosed = the engine's back-lake test: open water under 1.5 mi in all 16 directions.
    // A spot whose saved fetch (finder, fetchMi) already shows 1.5+ mi of open water is never flagged: a bay-shore
    // drain mouth measured from just inside the mouth must not read as a back lake (review, Dec 8).
    const enclosed = (sp) => { if (Number(sp.fetchMi) >= 1.5) return false; const f = P.fetchByDir(sp.lat, sp.lng, lines, 15); return f.length === 16 && Math.max(...f) <= 1.5; };
    const picks = pickSpotGauges(spots, zoneGauge, tideStations, { maxMi: tg.maxMi ?? 8, exclude: tg.exclude || [], lines, enclosed: lines ? enclosed : null });
    // Check print: every spot within 3 mi of the Clear Lake gauge (DJ's example) and where its line to the gauge hits land.
    const cl = tideStations.find((s) => String(s.id) === '8770933');
    if (cl && lines) for (const sp of spots) { const mi = milesBetween([sp.lat, sp.lng], [cl.lat, cl.lng]); if (mi <= 3) { const x = crossesLand([sp.lat, sp.lng], [cl.lat, cl.lng], lines, { detail: true }); console.log(`  clear-lake check: ${sp.id} ${round1(mi)} mi -> ${picks[sp.id] ? picks[sp.id].id + (picks[sp.id].backWater ? ' (back water)' : '') : 'zone gauge'}; line ${x ? 'hits land ' + x.atMi + ' of ' + x.ofMi + ' mi at ' + x.lat.toFixed(4) + ',' + x.lng.toFixed(4) : 'clear'}`); } }
    const fadeH = config.tideOffset && Number.isFinite(config.tideOffset.fadeHours) ? config.tideOffset.fadeHours : 48;
    const raw = {};
    for (const gid of [...new Set(Object.values(picks).filter((p) => p.id !== p.zoneId).map((p) => p.id))]) {
      try { raw[gid] = await tidesFor(gid, startDate); } catch (e) { console.warn(`tide gauge ${gid}: ${e.message}`); }
    }
    let n = 0;
    for (const [sid, p] of Object.entries(picks)) {
      const sp = spots.find((s) => s.id === sid), a = out.areas[sp.area], same = p.id === p.zoneId, key = same ? sp.area : sp.area + '@' + p.id;
      if (!same && (!raw[p.id] || !raw[p.id].length)) continue;
      if (!same && !out.tideGauges[key]) {
        // offset from the zone's water-level gauge (wind setup is bay-wide); table only when the zone has none
        const st = tideStations.find((s) => String(s.id) === p.id) || {};
        const tides = a.tideOffset ? applyTideOffset(raw[p.id], a.tideOffset.ft, a.tideOffset.atH, fadeH) : raw[p.id];
        out.tideGauges[key] = { id: p.id, zone: sp.area, name: st.name || p.name || null, lat: st.lat ?? null, lng: st.lng ?? null, subordinate: st.type === 'S', tides, offsetFrom: a.tideOffset ? a.tideOffset.station : null };
      }
      out.spotTide[sid] = { key, zone: sp.area, id: p.id, name: p.name, miles: p.miles, zoneId: p.zoneId, zoneMiles: p.zoneMiles, backWater: !!p.backWater };
      if (!same) n++;
    }
    const nb = Object.values(out.spotTide).filter((t) => t.backWater).length;
    console.log(`tide gauge per spot: ${n} of ${spots.length} spots use a gauge other than their zone's (${Object.keys(out.tideGauges).length} zone-gauge pairs); ${nb} back-water spots with no gauge of their own`);
  } catch (e) {
    console.warn(`tide gauge per spot: ${e.message}`);
  }

  // Forecaster discussion (front check), one per NWS office whose grid the areas use (HGX for this coast).
  out.afd = {};
  const offices = [...new Set(Object.values(out.areas).map((a) => a.sources.forecast && a.sources.forecast.office).filter(Boolean))];
  for (const office of offices.length ? offices : ['HGX']) {
    try {
      out.afd[office] = await latestAfd(office);
      console.log(`AFD ${office} ${out.afd[office].issued}: ${out.afd[office].lines.length} front lines`);
    } catch (e) {
      console.warn(`AFD ${office}: ${e.message}`);
    }
  }

  // Pass currents: NOAA CO-OPS tidal current predictions (max flood, max ebb, slack) for the forecast days.
  out.currents = [];
  for (const st of (config.currents && config.currents.stations) || []) {
    try {
      const url = `${COOPS}?product=currents_predictions&interval=MAX_SLACK&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${st.id}&bin=${st.bin}&begin_date=${startDate.replaceAll('-', '')}&range=${N_HOURS + 24}`;
      const j = await getJson(url);
      if (j.error) throw new Error(j.error.message);
      const events = currentEvents(j.current_predictions && j.current_predictions.cp, startDate);
      if (!events.length) throw new Error('no events');
      out.currents.push({ ...st, events, source: `https://tidesandcurrents.noaa.gov/noaacurrents/predictions?id=${st.id}_${st.bin}` });
      console.log(`current ${st.name}: ${events.length} events`);
    } catch (e) {
      console.warn(`current ${st.name} (${st.id}): ${e.message}`);
    }
  }

  // River flow: USGS gauges near each river mouth (new Water Data OGC API; the old waterservices API retires in 2027).
  out.rivers = [];
  for (const g of (config.rivers && config.rivers.gauges) || []) {
    try {
      const OGC = 'https://api.waterdata.usgs.gov/ogcapi/v0/collections';
      const q = `monitoring_location_id=USGS-${g.id}&parameter_code=00060`;
      const latest = await getJson(`${OGC}/latest-continuous/items?${q}&f=json`);
      const f = latest.features && latest.features[0];
      if (!f) throw new Error('no latest value');
      const cfs = Number(f.properties.value), at = f.properties.time;
      if (Date.now() - Date.parse(at) > 2 * 86400000) throw new Error(`latest value is old (${at})`);
      const daily = await getJson(`${OGC}/daily/items?${q}&statistic_id=00003&time=P366D&limit=1000&f=json`);
      const days = (daily.features || []).map((x) => ({ t: x.properties.time, v: Number(x.properties.value) })).filter((x) => isFinite(x.v)).sort((a, b) => (a.t < b.t ? -1 : 1));
      let weekAgo = days.length >= 7 ? days[days.length - 7].v : null;
      if (weekAgo == null) {
        // Some gauges publish no daily means: take the reading closest to 7 days ago from the live series.
        const cont = await getJson(`${OGC}/continuous/items?${q}&time=P8D&limit=2000&f=json`);
        const target = Date.parse(at) - 7 * 86400000;
        let best = null;
        for (const x of cont.features || []) { const dt = Math.abs(Date.parse(x.properties.time) - target); if (isFinite(Number(x.properties.value)) && (!best || dt < best.dt)) best = { dt, v: Number(x.properties.value) }; }
        if (best && best.dt < 86400000) weekAgo = best.v;
      }
      const st = flowStats(days.map((x) => x.v), cfs, weekAgo);
      let flagDays = days;
      if (Array.isArray(g.highCfs)) {
        // Fresh flag: also count each Central day's highest live reading over the longest hold (18 days, plus one), so a pulse that
        // crossed the floor between daily means keeps its hold on later runs (Fable re-read).
        const cont = await getJson(`${OGC}/continuous/items?${q}&time=P19D&limit=6000&f=json`).catch(() => null);
        const peak = new Map(days.map((x) => [String(x.t).slice(0, 10), x.v]));
        for (const x of (cont && cont.features) || []) {
          const v = Number(x.properties.value), ms = Date.parse(x.properties.time);
          if (!isFinite(v) || !isFinite(ms)) continue;
          const d = new Date(ms).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
          if (!(peak.get(d) >= v)) peak.set(d, v);
        }
        flagDays = [...peak].map(([t, v]) => ({ t, v })).sort((a, b) => (a.t < b.t ? -1 : 1));
      }
      const fr = freshFlag(g, flagDays, cfs, at);
      out.rivers.push({ ...g, cfs, at, ...st, ...(fr || {}), source: `https://waterdata.usgs.gov/monitoring-location/USGS-${g.id}/` });
      console.log(`river ${g.river}: ${cfs} cfs at ${at}, ${st.pct}th pct of ${st.days} days, ${st.trend}` + (fr ? `; fresh ${fr.fresh} (floor ${fr.floorCfs}, last at/above ${fr.lastHighAt || 'none in a year'})` : ''));
    } catch (e) {
      console.warn(`river ${g.river} (${g.id}): ${e.message}`);
    }
  }

  // Public boat ramps in the region (for "nearest ramp" on each spot). Fails soft.
  out.ramps = [];
  if (config.region && config.rampSearch) {
    try {
      out.ramps = await rampsIn(config.rampSearch.url, config.region.bounds);
      out.rampsSource = config.rampSearch.source;
      console.log(`ramps: ${out.ramps.length}`);
    } catch (e) {
      console.warn(`ramps: ${e.message}`);
    }
  }

  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(out));
  console.log(`wrote ${outPath}`);
  // Exit non-zero only when nothing at all came back, so the deploy still ships a page that says what's missing.
  if (!out.networkOk.nws && !out.networkOk.coops) {
    console.error('No source reachable (NWS and CO-OPS both failed).');
    process.exitCode = 2;
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
