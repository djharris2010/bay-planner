#!/usr/bin/env node
// Bay Planner collector. Pulls NWS gridded forecast and NOAA CO-OPS tides and water temperature
// for each area in site/config.json and writes site/data/latest.json for the page.
// Fails soft: a source that is down is recorded as missing, never guessed.
//
// Usage: node collector/collect.mjs [--out site/data/latest.json]

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  localDate, localMidnightMs, nearestStations, nwsToHourly, coopsHilo, projectWater, round1, parseRamps
} from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const outArg = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
const outPath = resolve(ROOT, outArg || 'site/data/latest.json');

const UA = 'bay-planner (https://github.com/djharris2010/bay-planner)';
const NWS = 'https://api.weather.gov';
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const MDAPI = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json';
const N_DAYS = 7, N_HOURS = N_DAYS * 24;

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
    let water = null;
    for (const id of tryIds) {
      try {
        const r = await waterTempFor(id);
        const meta = a.nearbyStations.find((s) => s.id === id) || {};
        water = { ...r, station: id, stationName: meta.name || null, miles: meta.miles ?? null, pinned: !!area.waterTempStation };
        break;
      } catch { /* try the next gauge */ }
    }
    if (water) {
      a.sources.waterTemp = { name: 'NOAA CO-OPS gauge', ...water };
      a.waterF = a.hourly ? projectWater(water.f, a.hourly, N_DAYS) : [water.f];
    } else {
      a.problems.push(`Water temperature: no gauge reading within ${maxMi} mi`);
      a.waterF = null;
    }

    out.areas[area.id] = a;
    console.log(`${area.name}: forecast ${a.hourly ? 'ok' : 'MISSING'}, tides ${a.tides.length} events, water ${water ? water.f + ' F @ ' + water.stationName : 'MISSING'}, ${a.nearbyStations.length} stations nearby`);
    if (a.problems.length) console.log('  problems: ' + a.problems.join(' | '));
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
