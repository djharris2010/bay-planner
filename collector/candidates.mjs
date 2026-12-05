#!/usr/bin/env node
// Spot generator (spec build step 5). Turns mapped habitat into suggested spots for DJ to rate:
//   - TPWD oyster reef polygons -> "shell edge" candidates (one per reef cluster)
//   - TPWD seagrass polygons    -> "flat edge" candidates at the grass edge facing the most open water
// Depth comes from NOAA ENC charts (Depth_Area bands, meters -> feet); wind exposure from the OSM shoreline.
// Output: site/data/candidates.json, all marked origin 'candidate', status 'unverified', with basis + sources.
// Cached weekly like the shoreline (the layers change rarely). Fails soft: a layer that is down is skipped and listed.
//
// Usage: node collector/candidates.mjs [--cache .cache/candidates.json] [--out site/data/candidates.json] [--force]
import { readFile, writeFile, mkdir, stat, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { ringArea, ringCentroid, milesBetween, round1, thinBySpacing, bearingName, parseRamps } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = createRequire(import.meta.url)('../site/js/engine.js');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const cachePath = resolve(ROOT, arg('--cache', '.cache/candidates.json'));
const outPath = resolve(ROOT, arg('--out', 'site/data/candidates.json'));
const shorePath = resolve(ROOT, 'site/data/shoreline.json');
const UA = { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' };
const TPWD = 'https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services';
const ENC = 'https://encdirect.noaa.gov/arcgis/rest/services/encdirect';
const M_TO_FT = 3.28084;
const ftR = ([a, b]) => `${round1(a * M_TO_FT)}-${round1(b * M_TO_FT)}`;

// Habitat layers (TPWD public ArcGIS org). Year = survey year, used as the candidate's data vintage.
export const LAYERS = [
  { key: 'oyster_galveston', kind: 'reef', label: 'TPWD oyster habitat, Galveston Bay 2008-2016', svc: 'GalvestonBay_TPWDOysterHabitat_2008_2016', year: 2016 },
  { key: 'oyster_east_matagorda', kind: 'reef', label: 'GLO/BioWest oysters, East Matagorda 2007', svc: 'GLO_Oysters_East_Matagorda_2007_BioWest', year: 2007 },
  { key: 'oyster_lavaca_tp', kind: 'reef', label: 'TPWD oyster habitat, Lavaca/Tres Palacios 2020', svc: 'OysterHabitat_LavacaTP_Merge', year: 2020 },
  { key: 'seagrass_tpwd_2021', kind: 'grass', label: 'TPWD seagrass, merged 2021', svc: 'Seagrass_Merged_Layer__TPWD_2021', year: 2021 }
];
// Judgment calls, not sourced (tune with DJ's feedback): skip patches under 1 acre; candidates at least 0.75 mi apart;
// at most 12 per zone so the map stays readable (largest habitat first).
const SPACING_MI = 0.75, MIN_ACRES = 1, PER_ZONE = 12;
// Stations: up to 4 sides per patch, each facing open water at least 90 degrees away from the others and 0.15 mi apart.
// Judgment-call thresholds, not sourced.
const MAX_STATIONS = 4, STATION_MIN_TURN = 90, STATION_MIN_MI = 0.15;
const angGap = (a, b) => { const d = Math.abs(((a - b) % 360 + 360) % 360); return d > 180 ? 360 - d : d; };

const getJson = async (u, tries = 3) => {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(u, { headers: UA }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'service error'); return j; }
    catch (e) { last = e; await new Promise((res) => setTimeout(res, 1500 * (i + 1))); }
  }
  throw last;
};
async function ageMs(p) { try { return Date.now() - (await stat(p)).mtimeMs; } catch { return Infinity; } }

// All polygons of a layer inside the bounds, as arrays of outer rings [[lat,lng],...].
async function polygons(svc, bounds) {
  const [[s, w], [n, e]] = bounds, out = [], url = `${TPWD}/${svc}/FeatureServer/0`;
  const meta = await getJson(`${url}?f=json`);
  const page = !!(meta.advancedQueryCapabilities && meta.advancedQueryCapabilities.supportsPagination);
  const size = Math.min(meta.maxRecordCount || 1000, 2000);
  for (let offset = 0; offset < 50000; offset += size) {
    const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', f: 'json' });
    if (page) { q.set('resultOffset', String(offset)); q.set('resultRecordCount', String(size)); }
    const j = await getJson(`${url}/query?${q}`);
    for (const f of j.features || []) {
      const rs = ((f.geometry && f.geometry.rings) || []).map((r) => r.map(([x, y]) => [y, x]));
      if (rs.length) out.push(rs.sort((a, b) => ringArea(b) - ringArea(a))[0]); // outer ring = largest
    }
    if (!page || !j.exceededTransferLimit) break;
  }
  return out;
}

// ENC Depth_Area layer ids per chart scale (harbour charts are the most detailed; coastal fills the gaps).
async function encDepthLayers() {
  const out = [];
  for (const svc of ['enc_harbour', 'enc_approach', 'enc_coastal']) {
    try {
      const j = await getJson(`${ENC}/${svc}/MapServer?f=json`);
      const L = (j.layers || []).find((l) => /Depth_Area$/i.test(l.name));
      if (L) out.push({ svc, id: L.id });
    } catch (e) { console.warn(`ENC ${svc}: ${e.message}`); }
  }
  return out;
}
// Depth at a point (band it sits in) and the deepest band within ~0.25 mi, in feet. null when no chart covers it.
async function depthAt(encLayers, lat, lng) {
  for (const L of encLayers) {
    const base = `${ENC}/${L.svc}/MapServer/${L.id}/query`;
    const common = { inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'DRVAL1,DRVAL2', returnGeometry: 'false', f: 'json' };
    try {
      const at = await getJson(`${base}?${new URLSearchParams({ ...common, geometry: `${lng},${lat}`, geometryType: 'esriGeometryPoint' })}`);
      if (!at.features || !at.features.length) continue;
      const d = 0.004;
      const near = await getJson(`${base}?${new URLSearchParams({ ...common, geometry: `${lng - d},${lat - d},${lng + d},${lat + d}`, geometryType: 'esriGeometryEnvelope' })}`);
      const a = at.features[0].attributes, v = (x) => Math.max(0, Number(x) || 0);
      const lo = v(a.DRVAL1), hi = v(a.DRVAL2);
      // Deep side = the shallowest guaranteed depth of the deepest chart band within ~0.25 mi.
      const deepest = Math.max(lo, ...(near.features || []).map((f) => v(f.attributes.DRVAL1)));
      let deepM = deepest, quality = 'chart';
      if (deepest <= lo) {
        // No deeper band nearby: use this band's own range if it is narrow, else flag it as coarse (shallow + 3 ft).
        if (hi - lo <= 2) deepM = hi; else { deepM = lo + 3 / M_TO_FT; quality = 'coarse'; }
      }
      return { chart: L.svc, atM: [lo, hi], nearDeepM: deepest, quality,
        shallowFt: round1(lo * M_TO_FT), deepFt: round1(deepM * M_TO_FT) };
    } catch (e) { /* try next chart scale */ }
  }
  return null;
}

// Grass edge facing open water: the boundary vertex with the most open water around it (sum of 16-ray fetch).
// Patch edge points ranked by open water around them (sum of 16-ray fetch), most open first.
function edgePoints(ring, shore) {
  const step = Math.max(1, Math.floor(ring.length / 24)), pts = [];
  for (let i = 0; i < ring.length; i += step) {
    const [lat, lng] = ring[i];
    const f = shore ? P.fetchByDir(lat, lng, shore, 8) : null;
    pts.push({ lat, lng, open: f ? f.reduce((s, x) => s + x, 0) : 0, face: f ? f.indexOf(Math.max(...f)) * 22.5 : null });
  }
  return pts.sort((a, b) => b.open - a.open);
}
function edgePoint(ring, shore) { return edgePoints(ring, shore)[0]; }

function zoneOf(cfg, lat, lng) {
  let best = null, bd = Infinity;
  for (const a of cfg.areas) { const d = milesBetween([lat, lng], a.center); if (d < bd) { bd = d; best = a.id; } }
  return best;
}

async function rampsNear(cfg) {
  const [[s, w], [n, e]] = cfg.region.bounds;
  const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', f: 'json' });
  return parseRamps((await getJson(`${cfg.rampSearch.url}/query?${q}`)).features);
}
// "West Bay, 2.1 mi SE of Eagle Point" from the nearest public ramp, else zone plus coordinates.
function placeName(lat, lng, ramps, zone) {
  let best = null, bd = Infinity;
  for (const r of ramps) { const d = milesBetween([lat, lng], [r.lat, r.lng]); if (d < bd) { bd = d; best = r; } }
  // TPWD access names are sometimes a water body ("West Bay"), so the zone always leads; a ramp within 6 mi adds a bearing.
  return best && bd <= 6 ? `${zone}, ${bd.toFixed(1)} mi ${bearingName([best.lat, best.lng], [lat, lng])} of ${best.name}` : `${zone}, ${lat.toFixed(3)}, ${lng.toFixed(3)}`;
}

async function main() {
  const force = argv.includes('--force');
  if (!force && (await ageMs(cachePath)) < 7 * 86400000) { console.log('candidates: cached copy is fresh'); await copyOut(); return; }
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  let shore = null;
  try { shore = JSON.parse(await readFile(shorePath, 'utf8')).lines; } catch { console.warn('candidates: no shoreline file; exposure not measured'); }
  const enc = await encDepthLayers();
  const problems = [], cands = [], sources = {};

  for (const L of LAYERS) {
    let polys;
    try { polys = await polygons(L.svc, cfg.region.bounds); }
    catch (e) { problems.push(`${L.label}: ${e.message}`); continue; }
    sources[L.key] = { label: L.label, url: `${TPWD}/${L.svc}/FeatureServer/0`, features: polys.length, year: L.year };
    for (const ring of polys) {
      const acres = ringArea(ring) / 4046.86;
      if (acres >= MIN_ACRES) cands.push({ kind: L.kind, layer: L, acres, ring });
    }
  }
  // Largest patches first, spaced out, then capped per zone. The point is the patch edge with the most open water
  // around it (reef and grass edges facing the open bay), measured from the shoreline.
  cands.sort((a, b) => b.acres - a.acres);
  const kept = [], perZone = {};
  for (const c of cands) {
    if (kept.length >= PER_ZONE * cfg.areas.length) break;
    const [clat, clng] = ringCentroid(c.ring); // cheap pre-check before the edge search
    if ((perZone[zoneOf(cfg, clat, clng)] || 0) >= PER_ZONE || !thinBySpacing(kept, { lat: clat, lng: clng }, SPACING_MI * 0.5)) continue;
    const pt = edgePoint(c.ring, shore);
    c.lat = pt.lat; c.lng = pt.lng; c.area = zoneOf(cfg, pt.lat, pt.lng);
    if ((perZone[c.area] || 0) >= PER_ZONE || !thinBySpacing(kept, c, SPACING_MI)) continue;
    perZone[c.area] = (perZone[c.area] || 0) + 1; kept.push(c);
  }

  let ramps = [];
  try { ramps = await rampsNear(cfg); } catch (e) { problems.push(`Ramps for names: ${e.message}`); }
  const zoneName = Object.fromEntries(cfg.areas.map((a) => [a.id, a.name]));

  const out = [];
  for (const c of kept) {
    let depth = enc.length ? await depthAt(enc, c.lat, c.lng) : null;
    // A point on a drying (0-0) chart band is on the mud, not in the water: try the next most open edge points.
    if (depth && depth.atM[1] <= 0) {
      const alts = edgePoints(c.ring, shore).slice(1, 6);
      depth = null;
      for (const a of alts) {
        const d = await depthAt(enc, a.lat, a.lng);
        if (d && d.atM[1] > 0) { c.lat = a.lat; c.lng = a.lng; depth = d; break; }
      }
      if (!depth) { problems.push(`Dropped ${c.kind} at ${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}: edge charted as drying`); continue; }
    }
    const reef = c.kind === 'reef';
    const habitat = `${reef ? 'Mapped oyster reef' : 'Mapped seagrass edge'}, ${round1(c.acres)} acres`;
    const [plat, plng] = ringCentroid(c.ring);
    // One station per distinct side of the patch. The page scores every station for the chosen day and window and
    // shows the best one, so the pin moves to the lee, windward, deep or shallow edge as conditions favor it.
    const station = (lat, lng, d) => {
      const f16 = shore ? P.fetchByDir(lat, lng, shore, 15) : null;
      const mx = f16 ? f16.indexOf(Math.max(...f16)) : 0;
      return {
        lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5,
        side: bearingName([plat, plng], [lat, lng]),
        depthShallowFt: d ? d.shallowFt : 2, depthDeepFt: d ? d.deepFt : 4,
        depthKnown: !!d && d.quality === 'chart', depthQuality: d ? d.quality : 'none',
        orientationDeg: mx * 22.5, fetchMi: f16 ? f16[mx] : 3,
        basis: habitat + (d ? `; NOAA chart band here ${ftR(d.atM)} ft, ` + (d.nearDeepM > d.atM[0] ? `deepest band within 0.25 mi starts at ${round1(d.nearDeepM * M_TO_FT)} ft` : 'no deeper band charted within 0.25 mi') + (d.quality === 'coarse' ? ' (coarse chart; deep side is a placeholder)' : '') : '; no chart depth here (placeholder 2-4 ft)')
      };
    };
    const stations = [station(c.lat, c.lng, depth)];
    const faces = [stations[0].orientationDeg];
    for (const a of shore ? edgePoints(c.ring, shore) : []) {
      if (stations.length >= MAX_STATIONS) break;
      if (a.face == null || faces.some((f) => angGap(f, a.face) < STATION_MIN_TURN)) continue;
      if (stations.some((t) => milesBetween([t.lat, t.lng], [a.lat, a.lng]) < STATION_MIN_MI)) continue;
      const d = enc.length ? await depthAt(enc, a.lat, a.lng) : null;
      if (depth && !(d && d.atM[1] > 0)) continue; // charted patch: skip drying or uncharted sides
      faces.push(a.face); stations.push(station(a.lat, a.lng, d));
    }
    const main = stations[0];
    const id = `cand-${c.kind}-${c.lat.toFixed(4)}-${c.lng.toFixed(4)}`.replace(/\./g, '_');
    out.push({
      id, name: `${reef ? 'Reef edge' : 'Grass edge'}, ${placeName(c.lat, c.lng, ramps, zoneName[c.area])}`,
      lat: main.lat, lng: main.lng,
      type: reef ? 'shell_edge' : 'flat_edge', bottom: reef ? 'shell' : 'grass',
      depthShallowFt: main.depthShallowFt, depthDeepFt: main.depthDeepFt, depthKnown: main.depthKnown, depthQuality: main.depthQuality,
      orientationDeg: main.orientationDeg, fetchMi: main.fetchMi, drain: 0,
      vintage: c.layer.year,
      origin: 'candidate', status: 'unverified', confidence: 'low',
      basis: main.basis, stations,
      sources: [{ layer: c.layer.label, date: String(c.layer.year) }].concat(depth ? [{ layer: `NOAA ENC ${depth.chart} Depth_Area`, date: 'current' }] : []).concat(shore ? [{ layer: 'OpenStreetMap coastline', date: 'weekly' }] : [])
    });
  }

  const doc = {
    _readme: 'Generated by collector/candidates.mjs. Suggested spots from mapped habitat (TPWD oyster and seagrass layers), NOAA ENC chart depth and the OSM shoreline. Unverified: rate them on the page; a thumbs-down hides one, results tune the ranking by spot type. Placeholder depths (no chart coverage) are flagged depthKnown false.',
    generated: new Date().toISOString(), rules: { spacingMi: SPACING_MI, minAcres: MIN_ACRES, perZone: PER_ZONE, maxStations: MAX_STATIONS, stationMinTurnDeg: STATION_MIN_TURN, stationMinMi: STATION_MIN_MI, note: 'Judgment-call thresholds, not sourced; tune with feedback.' },
    sources, problems, candidates: out
  };
  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(doc));
  console.log(`candidates: ${out.length} (${out.filter((c) => c.type === 'shell_edge').length} reef, ${out.filter((c) => c.type === 'flat_edge').length} grass), ${out.filter((c) => c.depthKnown).length} with chart depth, ${out.reduce((n, c) => n + c.stations.length, 0)} stations; problems: ${problems.join(' | ') || 'none'}`);
  await copyOut();
}
async function copyOut() {
  if ((await ageMs(cachePath)) === Infinity) return;
  await mkdir(dirname(outPath), { recursive: true });
  await copyFile(cachePath, outPath);
  console.log(`wrote ${outPath}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = 1; });
