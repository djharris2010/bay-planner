#!/usr/bin/env node
// Spot generator (spec build step 5). Turns mapped habitat into suggested spots for DJ to rate:
//   - TPWD oyster reef polygons -> "shell edge" candidates (one per reef cluster)
//   - TPWD seagrass polygons    -> "flat edge" candidates at the grass edge facing the most open water
//   - NOAA ENC dredged channels, OSM waterway mouths and passes -> channel edge, drain mouth and pass candidates (flounder structure)
// Depth comes from NOAA ENC charts (Depth_Area bands, meters -> feet); wind exposure from the OSM shoreline.
// Output: site/data/candidates.json, all marked origin 'candidate', status 'unverified', with basis + sources.
// Cached weekly like the shoreline (the layers change rarely). Fails soft: a layer that is down is skipped and listed.
//
// Usage: node collector/candidates.mjs [--region <id>] [--cache .cache/candidates.json] [--out site/data/candidates.json] [--shore site/data/shoreline.json] [--force]
// With --region, only that region's box and zones are used, and the defaults move to .cache/<id>/ and out/regions/<id>/.
import { readFile, writeFile, mkdir, stat, copyFile, utimes } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { ringArea, ringCentroid, milesBetween, round1, thinBySpacing, bearingName, parseRamps, seabedBottom, shoreIndex, distToShoreMi, waterwayMouths, structureTip, gridCell, regionConfig, dropGuard, spotRegion, shapeNear, linesNear, clockwiseRing, openBayWithin, spotId, pointInRing } from './lib.mjs';
import { overpass, fallbacks } from './overpass.mjs';
import { buildWaterIndex, fixPin, checkPoint, channelLip, passEdge, inLake, findNarrows, flowOut, mappedWater, BANK_FT, MAX_MOVE_FT } from './water.mjs';
import { DEM_SOURCE, BLUETOPO_SOURCE, ringPoints, depthsFromRing, datumStations, nearestDatum, sampleNavd, bluetopoSample, surveyLabel } from './dem.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = createRequire(import.meta.url)('../site/js/engine.js');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const REGION = arg('--region', null);
const cachePath = resolve(ROOT, arg('--cache', REGION ? `.cache/${REGION}/candidates.json` : '.cache/candidates.json'));
const outPath = resolve(ROOT, arg('--out', REGION ? `out/regions/${REGION}/candidates.json` : 'site/data/candidates.json'));
const shorePath = resolve(ROOT, arg('--shore', REGION ? `out/regions/${REGION}/shoreline.json` : 'site/data/shoreline.json'));
const finePath = resolve(ROOT, arg('--fine', REGION ? `.cache/${REGION}/shoreline-fine.json` : '.cache/shoreline-fine.json'));
// Last good copies (DJ, Dec 7): OSM answers (overpass.mjs) and the last complete spot list, kept across runs per region.
if (REGION && !process.env.OSM_CACHE_DIR) process.env.OSM_CACHE_DIR = resolve(ROOT, `.cache/${REGION}/osm`);
if (REGION && !process.env.OSM_BACKUP_DIR) process.env.OSM_BACKUP_DIR = resolve(ROOT, `.osm-backup/${REGION}`);
const lastGoodPath = resolve(ROOT, arg('--last-good', REGION ? `.cache/${REGION}/osm/last-good-candidates.json` : '.cache/last-good-candidates.json'));
// Bay = a point seeing 0.5+ mi of water in 4 of 16 directions, or in a tidal back lake, reached within 1 mi by water
// in ~100 ft steps (DJ, Dec 8, 5b; loosened after the first cut dropped 98 spots, Clear Creek and river mouths included).
const OPEN_BAY = { mi: 1, fetchMi: 0.5, dirs: 4, step: 0.02 };
const FINDER_VERSION = process.env.FINDER_VERSION || null; // the candidates cache key version; a bump means the finder changed
let WATER = null; // full-detail water index (water.mjs), loaded once in main()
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
  // Phase 1 (Dec 8): sidescan + singlebeam survey, 2017, ground-truthed (>80% producer accuracy). Classes "Oyster Reef" and
  // "Shell Substrate", both natural oyster bed. San Antonio Bay has no public oyster map yet (known gap; seagrass + structure only).
  { key: 'oyster_espiritu_santo', kind: 'reef', label: 'TPWD oyster habitat, Espiritu Santo Bay 2017', svc: 'Espiritu_Santo_Oyster2017_TPWD', year: 2017 },
  // In-bay restored oyster reefs (DJ, Dec 7): treated as reef/shell like the other oyster layers, no special label.
  { key: 'oyster_restoration_2021', kind: 'reef', label: 'TPWD oyster restoration sites, 2021', svc: 'TPWD_Oyster_Restoration_Sites_Mar2021', year: 2021 },
  // Phase 3 (research pt 6): TPWD Habitat Assessment Team maps for the Aransas system. Copano: sidescan + singlebeam,
  // 2013-14, 89.6% overall accuracy. Aransas Bay 2023 layers are oyster-only and seagrass-only (no class filter needed);
  // the oyster layer also reaches the Mesquite/Carlos reefs in the mid region. Seagrass 2023 is classified from 2015-2018
  // imagery (year 2018 for confidence) and overlaps the 2021 merged layer: a grass patch whose centre falls inside a kept
  // grass patch from the other layer is skipped. Each service holds all its polygons in 1-3 multipart features
  // (count checked Dec 8), so every outer ring is kept.
  { key: 'oyster_copano', kind: 'reef', label: 'TPWD oyster habitat, Copano Bay 2013-14', svc: 'Copano_OysterOnlyshp', year: 2014, multipart: true },
  { key: 'oyster_aransas_2023', kind: 'reef', label: 'TPWD oyster habitat, Aransas Bay 2023', svc: 'TPWD_AransasBay_Habitat_Oyster_2023', year: 2023, multipart: true },
  { key: 'seagrass_aransas_2023', kind: 'grass', label: 'TPWD seagrass, Aransas Bay (2015-2018 imagery, published 2023)', svc: 'TPWD_AransasBay_Habitat_Seagrass_2023', year: 2018, multipart: true },
  { key: 'seagrass_tpwd_2021', kind: 'grass', label: 'TPWD seagrass, merged 2021', svc: 'Seagrass_Merged_Layer__TPWD_2021', year: 2021 }
];
// Judgment calls, not sourced (tune with DJ's feedback): skip patches under 1 acre; candidates at least 0.75 mi apart;
// at most 12 per zone so the map stays readable (largest habitat first).
const SPACING_MI = 0.75, MIN_ACRES = 1, PER_ZONE = 12;
// Heat zone outline: the structure within this many miles of the pin (judgment call; keeps the file small).
const SHAPE_MI = 0.6;
const STATION_SHAPE_MI = 0.35; // outline piece saved per station (pin position); the map lights at most 0.3 mi of it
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
const PARTIAL_RETRY_H = 6;
async function ageMs(p) { try { return Date.now() - (await stat(p)).mtimeMs; } catch { return Infinity; } }

// All polygons of a layer inside the bounds, as arrays of outer rings [[lat,lng],...].
export function outerRings(rings) {
  const signed = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[i][0] - r[j][0]) * (r[i][1] + r[j][1]); return a / 2; };
  return rings.filter((r) => r.length > 3 && signed(r) > 0); // edge j->i: (x_i - x_j)(y_i + y_j) sums positive for a clockwise ring
}
async function polygons(svc, bounds, { multipart = false } = {}) {
  const [[s, w], [n, e]] = bounds, out = [], url = `${TPWD}/${svc}/FeatureServer/0`;
  const meta = await getJson(`${url}?f=json`);
  const page = !!(meta.advancedQueryCapabilities && meta.advancedQueryCapabilities.supportsPagination);
  const size = Math.min(meta.maxRecordCount || 1000, 2000);
  for (let offset = 0; offset < 50000; offset += size) {
    const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', f: 'json' });
    if (page) { q.set('resultOffset', String(offset)); q.set('resultRecordCount', String(size)); }
    const j = await getJson(`${url}/query?${q}`);
    for (const f of j.features || []) {
      const raw = (f.geometry && f.geometry.rings) || [];
      // Multipart layers (TPWD's dissolved Aransas maps hold every reef or bed in 1-3 features): keep every outer ring.
      // Esri outer rings run clockwise, so their shoelace area in x/y is negative; holes run the other way.
      if (multipart) { for (const r of outerRings(raw)) out.push(r.map(([x, y]) => [y, x])); continue; }
      const rs = raw.map((r) => r.map(([x, y]) => [y, x]));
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
      // Shallowest band nearby that is under water at chart datum (drying bands are mud, not the flat beside an edge).
      const wet = (near.features || []).filter((f) => v(f.attributes.DRVAL2) > 0).map((f) => v(f.attributes.DRVAL1));
      const shallowest = wet.length ? Math.min(...wet) : lo;
      let deepM = deepest, quality = 'chart';
      if (deepest <= lo) {
        // No deeper band nearby: use this band's own range if it is narrow, else flag it as coarse (shallow + 3 ft).
        if (hi - lo <= 2) deepM = hi; else { deepM = lo + 3 / M_TO_FT; quality = 'coarse'; }
      }
      return { chart: L.svc, atM: [lo, hi], nearDeepM: deepest, nearShallowM: shallowest, quality,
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

// Nearest zone across ALL regions (cfg.allAreas from regionConfig), so overlapping region boxes never build a spot twice:
// a spot is kept only by the region that owns its nearest zone (inRegion).
const allAreas = (cfg) => cfg.allAreas || cfg.areas;
function zoneOf(cfg, lat, lng) {
  let best = null, bd = Infinity;
  for (const a of allAreas(cfg)) { const d = milesBetween([lat, lng], a.center); if (d < bd) { bd = d; best = a.id; } }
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

// ---------- Flounder structure: channel edges, drain mouths, passes ----------
// TPWD: flounder lie on silt/clay bottoms and ambush from the mud; in the cold months they gather in channels,
// passes and deep guts leading to the Gulf. So the finder also maps (judgment-call caps below, not sourced):
//   - channel edges: NOAA ENC Dredged_Area polygon edges with a 3 ft or bigger drop to the charted flats beside them
//   - drain mouths: OSM rivers, streams, canals and tidal channels whose end touches the bay shoreline
//   - passes: OSM natural=strait features (San Luis Pass and the like)
// Bottom comes from the nearest ENC seabed sounding within 1 mi; none nearby -> 'mixed' and the basis says so.
const MIN_DROP_FT = 3, SEABED_MI = 1;
// Caps for drains, channel edges and hard structure are per 5-mile grid cell, not per zone (DJ, Dec 6): a zone-wide cap
// let the open bay take every slot and left back lakes like Clear Lake empty. 2 of each kind per cell is a judgment call.
const CELL_MI = 5, STRUCT_PER_CELL = 2;
// A hand-listed pass within this distance of an OSM pass is treated as the same pass (judgment call).
const NAMED_PASS_DUP_MI = 1;
const cellOf = (lat, lng) => gridCell(lat, lng, CELL_MI);
async function encLayer(svc, re) {
  const j = await getJson(`${ENC}/${svc}/MapServer?f=json`);
  const L = (j.layers || []).find((l) => re.test(l.name));
  return L ? L.id : null;
}
async function encQuery(svc, id, bounds, outFields) {
  const [[s, w], [n, e]] = bounds, out = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const q = new URLSearchParams({ geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields, returnGeometry: 'true', resultOffset: String(offset), resultRecordCount: '1000', f: 'json' });
    const j = await getJson(`${ENC}/${svc}/MapServer/${id}/query?${q}`);
    out.push(...(j.features || []));
    if (!j.exceededTransferLimit || !(j.features || []).length) break;
  }
  return out;
}
async function seabedPoints(bounds, problems) {
  const pts = [];
  for (const [svc, re] of [['enc_harbour', /Harbor\.Seabed_Area_point$/], ['enc_coastal', /Coastal\.Seabed_Area_point$/]]) {
    try {
      const id = await encLayer(svc, re); if (id == null) continue;
      for (const f of await encQuery(svc, id, bounds, 'NATSUR')) {
        const b = seabedBottom(f.attributes.NATSUR), g = f.geometry || {};
        if (b && g.x != null) pts.push({ lat: g.y, lng: g.x, bottom: b, natsur: f.attributes.NATSUR });
      }
    } catch (e) { problems.push(`ENC seabed ${svc}: ${e.message}`); }
  }
  return pts;
}
function nearestBottom(seabed, lat, lng) {
  let best = null, bd = Infinity;
  for (const p of seabed) { const d = milesBetween([lat, lng], [p.lat, p.lng]); if (d < bd) { bd = d; best = p; } }
  return best && bd <= SEABED_MI ? { bottom: best.bottom, natsur: best.natsur, mi: bd } : null;
}
// Open Gulf check: fetch runs 15 mi (the cap) to the SE, S and SW -> not inside a bay.
// config.spotPins entry for a spot of `kind` whose pin is within nearFt of the entry's `near` or `to` point, or null.
function handPin(cfg, kind, p) {
  const pins = cfg.spotPins || {}, nearFt = pins.nearFt || 600;
  const ft = (a, b) => Math.hypot((a[0] - b[0]) * 364000, (a[1] - b[1]) * 364000 * Math.cos((a[0] * Math.PI) / 180));
  return (pins.spots || []).find((x) => x.kind === kind && Math.min(ft(p, x.near), ft(p, x.to)) <= nearFt) || null;
}
function inGulf(f16) { return !!f16 && [6, 8, 10].every((i) => f16[i] >= 14.9); }

async function structureCandidates(cfg, shore, enc, problems, sources) {
  const out = [], seabed = await seabedPoints(cfg.region.bounds, problems);
  sources.enc_seabed = { label: 'NOAA ENC seabed soundings (NATSUR)', url: `${ENC}/enc_harbour/MapServer`, features: seabed.length, year: 'current' };
  const bottomFor = (lat, lng) => nearestBottom(seabed, lat, lng);

  // Channel edges
  try {
    const id = await encLayer('enc_harbour', /Harbor\.Dredged_Area$/);
    const feats = id == null ? [] : await encQuery('enc_harbour', id, cfg.region.bounds, 'DRVAL1,OBJNAM');
    sources.enc_dredged = { label: 'NOAA ENC dredged channels', url: `${ENC}/enc_harbour/MapServer/${id}`, features: feats.length, year: 'current' };
    const idx = shore ? shoreIndex(shore) : null, verts = [];
    for (const f of feats) {
      const dM = Number(f.attributes.DRVAL1) || 0; if (dM < 2) continue;
      const ring = ((f.geometry && f.geometry.rings) || [])[0] || [];
      const rll = ring.map(([x, y]) => [y, x]);
      if (rll.length > 1 && rll[0][0] === rll[rll.length - 1][0] && rll[0][1] === rll[rll.length - 1][1]) rll.pop();
      const step = Math.max(1, Math.floor(rll.length / 30));
      for (let i = 0; i < rll.length; i += step) {
        const [lat, lng] = rll[i];
        verts.push({ lat, lng, dM, ring: rll, i, name: f.attributes.OBJNAM || null, shoreMi: idx ? distToShoreMi(idx, lat, lng) : 1 });
      }
    }
    // Channels close to land first (cuts, pass channels, ICW along the marsh), then spread out and capped per zone.
    verts.sort((a, b) => a.shoreMi - b.shoreMi);
    const kept = [], perZone = {};
    const CF = (cfg.finderFilters && cfg.finderFilters.channel) || {};
    const excl = (CF.excludeNamePatterns || []).map((t) => t.toLowerCase()), hsc = CF.shipChannelAboveMorgansPoint;
    const fstat = { industrial: 0, narrow: 0 };
    for (const v of verts) {
      // Option 2 (DJ, Dec 7): no industrial channels, no Houston Ship Channel above Morgans Point.
      if (v.name && excl.some((t) => v.name.toLowerCase().indexOf(t) >= 0)) { fstat.industrial++; continue; }
      if (hsc && v.lat > hsc.aboveLat && v.lng < hsc.westOfLng) { fstat.industrial++; continue; }
      // Pin on the lip just outside the cut; skip cuts narrower than minCutWidthFt (DJ: 100 ft).
      let lip = channelLip(v.ring, v.i, CF.lipOffsetFt || 30);
      if (!lip) continue;
      if (lip.widthFt < (CF.minCutWidthFt || 100)) { fstat.narrow++; continue; }
      // Narrow cuts (Dec 7, Moses Bayou): outside the cut is often the bank, so the pin goes the same distance inside
      // the dredged edge instead, which is water by definition and still on the drop.
      lip.inside = lip.widthFt < (CF.insideBelowWidthFt || 300);
      if (lip.inside) { const w = lip.widthFt; lip = channelLip(v.ring, v.i, -(CF.lipOffsetFt || 30)); lip.widthFt = w; lip.inside = true; }
      v.pin = lip;
      const area = zoneOf(cfg, v.lat, v.lng);
      if ((perZone[cellOf(v.lat, v.lng)] || 0) >= STRUCT_PER_CELL || !thinBySpacing(kept, v, SPACING_MI) || milesBetween([v.lat, v.lng], allAreas(cfg).find((a) => a.id === area).center) > 20) continue;
      const f16 = shore ? P.fetchByDir(v.lat, v.lng, shore, 15) : null; if (inGulf(f16)) continue;
      const d = enc.length ? await depthAt(enc, v.lat, v.lng) : null;
      const deepFt = round1(Math.max(v.dM, d ? d.nearDeepM : 0) * M_TO_FT), shallowFt = d ? round1(d.nearShallowM * M_TO_FT) : null;
      if (shallowFt == null || deepFt - shallowFt < MIN_DROP_FT) continue;
      perZone[cellOf(v.lat, v.lng)] = (perZone[cellOf(v.lat, v.lng)] || 0) + 1; kept.push(v);
      const b = bottomFor(v.lat, v.lng);
      out.push({ kind: 'channel', lat: v.pin.lat, lng: v.pin.lng, area, f16, label: v.name ? `Channel edge, ${v.name}` : 'Channel edge', type: 'cut', bottom: b ? b.bottom : 'mixed',
        shape: shapeNear(v.ring, v.lat, v.lng, SHAPE_MI * 0.5), // the dredged edge (the drop) along the pin
        depthShallowFt: shallowFt, depthDeepFt: deepFt, depthKnown: true, depthQuality: 'chart', vintage: 'current', chartFt: [round1(d.atM[0] * M_TO_FT), round1(d.atM[1] * M_TO_FT)],
        basis: `Dredged channel ${round1(v.dM * M_TO_FT)} ft beside charted flats from ${shallowFt} ft (${round1(deepFt - shallowFt)} ft drop); pin ${CF.lipOffsetFt || 30} ft ${v.pin.inside ? 'inside the edge of the narrow cut' : 'outside the cut, on the lip'} (cut ${isFinite(v.pin.widthFt) ? Math.round(v.pin.widthFt) + ' ft' : 'wide'} across); ` + (b ? `chart bottom ${b.natsur} ${round1(b.mi)} mi away` : 'no charted bottom within 1 mi'),
        sources: [{ layer: 'NOAA ENC Dredged_Area', date: 'current' }, { layer: `NOAA ENC ${d.chart} Depth_Area`, date: 'current' }].concat(b ? [{ layer: 'NOAA ENC seabed soundings', date: 'current' }] : []) });
    }
    console.log(`channel edges: ${fstat.industrial} industrial vertices skipped, ${fstat.narrow} in cuts under ${CF.minCutWidthFt || 100} ft wide skipped`);
  } catch (e) { problems.push(`Channel edges: ${e.message}`); }

  // Drain mouths and passes from OSM
  if (shore) {
    const idx = shoreIndex(shore), [[s, w], [n, e]] = cfg.region.bounds;
    try {
      const j = await overpass(`[out:json][timeout:180];way["waterway"~"^(river|stream|canal|tidal_channel)$"](${s},${w},${n},${e});out tags geom;`, 'drains');
      const mouths = waterwayMouths(j.elements, idx, 0.1).sort((a, b) => (b.name ? 1 : 0) - (a.name ? 1 : 0) || (a.kind === 'canal') - (b.kind === 'canal'));
      sources.osm_waterways = { label: 'OpenStreetMap waterways (mouths at the bay shoreline)', url: 'https://www.openstreetmap.org', features: mouths.length, year: 'weekly' };
      const kept = [], perZone = {};
      for (const m of mouths) {
        const area = zoneOf(cfg, m.lat, m.lng);
        if ((perZone[cellOf(m.lat, m.lng)] || 0) >= STRUCT_PER_CELL || !thinBySpacing(kept, m, SPACING_MI)) continue;
        // Step 0.05 mi off the mouth toward the most open water so the point sits in the bay, not on the bank.
        const f0 = P.fetchByDir(m.lat, m.lng, shore, 15), mx = f0.indexOf(Math.max(...f0)), r = (mx * 22.5 * Math.PI) / 180;
        if (f0[mx] < 0.2) continue; // inland pond or ditch end
        const lat = m.lat + (0.05 / 69) * Math.cos(r), lng = m.lng + (0.05 / (69 * Math.cos((m.lat * Math.PI) / 180))) * Math.sin(r);
        const f16 = P.fetchByDir(lat, lng, shore, 15); if (inGulf(f16)) continue;
        // One open-water rule for every drain, named or not (DJ, Dec 8): bay water within OPEN_BAY.mi, tested below.
        // It replaces the old 0.3 mi test for unnamed drains and wins over "named drains are always kept".
        // Unnamed ones that fail are skipped here so they do not use up a grid cell's slots; named ones are tested and
        // reported in the drop list where the spots are thinned.
        if (!m.name && openBayWithin(lat, lng, shore, { ...OPEN_BAY, isBay: WATER ? (la, ln) => inLake(WATER, la, ln) : null, isWater: mappedWater(WATER) }) == null) continue;
        perZone[cellOf(m.lat, m.lng)] = (perZone[cellOf(m.lat, m.lng)] || 0) + 1; kept.push(m);
        const d = enc.length ? await depthAt(enc, lat, lng) : null, b = bottomFor(lat, lng);
        // Heat-zone shape (DJ, Dec 7): the last 0.3 mi of the bayou or creek, plus the banks right at its mouth.
        const dl = [shapeNear(m.geom, m.lat, m.lng, 0.3, 30, true)].filter(Boolean).map((x) => x.pts).concat(linesNear(shore, m.lat, m.lng, 0.12, 2));
        out.push({ kind: 'drain', lat, lng, area, f16, label: `Drain mouth, ${m.name || 'unnamed ' + m.kind.replace('_', ' ')}`, type: 'drain_mouth', bottom: b ? b.bottom : 'mixed',
          ...(dl.length ? { shape: { lines: dl } } : {}),
          depthShallowFt: d ? d.shallowFt : 1, depthDeepFt: d ? d.deepFt : 3, depthKnown: !!d && d.quality === 'chart', depthQuality: d ? d.quality : 'none', vintage: 'weekly', chartFt: d ? [round1(d.atM[0] * M_TO_FT), round1(d.atM[1] * M_TO_FT)] : null,
          basis: `${m.name || 'Unnamed ' + m.kind.replace('_', ' ')} (OSM ${m.kind}) reaches the bay here; ` + (d ? `NOAA chart band ${ftR(d.atM)} ft` : 'no chart depth (placeholder 1-3 ft)') + '; ' + (b ? `chart bottom ${b.natsur} ${round1(b.mi)} mi away` : 'no charted bottom within 1 mi'),
          sources: [{ layer: 'OpenStreetMap waterways', date: 'weekly' }].concat(d ? [{ layer: `NOAA ENC ${d.chart} Depth_Area`, date: 'current' }] : []).concat(b ? [{ layer: 'NOAA ENC seabed soundings', date: 'current' }] : []) });
      }
    } catch (e) { problems.push(`Drain mouths: ${e.message}`); }
    // One pass candidate at a point. srcLayer/srcNote say where the point came from (OSM strait or DJ's hand list).
    const passes = [];
    const PASS_EDGE_FT = ((cfg.finderFilters && cfg.finderFilters.pass) || {}).passEdgeFt || 150;
    const addPass = async (lat0, lng0, name, srcLayer, srcNote) => {
      passes.push({ lat: lat0, lng: lng0, name }); // the center, for de-duplicating OSM vs the hand list
      // Option 4 (DJ, Dec 7): pin on the pass edge, PASS_EDGE_FT off the nearer bank, not mid-channel.
      const edge = WATER ? passEdge(WATER, lat0, lng0, PASS_EDGE_FT) : null;
      let lat = edge ? edge.lat : lat0, lng = edge ? edge.lng : lng0;
      if (edge) srcNote += `; pin ${Math.round(edge.bankFt)} ft off the nearer bank`;
      // A pin moved by hand after a photo check (config.spotPins, DJ Dec 8) is placed here, before the water check, depth,
      // flow direction and place name are worked out, so all of them come from the new point (Fable).
      const hp = handPin(cfg, 'pass', [lat, lng]);
      // The id stays the one the finder's own pin gives (Fable): thumbs, fished-it and catch logs keep pointing at the
      // spot, and the merge fallback (applySpotPins) keeps the same id.
      const idAt = hp ? [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5] : null;
      if (hp) { lat = hp.to[0]; lng = hp.to[1]; srcNote += `; pin moved by hand after a photo check (${hp.why})`; }
      const area = zoneOf(cfg, lat, lng);
      let d = enc.length ? await depthAt(enc, lat, lng) : null; if (d && d.atM[1] <= 0) d = null; // drying center: depth unknown
      const b = bottomFor(lat, lng), f16 = P.fetchByDir(lat, lng, shore, 15);
      const pl = linesNear(shore, lat, lng, 0.3, 3); // the pass's banks near the pin
      out.push({ kind: 'pass', lat, lng, area, f16, ...(idAt ? { idAt } : {}), label: /pass|cut|roads|channel/i.test(name) ? name : `${name} (narrows)`, type: 'cut', bottom: b ? b.bottom : 'mixed',
        ...(pl.length ? { shape: { lines: pl } } : {}),
        depthShallowFt: d ? d.shallowFt : 3, depthDeepFt: d ? d.deepFt : 8, depthKnown: !!d && d.quality === 'chart', depthQuality: d ? d.quality : 'none', vintage: 'weekly', chartFt: d ? [round1(d.atM[0] * M_TO_FT), round1(d.atM[1] * M_TO_FT)] : null,
        basis: `${name} (${srcNote}): a constriction where tide current runs; ` + (d ? `NOAA chart band ${ftR(d.atM)} ft` + (d.nearDeepM > d.atM[0] ? `, deepest nearby ${round1(d.nearDeepM * M_TO_FT)} ft` : '') : 'no usable chart depth (placeholder 3-8 ft)'),
        sources: [{ layer: srcLayer, date: srcLayer === 'OpenStreetMap straits' ? 'weekly' : 'GNIS' }].concat(d ? [{ layer: `NOAA ENC ${d.chart} Depth_Area`, date: 'current' }] : []).concat(b ? [{ layer: 'NOAA ENC seabed soundings', date: 'current' }] : []) });
    };
    try {
      const j = await overpass(`[out:json][timeout:120];nwr["natural"="strait"](${s},${w},${n},${e});out tags center;`, 'passes');
      let nPass = 0; const seen = new Set();
      for (const el of j.elements) {
        const c = el.center || { lat: el.lat, lon: el.lon }; if (c.lat == null) continue;
        const name = (el.tags && el.tags.name) || 'Unnamed pass';
        if (seen.has(name)) continue; seen.add(name); // a pass mapped as several pieces
        await addPass(c.lat, c.lon, name, 'OpenStreetMap straits', 'OSM strait'); nPass++;
      }
      sources.osm_straits = { label: 'OpenStreetMap passes (natural=strait)', url: 'https://www.openstreetmap.org', features: nPass, year: 'weekly' };
    } catch (e) { problems.push(`Passes: ${e.message}`); }
    // DJ's hand list of named passes and cuts (config namedPasses, Dec 7): always suggested, even when OSM is down.
    // Skipped when an OSM pass already sits within 1 mi (same pass mapped twice).
    try {
      let nNamed = 0;
      for (const p of (cfg.namedPasses && cfg.namedPasses.list) || []) {
        if (cfg.region.id && spotRegion(cfg, p.lat, p.lng) !== cfg.region.id) continue; // another region's pass
        if (passes.some((q) => milesBetween([q.lat, q.lng], [p.lat, p.lng]) < NAMED_PASS_DUP_MI)) continue;
        await addPass(p.lat, p.lng, p.name, 'Named passes list (USGS GNIS points)', `named pass list, ${p.src}`); nNamed++;
      }
      sources.named_passes = { label: 'Named passes and cuts (hand list, USGS GNIS points)', url: 'https://www.usgs.gov/tools/geographic-names-information-system-gnis', features: nNamed, year: 'GNIS' };
    } catch (e) { problems.push(`Named passes: ${e.message}`); }
    // Narrows (DJ, Dec 7, option C: the Taylor Lake inlet at NASA Pkwy was missed): pinch points found from the water
    // outline itself, so lake inlets and cuts between islands show up without an OSM tag. Scored as a cut with full
    // current, like a pass. Capped at 1 per 5-mile cell (most open on both ends first); skipped near a pass, in the
    // Houston Ship Channel box, in the open Gulf, or over 20 mi from a zone center.
    if (WATER) try {
      const t0 = Date.now(), NF = (cfg.finderFilters && cfg.finderFilters.narrows) || {};
      const { narrows, stats } = findNarrows(WATER, NF);
      const hsc = ((cfg.finderFilters && cfg.finderFilters.channel) || {}).shipChannelAboveMorgansPoint;
      // DJ, Dec 7 (middle ground): only sharp pinches (5x contrast), 1 per 5-mile cell, and current scales with the
      // pinch: 5x scores like a channel edge (drain 0.5), 15x and up like a pass (drain 1). Judgment calls, not sourced.
      const MIN_CONTRAST = NF.minContrast || 5, PER_CELL = NF.perCell || 1, FULL_AT = NF.fullCurrentContrast || 15;
      const perCell = {}; let nN = 0;
      for (const c of narrows.sort((a, b) => b.contrast - a.contrast)) {
        if (c.contrast < MIN_CONTRAST) continue;
        if (hsc && c.lat > hsc.aboveLat && c.lng < hsc.westOfLng) continue;
        if (passes.some((q) => milesBetween([q.lat, q.lng], [c.lat, c.lng]) < 0.5)) continue;
        const area = zoneOf(cfg, c.lat, c.lng);
        if (milesBetween([c.lat, c.lng], allAreas(cfg).find((a) => a.id === area).center) > 20) continue;
        if ((perCell[cellOf(c.lat, c.lng)] || 0) >= PER_CELL) continue;
        const edge = passEdge(WATER, c.lat, c.lng, PASS_EDGE_FT), lat = edge ? edge.lat : c.lat, lng = edge ? edge.lng : c.lng;
        const f16 = P.fetchByDir(lat, lng, shore, 15); if (inGulf(f16)) continue;
        perCell[cellOf(c.lat, c.lng)] = (perCell[cellOf(c.lat, c.lng)] || 0) + 1; nN++;
        let d = enc.length ? await depthAt(enc, lat, lng) : null; if (d && d.atM[1] <= 0) d = null;
        const b = bottomFor(lat, lng);
        const current = round1(0.5 + 0.5 * Math.min(1, Math.max(0, (c.contrast - MIN_CONTRAST) / (FULL_AT - MIN_CONTRAST))));
        const nl = linesNear(shore, lat, lng, 0.15, 2); // both banks of the pinch
        out.push({ kind: 'narrows', current, lat, lng, area, f16, label: `Narrows (${c.widthFt} ft wide)`, type: 'cut', bottom: b ? b.bottom : 'mixed',
          ...(nl.length ? { shape: { lines: nl } } : {}),
          depthShallowFt: d ? d.shallowFt : 3, depthDeepFt: d ? d.deepFt : 8, depthKnown: !!d && d.quality === 'chart', depthQuality: d ? d.quality : 'none', vintage: 'weekly', chartFt: d ? [round1(d.atM[0] * M_TO_FT), round1(d.atM[1] * M_TO_FT)] : null,
          basis: `Water pinches to ${c.widthFt} ft between two wider waters (${c.openFt}+ ft across at both ends, ${c.lenFt} ft end to end), found from the OSM water outline: tide current funnels through here (pinch ${round1(c.contrast)}x, current rated ${current} of 1)` + (edge ? `; pin ${Math.round(edge.bankFt)} ft off the nearer bank` : '') + '; ' + (d ? `NOAA chart band ${ftR(d.atM)} ft` + (d.nearDeepM > d.atM[0] ? `, deepest nearby ${round1(d.nearDeepM * M_TO_FT)} ft` : '') : 'no usable chart depth (placeholder 3-8 ft)'),
          sources: [{ layer: 'OpenStreetMap water outline (narrows)', date: 'weekly' }].concat(d ? [{ layer: `NOAA ENC ${d.chart} Depth_Area`, date: 'current' }] : []).concat(b ? [{ layer: 'NOAA ENC seabed soundings', date: 'current' }] : []) });
      }
      sources.osm_narrows = { label: 'Narrows from the OSM water outline (lake inlets, cuts between islands)', url: 'https://www.openstreetmap.org', features: nN, year: 'weekly' };
      console.log(`narrows: ${stats.samples} bank samples, ${stats.tried} checked, ${narrows.length} found, ${nN} kept (${Date.now() - t0} ms): ` + out.filter((c) => c.kind === 'narrows').map((c) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)} ${c.label.match(/\d+/)[0]} ft`).join(' | '));
    } catch (e) { problems.push(`Narrows: ${e.message}`); }
    // Hard structure: jetties, groynes, breakwaters and piers (sheepshead, drum, bull reds, flounder in the fall run).
    // Judgment calls, not sourced: the tip farthest from shore, named and longer ones first, 5 per zone. No Gulf filter,
    // since the pass jetties are the point.
    try {
      const j = await overpass(`[out:json][timeout:120];way["man_made"~"^(pier|groyne|breakwater)$"](${s},${w},${n},${e});out tags geom;`, 'structure');
      const tips = j.elements.map((el) => ({ el, tip: structureTip(el, idx) })).filter((x) => x.tip)
        .sort((x, y) => ((y.el.tags && y.el.tags.name) ? 1 : 0) - ((x.el.tags && x.el.tags.name) ? 1 : 0) || y.tip.lengthMi - x.tip.lengthMi);
      const kept = [], perZone = {}; let nS = 0;
      for (const { el, tip } of tips) {
        const area = zoneOf(cfg, tip.lat, tip.lng); if (!area) continue;
        // Tidal water only: within 0.5 mi of the bay/Gulf shoreline and 20 mi of a zone center (drops piers on inland ponds).
        if (distToShoreMi(idx, tip.lat, tip.lng) > 0.5 || milesBetween([tip.lat, tip.lng], allAreas(cfg).find((a) => a.id === area).center) > 20) continue;
        if ((perZone[cellOf(tip.lat, tip.lng)] || 0) >= STRUCT_PER_CELL || !thinBySpacing(kept, tip, SPACING_MI * 0.5)) continue;
        const f16 = P.fetchByDir(tip.lat, tip.lng, shore, 15); if (Math.max(...f16) < 0.2) continue; // inland or in a slip
        perZone[cellOf(tip.lat, tip.lng)] = (perZone[cellOf(tip.lat, tip.lng)] || 0) + 1; kept.push(tip); nS++;
        const mm = el.tags.man_made, kind = mm === 'groyne' ? 'jetty' : mm, name = el.tags.name || null;
        const d = enc.length ? await depthAt(enc, tip.lat, tip.lng) : null, dd = d && d.atM[1] > 0 ? d : null;
        const sg = shapeNear((el.geometry || []).filter((q) => q && q.lat != null).map((q) => [q.lat, q.lon]), tip.lat, tip.lng, SHAPE_MI, 40, true);
        out.push({ kind: 'structure', lat: tip.lat, lng: tip.lng, area, f16, label: name ? `${name} (${kind})` : `Unnamed ${kind}`, type: 'structure', bottom: 'mixed',
          ...(sg ? { shape: sg } : {}), // the jetty or pier itself
          depthShallowFt: dd ? dd.shallowFt : 3, depthDeepFt: dd ? dd.deepFt : 8, depthKnown: !!dd && dd.quality === 'chart', depthQuality: dd ? dd.quality : 'none', vintage: 'weekly', chartFt: dd ? [round1(dd.atM[0] * M_TO_FT), round1(dd.atM[1] * M_TO_FT)] : null,
          basis: `${name || 'Unnamed ' + kind} (OSM man_made=${mm}, ${tip.lengthMi} mi long): rock or piling structure, tip farthest from shore; ` + (dd ? `NOAA chart band ${ftR(dd.atM)} ft` : 'no usable chart depth (placeholder 3-8 ft)'),
          sources: [{ layer: 'OpenStreetMap man_made structures', date: 'weekly' }].concat(dd ? [{ layer: `NOAA ENC ${dd.chart} Depth_Area`, date: 'current' }] : []) });
      }
      sources.osm_structure = { label: 'OpenStreetMap jetties, breakwaters and piers (man_made)', url: 'https://www.openstreetmap.org', features: nS, year: 'weekly' };
    } catch (e) { problems.push(`Hard structure: ${e.message}`); }
  }
  return out;
}

// Replace chart-band depths with topobathy where it has the point under water at MLLW. NOAA BlueTopo comes first:
// it says per cell whether the depth was measured or interpolated between soundings, and from which survey and year.
// BlueTopo cells that are only NOAA's generalized fill (no survey behind them) fall back to NCEI CUDEM. Chart bands
// stay in the basis for comparison, and the run logs how often the depth falls inside the charted band (within 1 ft).
// DJ, Dec 8 (finder math fixes 1 + 2): the water check and the depth check can slide a pin up to MAX_MOVE_FT, after the
// open-bay and Gulf tests ran at the first pin. Run them again where the pin ended up: drains and narrows need bay water
// within OPEN_BAY.mi on mapped water; drains, narrows and channel edges must not be in the Gulf surf (the East Matagorda
// ICW pin was moved onto the beach). Channel edges skip the open-bay test: the ICW land cuts and Moses Lake channel are
// real, fished water more than 1 mi from open bay (photo check).
function finalBayCheck(out, shore, problems) {
  if (!shore) return out;
  const isBay = WATER ? (la, ln) => inLake(WATER, la, ln) : null, isWater = mappedWater(WATER);
  return out.filter((c) => {
    const kind = (String(c.id).match(/^cand-([a-z]+)-/) || [])[1];
    if (kind !== 'drain' && kind !== 'narrows' && kind !== 'channel') return true;
    if (inGulf(P.fetchByDir(c.lat, c.lng, shore, 15))) { problems.push(`Dropped ${c.name}: in the Gulf surf after the pin moved`); return false; }
    if (kind !== 'channel' && openBayWithin(c.lat, c.lng, shore, { ...OPEN_BAY, isBay, isWater }) == null) { problems.push(`Dropped ${c.name}: no bay water within ${OPEN_BAY.mi} mi after the pin moved`); return false; }
    return true;
  });
}

async function applyDem(out, cfg, problems, sources) {
  let stations = [];
  try { stations = await datumStations(getJson, cfg.region.bounds); } catch (e) { problems.push(`Tide datums: ${e.message}`); return null; }
  if (!stations.length) { problems.push('Tide datums: no station with MLLW and NAVD88'); return null; }
  const targets = [];
  for (const c of out) for (const t of c.stations || [c]) targets.push({ c, t, ring: ringPoints(t.lat, t.lng) });
  const stats = { points: targets.length, bluetopo: 0, measured: 0, interpolated: 0, dem: 0, compared: 0, agree: 0, tileScheme: null };
  let bt = null;
  try {
    bt = await bluetopoSample(targets.map((x, i) => ({ k: String(i), pts: x.ring })), resolve(ROOT, 'collector/bluetopo.py'));
    stats.tileScheme = bt.tileScheme;
    console.log(`bluetopo: ${bt.tilesOpened} tiles read, ${bt.errors} point errors (${bt.tileScheme})`);
  } catch (e) { problems.push(`Dropped BlueTopo depth, CUDEM used instead: ${e.message}`); }
  const apply = (x, r, dt, how) => {
    const { c, t } = x;
    if (t.chartFt) { stats.compared++; if (r.atFt >= t.chartFt[0] - 1 && r.atFt <= t.chartFt[1] + 1) stats.agree++; }
    t.depthShallowFt = r.shallowFt; t.depthDeepFt = Math.max(r.deepFt, round1(r.shallowFt + 0.5));
    t.depthKnown = true; t.demFt = r;
    t.basis = (t.basis || c.basis) + `; ${how}: ${r.atFt} ft at the point, ${r.shallowFt}-${r.deepFt} ft within 0.1 mi (MLLW from ${dt.name} datums)`;
  };
  // Topobathy veto (DJ, Dec 7): a channel, drain, structure or pass pin that BlueTopo or CUDEM has data for and shows
  // dry at MLLW (a levee, a bank) moves to the nearest wet point on its sampled ring (132-528 ft out) that also passes
  // the OSM water check, or is dropped. No data at the point means unknown: the pin stays.
  const VETO = /^cand-(channel|drain|structure|pass|narrows)-/;
  // Thresholds (Dec 7): older lidar in CUDEM stores bayou water as a flat surface at the survey-day water level, a foot
  // or so above MLLW, so "above MLLW" alone flags real bayous as dry. A pin counts as dry only at DRY_FT or more above
  // MLLW (above any normal high tide: levees, banks), and it may move to a ring point no higher than WATERISH_FT above
  // MLLW. Judgment calls, not sourced.
  const DRY_FT = 2, WATERISH_FT = 1.5;
  const toFt = (zs, rel) => zs.map((z) => (z == null || !isFinite(z) ? null : round1((rel - z) * M_TO_FT)));
  const vstat = { dry: 0, moved: 0, dropped: 0, keptByHand: 0 };
  const tryMove = (x, dft, dt, how) => {
    for (let j = 1; j < x.ring.length; j++) {
      if (dft[j] == null || dft[j] < -WATERISH_FT) continue;
      const [la, ln] = x.ring[j];
      if (WATER) { const w = checkPoint(WATER, la, ln); if (!w.water || w.bankFt < BANK_FT) continue; }
      const wet = dft.filter((v) => v != null && v >= -WATERISH_FT), movedFt = Math.round(milesBetween([x.t.lat, x.t.lng], [la, ln]) * 5280);
      x.t.lat = Math.round(la * 1e5) / 1e5; x.t.lng = Math.round(ln * 1e5) / 1e5;
      x.t.basis = (x.t.basis || x.c.basis) + `; pin moved ${movedFt} ft: ${how} has the original spot ${-dft[0]} ft above MLLW (land)`;
      apply(x, { atFt: Math.max(0, dft[j]), shallowFt: Math.max(0, Math.min(...wet)), deepFt: Math.max(0, ...wet) }, dt, how);
      vstat.moved++; return true;
    }
    return false;
  };
  let next = 0;
  async function worker() {
    while (next < targets.length) {
      const i = next++, x = targets[i], { c, t } = x;
      const dt = nearestDatum(stations, t.lat, t.lng); if (!dt || dt.mi > 25) continue;
      const g = bt && bt.groups && bt.groups[String(i)];
      const rb = g && g.src && !g.src.generalized ? depthsFromRing(g.z, dt.mllwRelNavd) : null;
      let dry = null; // { dft, how } when a source has data at the pin and it is above MLLW
      if (!rb && g && g.src && !g.src.generalized) { const d = toFt(g.z, dt.mllwRelNavd); if (d[0] != null && d[0] <= -DRY_FT) dry = { dft: d, how: 'NOAA BlueTopo' }; }
      if (rb) {
        stats.bluetopo++; stats[g.src.measured ? 'measured' : 'interpolated']++;
        t.depthQuality = 'bluetopo'; t.depthMeasured = !!g.src.measured; t.depthSurvey = { id: g.src.survey, by: g.src.by, year: g.src.year, uncM: g.src.uncM };
        t.depthNote = surveyLabel(g.src); t.depthMeasuredShare = g.measuredShare;
        apply(x, rb, dt, `NOAA BlueTopo (${t.depthNote})`);
        if (!c.sources.some((s) => s.layer === 'NOAA BlueTopo')) c.sources.push({ layer: 'NOAA BlueTopo', date: g.src.year ? String(g.src.year) : 'current' });
        continue;
      }
      let r = null, tile = null, zc = null;
      try { const s = await sampleNavd(getJson, x.ring); tile = s.tile; zc = s.z; r = depthsFromRing(s.z, dt.mllwRelNavd); } catch { /* no CUDEM answer */ }
      if (!r && zc) { const d = toFt(zc, dt.mllwRelNavd); if (d[0] != null && d[0] <= -DRY_FT) dry = dry || { dft: d, how: `NOAA topobathy${tile ? ' (' + tile + ')' : ''}` }; }
      if (!r) {
        if (dry && VETO.test(c.id)) {
          vstat.dry++;
          // A hand pin flagged keepIfDry (config.spotPins, DJ Dec 9: Cedar Bayou) stays where the photo shows open water:
          // old lidar is weakest on a moving sand inlet. Depth is shown as unknown, not the dry reading.
          const kind = (String(c.id).match(/^cand-([a-z]+)-/) || [])[1], hp = handPin(cfg, kind, [t.lat, t.lng]);
          if (hp && hp.keepIfDry) {
            vstat.keptByHand++;
            t.depthKnown = false; t.depthQuality = 'none'; t.depthShallowFt = 3; t.depthDeepFt = 8; t.chartFt = null; // pass placeholder
            t.basis = (t.basis || c.basis) + `; ${dry.how} has this point ${-dry.dft[0]} ft above MLLW, kept by hand because the photo shows open water (depth unknown)`;
            continue;
          }
          if (!tryMove(x, dry.dft, dt, dry.how)) { t.dryDrop = true; vstat.dropped++; }
        }
        continue;
      }
      stats.dem++;
      t.depthQuality = 'dem'; t.depthMeasured = null; t.depthNote = 'from a model grid, survey unknown';
      apply(x, r, dt, `NOAA topobathy${tile ? ' (' + tile + ')' : ''}`);
      if (!c.sources.some((s) => s.layer.startsWith('NOAA NCEI CUDEM'))) c.sources.push({ layer: 'NOAA NCEI CUDEM topobathy', date: tile && /_(\d{4})v/.test(tile) ? tile.match(/_(\d{4})v/)[1] : 'current' });
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  // Remove pins the topobathy veto couldn't place; a spot with no pins left is dropped.
  for (let k = out.length - 1; k >= 0; k--) {
    const c = out[k];
    if (c.stations && c.stations.length) {
      c.stations = c.stations.filter((t) => !t.dryDrop);
      if (c.stations.length) { c.lat = c.stations[0].lat; c.lng = c.stations[0].lng; continue; }
    } else if (!c.dryDrop) continue;
    problems.push(`Dropped ${c.name}: topobathy has it 2+ ft above MLLW (land) and no water within 528 ft`);
    out.splice(k, 1);
  }
  stats.veto = vstat;
  console.log(`topobathy veto: ${vstat.dry} dry pins, ${vstat.moved} moved to water, ${vstat.dropped} dropped, ${vstat.keptByHand} kept by hand (config.spotPins keepIfDry)`);
  // The spot itself mirrors its first station (patches) after the depth pass.
  for (const c of out) if (c.stations && c.stations[0]) {
    const m = c.stations[0];
    Object.assign(c, { depthShallowFt: m.depthShallowFt, depthDeepFt: m.depthDeepFt, depthKnown: m.depthKnown, depthQuality: m.depthQuality, depthMeasured: m.depthMeasured, depthSurvey: m.depthSurvey, depthNote: m.depthNote, depthMeasuredShare: m.depthMeasuredShare, basis: m.basis });
  }
  sources.noaa_bluetopo = { label: BLUETOPO_SOURCE.label, url: BLUETOPO_SOURCE.url, features: stats.bluetopo, year: stats.tileScheme || 'not read' };
  sources.ncei_cudem = { label: DEM_SOURCE.label, url: DEM_SOURCE.url, features: stats.dem, year: 'see tile name' };
  return stats;
}

// Water check (DJ, Dec 7): every pin (each station of a patch) must sit in bay water at least BANK_FT off the bank.
// A pin that fails slides to the nearest point that passes within MAX_MOVE_FT; a station with none is dropped, and so
// is a spot left with no pin. Runs before the depth pass, so depth is read where the pin ends up.
async function waterCheck(out, problems, sources) {
  if (!WATER) { problems.push('Water check: no full-detail shoreline this run; pins not checked'); return out; }
  const idx = WATER;
  const kindOf = (c) => (c.id.match(/^cand-([a-z]+)-/) || [])[1] || c.type;
  const stats = { pins: 0, moved: 0, droppedPins: 0, droppedSpots: 0 };
  const kept = [];
  for (const c of out) {
    const pins = c.stations && c.stations.length ? c.stations : [c];
    const ok = [];
    for (const t of pins) {
      stats.pins++;
      const f = fixPin(idx, t.lat, t.lng, BANK_FT, MAX_MOVE_FT);
      if (!f) { stats.droppedPins++; continue; }
      if (f.movedFt) {
        stats.moved++; t.lat = f.lat; t.lng = f.lng; t.movedFt = f.movedFt;
        t.basis = (t.basis || '') + `; pin moved ${f.movedFt} ft to sit in water ${BANK_FT}+ ft off the bank`;
      }
      ok.push(t);
    }
    if (!ok.length) { stats.droppedSpots++; problems.push(`Dropped ${kindOf(c)} ${c.name}: no water ${BANK_FT} ft off the bank within ${MAX_MOVE_FT} ft`); continue; }
    if (c.stations && c.stations.length) {
      c.stations = ok; const m = ok[0];
      Object.assign(c, { lat: m.lat, lng: m.lng, depthShallowFt: m.depthShallowFt, depthDeepFt: m.depthDeepFt, depthKnown: m.depthKnown, depthQuality: m.depthQuality, chartFt: m.chartFt, orientationDeg: m.orientationDeg, fetchMi: m.fetchMi, basis: m.basis });
    }
    kept.push(c);
  }
  sources.water_check = { label: `Water check: pins in OSM bay water, ${BANK_FT}+ ft off the bank (full-detail coastline + tidal lakes)`, url: 'https://www.openstreetmap.org', features: idx.n, year: 'weekly' };
  console.log(`water check: ${stats.pins} pins, ${stats.moved} moved, ${stats.droppedPins} dropped; ${stats.droppedSpots} spots dropped`);
  return kept;
}

async function main() {
  const force = argv.includes('--force');
  if (!force && (await ageMs(cachePath)) < 7 * 86400000) {
    console.log('candidates: cached copy is fresh');
    if ((await ageMs(lastGoodPath)) === Infinity) { await mkdir(dirname(lastGoodPath), { recursive: true }); await copyFile(cachePath, lastGoodPath); } // seed the drop guard
    await copyOut(); return;
  }
  let cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  if (REGION) cfg = regionConfig(cfg, REGION);
  let shore = null;
  try { shore = JSON.parse(await readFile(shorePath, 'utf8')).lines; } catch { console.warn('candidates: no shoreline file; exposure not measured'); }
  const enc = await encDepthLayers();
  const problems = [], cands = [], sources = {};

  for (const L of LAYERS) {
    let polys;
    try { polys = await polygons(L.svc, cfg.region.bounds, { multipart: !!L.multipart }); }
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
    if (kept.length >= PER_ZONE * allAreas(cfg).length) break;
    const [clat, clng] = ringCentroid(c.ring); // cheap pre-check before the edge search
    if ((perZone[zoneOf(cfg, clat, clng)] || 0) >= PER_ZONE || !thinBySpacing(kept, { lat: clat, lng: clng }, SPACING_MI * 0.5)) continue;
    if (c.kind === 'grass' && kept.some((k) => k.kind === 'grass' && k.layer !== c.layer && pointInRing([clat, clng], k.ring))) continue; // same bed, other layer
    const pt = edgePoint(c.ring, shore);
    c.lat = pt.lat; c.lng = pt.lng; c.area = zoneOf(cfg, pt.lat, pt.lng);
    if ((perZone[c.area] || 0) >= PER_ZONE || !thinBySpacing(kept, c, SPACING_MI)) continue;
    perZone[c.area] = (perZone[c.area] || 0) + 1; kept.push(c);
  }

  console.log('reef/grass kept per layer: ' + LAYERS.map((L) => `${L.key} ${kept.filter((c) => c.layer === L).length}`).join(', ') + '; restoration kept at ' + kept.filter((c) => c.layer.key === 'oyster_restoration_2021').map((c) => `${c.lat.toFixed(4)},${c.lng.toFixed(4)} ${Math.round(c.acres)} ac`).join(' | '));
  let ramps = [];
  try { ramps = await rampsNear(cfg); } catch (e) { problems.push(`Ramps for names: ${e.message}`); }
  const zoneName = Object.fromEntries(allAreas(cfg).map((a) => [a.id, a.name]));

  let out = [];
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
    // Wound clockwise so the map knows which way each stretch faces (inside on the right).
    const ringR = clockwiseRing(c.ring), tagged = (sh) => (sh ? { ...sh, in: 'R' } : sh);
    const station = (lat, lng, d) => {
      const f16 = shore ? P.fetchByDir(lat, lng, shore, 15) : null;
      const mx = f16 ? f16.indexOf(Math.max(...f16)) : 0;
      return {
        lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5,
        side: bearingName([plat, plng], [lat, lng]),
        depthShallowFt: d ? d.shallowFt : 2, depthDeepFt: d ? d.deepFt : 4,
        depthKnown: !!d && d.quality === 'chart', depthQuality: d ? d.quality : 'none',
        chartFt: d ? [round1(d.atM[0] * M_TO_FT), round1(d.atM[1] * M_TO_FT)] : null,
        orientationDeg: mx * 22.5, fetchMi: f16 ? f16[mx] : 3,
        // The outline piece at this pin position (DJ, Dec 8): the pin moves between stations with the conditions, and
        // the glow must sit by the pin, not by the patch's main point.
        shape: tagged(shapeNear(ringR, lat, lng, STATION_SHAPE_MI, 40)),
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
      depthShallowFt: main.depthShallowFt, depthDeepFt: main.depthDeepFt, depthKnown: main.depthKnown, depthQuality: main.depthQuality, chartFt: main.chartFt,
      orientationDeg: main.orientationDeg, fetchMi: main.fetchMi, drain: 0,
      vintage: c.layer.year,
      origin: 'candidate', status: 'unverified', confidence: 'low',
      basis: main.basis, stations,
      // The reef or grass outline near the pin, so the map's heat zone traces the structure (DJ, Dec 7).
      shape: tagged(shapeNear(ringR, main.lat, main.lng, SHAPE_MI)),
      sources: [{ layer: c.layer.label, date: String(c.layer.year) }].concat(depth ? [{ layer: `NOAA ENC ${depth.chart} Depth_Area`, date: 'current' }] : []).concat(shore ? [{ layer: 'OpenStreetMap coastline', date: 'weekly' }] : [])
    });
  }

  // Flounder structure, kept apart from habitat patches (0.5 mi) so a drain beside a reef still shows as its own spot.
  try { WATER = buildWaterIndex(JSON.parse(await readFile(finePath, 'utf8'))); } catch { WATER = null; }
  const struct = await structureCandidates(cfg, shore, enc, problems, sources);
  const flowLog = [];
  for (const c of struct) {
    // Passes always stay (option 4: Matagorda Ship Channel was being dropped next to a channel-edge pin).
    if (c.kind !== 'pass' && !thinBySpacing(out, c, SPACING_MI * 0.5)) continue;
    // DJ, Dec 8 (5b): drains and cuts count only with open bay water within about 1 mi by water; ones far up a bayou
    // or deep in back marsh were outranking the bay on windy days.
    if ((c.kind === 'drain' || c.kind === 'narrows') && shore && openBayWithin(c.lat, c.lng, shore, { ...OPEN_BAY, isBay: WATER ? (la, ln) => inLake(WATER, la, ln) : null, isWater: mappedWater(WATER) }) == null) {
      problems.push(`Dropped ${c.label}, ${placeName(c.lat, c.lng, ramps, zoneName[c.area])}: no bay water within ${OPEN_BAY.mi} mi`);
      continue;
    }
    const mx = c.f16 ? c.f16.indexOf(Math.max(...c.f16)) : 0;
    const lat = Math.round(c.lat * 1e5) / 1e5, lng = Math.round(c.lng * 1e5) / 1e5;
    // DJ, Dec 8: passes and narrows save which way the falling tide runs out (toward the Gulf by water), so the map
    // can light a tide side there. Not orientationDeg, which is only the most open water. null = no side claimed.
    let flow = null;
    if ((c.kind === 'pass' || c.kind === 'narrows') && WATER) {
      try { flow = flowOut(WATER, lat, lng); } catch (e) { problems.push(`Flow direction: ${e.message}`); }
      if (flow) flowLog.push(`${c.label}, ${placeName(lat, lng, ramps, zoneName[c.area])} @${lat},${lng}: ${flow.deg == null ? 'no side' : 'out ' + P.dirName(flow.deg) + ' (' + flow.deg + ')'}; ${flow.why}`);
    }
    out.push({
      id: spotId(c.kind, c.idAt || [lat, lng]),
      name: `${c.label}, ${placeName(lat, lng, ramps, zoneName[c.area])}`, lat, lng, type: c.type, bottom: c.bottom,
      depthShallowFt: c.depthShallowFt, depthDeepFt: c.depthDeepFt, depthKnown: c.depthKnown, depthQuality: c.depthQuality, chartFt: c.chartFt,
      orientationDeg: mx * 22.5, fetchMi: c.f16 ? c.f16[mx] : 3, drain: c.kind === 'narrows' ? c.current : c.kind === 'drain' || c.kind === 'pass' ? 1 : 0.5,
      vintage: c.vintage, origin: 'candidate', status: 'unverified', confidence: 'low', basis: c.basis, sources: c.sources,
      ...(flow && flow.deg != null ? { flowOutDeg: flow.deg } : {}),
      ...(c.shape ? { shape: c.shape } : {})
    });
  }
  if (flowLog.length) console.log(`flow direction (${flowLog.length} passes and narrows):\n  ` + flowLog.join('\n  '));

  const nAll = out.length;
  if (cfg.region.id) out = out.filter((c) => spotRegion(cfg, c.lat, c.lng) === cfg.region.id);
  if (out.length < nAll) console.log(`region filter: ${nAll - out.length} spots belong to another region's zones`);
  const zc = {}; out.forEach((c) => { const z = zoneOf(cfg, c.lat, c.lng); zc[z] = (zc[z] || 0) + 1; });
  console.log('candidates per zone: ' + Object.entries(zc).map(([k, v]) => k + ' ' + v).join(', '));
  console.log('upper_gb structure: ' + out.filter((c) => zoneOf(cfg, c.lat, c.lng) === 'upper_gb' && /-(channel|drain|structure|pass|narrows)-/.test(c.id)).map((c) => c.name + ' @' + c.lat.toFixed(3) + ',' + c.lng.toFixed(3)).join(' | '));
  out = await waterCheck(out, problems, sources);
  // CI only: the outlines, so a cloud session (which can't reach TPWD) can mock up the heat zones from the log.
  if (process.env.CI) console.log('SHAPES_JSON ' + JSON.stringify(Object.fromEntries(out.filter((c) => c.shape).map((c) => [c.id, c.stations && c.stations.length > 1 ? { ...c.shape, st: c.stations.map((t) => t.shape || null) } : c.shape]))));
  const demStats = await applyDem(out, cfg, problems, sources);
  // Fix 1 needs the bay-sized water list saved with the shoreline. Without it (an older cached shoreline, or the water
  // fetch failed), the mapped-water half of the open-bay test is off: say so loudly, so a run never silently ships the
  // old rule (Fable, Dec 8).
  if (WATER && !WATER.bays) problems.push('Open-bay test ran without the bay-sized water list (shoreline cached before Dec 8 or water fetch failed): mapped-water rule off this run');
  else if (WATER) console.log(`open-bay test: ${WATER.bays.length} bay-sized water areas in the mapped-water rule`);
  out = finalBayCheck(out, shore, problems);
  if (demStats) console.log(`depth: ${demStats.points} points; BlueTopo ${demStats.bluetopo} (${demStats.measured} measured, ${demStats.interpolated} interpolated), CUDEM ${demStats.dem}; inside the charted band (+-1 ft) at ${demStats.agree} of ${demStats.compared} compared`);

  const doc = {
    _readme: 'Generated by collector/candidates.mjs. Suggested spots from mapped habitat (TPWD oyster and seagrass layers), NOAA ENC dredged channels, seabed soundings and chart depth, and OSM shoreline, waterway mouths and passes. Unverified: rate them on the page; a thumbs-down hides one, results tune the ranking by spot type. Placeholder depths (no chart coverage) are flagged depthKnown false.',
    generated: new Date().toISOString(), demCheck: demStats, rules: { spacingMi: SPACING_MI, minAcres: MIN_ACRES, perZone: PER_ZONE, structPerCell: STRUCT_PER_CELL, openBay: OPEN_BAY, cellMi: CELL_MI, maxStations: MAX_STATIONS, stationMinTurnDeg: STATION_MIN_TURN, stationMinMi: STATION_MIN_MI, note: 'Judgment-call thresholds, not sourced; tune with feedback.' },
    sources, problems, candidates: out
  };
  // A source that failed outright (not a dropped point) makes this a partial run: published and cached, but only for
  // PARTIAL_RETRY_H hours (see below), so a week never ships without drains or channels.
  for (const f of fallbacks) problems.push(`Stale OSM ${f.tag}: server failed (${f.error}); used the last good copy from ${f.saved.slice(0, 16).replace('T', ' ')} UTC`);
  const failed = problems.filter((p) => !/^Dropped /.test(p));
  doc.partial = failed.length > 0;
  doc.finderVersion = FINDER_VERSION;
  // Drop guard: a run that lost a big share of a spot type keeps the last good list instead (published, not cached).
  let prev = null;
  try { prev = JSON.parse(await readFile(lastGoodPath, 'utf8')); } catch { /* none yet */ }
  // No saved list yet (first run, or the Actions cache was evicted): use the committed snapshot, which only ever holds
  // a complete run, cut to this region's box.
  if (!prev) {
    try {
      const snap = JSON.parse(await readFile(resolve(ROOT, 'snapshots/candidates.json'), 'utf8')), [[s, w], [n, e]] = cfg.region.bounds;
      if (!snap.partial) prev = { ...snap, finderVersion: snap.finderVersion || FINDER_VERSION, candidates: (snap.candidates || []).filter((c) => c.lat >= s && c.lat <= n && c.lng >= w && c.lng <= e), problems: (snap.problems || []).filter((p) => /^Dropped /.test(p)) };
    } catch { /* no snapshot */ }
  }
  const guard = argv.includes('--no-guard') ? { tripped: false, reason: 'off (--no-guard)' } : dropGuard(prev, doc, { finderVersion: FINDER_VERSION });
  console.log(`drop guard: ${guard.reason}`);
  if (guard.tripped) {
    const kept = { ...prev, partial: true, guard: { at: new Date().toISOString(), reason: guard.reason, rejectedProblems: failed },
      problems: (prev.problems || []).concat([`Guard: this run ${guard.reason}; kept the last good list from ${prev.generated}`]) };
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, JSON.stringify(kept));
    console.warn(`candidates: GUARD kept the last good list (${prev.candidates.length} spots from ${prev.generated}); this run ${guard.reason}`);
    return;
  }
  if (!doc.partial) { await mkdir(dirname(lastGoodPath), { recursive: true }); await writeFile(lastGoodPath, JSON.stringify(doc)); }
  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(doc));
  if (doc.partial) {
    // A partial list that passed the drop guard is cached too (Dec 8: a version-bump rebuild that came out partial was
    // published once, then the next run went back to the old cached list). Its file time is set back so the rebuild
    // is tried again in PARTIAL_RETRY_H hours instead of a week, without a full rebuild on every hourly run.
    const t = new Date(Date.now() - (7 * 86400000 - PARTIAL_RETRY_H * 3600000));
    await utimes(cachePath, t, t);
    console.log(`candidates: PARTIAL run (${failed.join(' | ')}); published and cached, rebuild retried in ${PARTIAL_RETRY_H} h`);
  }
  console.log(`candidates: ${out.length} (${out.filter((c) => c.type === 'shell_edge').length} reef, ${out.filter((c) => c.type === 'flat_edge').length} grass, ${out.filter((c) => /-channel-/.test(c.id)).length} channel, ${out.filter((c) => /-drain-/.test(c.id)).length} drain, ${out.filter((c) => /-pass-/.test(c.id)).length} pass, ${out.filter((c) => /-structure-/.test(c.id)).length} structure, ${out.filter((c) => /-narrows-/.test(c.id)).length} narrows), ${out.filter((c) => c.depthKnown).length} with chart depth, ${out.reduce((n, c) => n + (c.stations ? c.stations.length : 1), 0)} stations; problems: ${problems.join(' | ') || 'none'}`);
  await copyOut();
}
async function copyOut() {
  if ((await ageMs(cachePath)) === Infinity) return;
  await mkdir(dirname(outPath), { recursive: true });
  await copyFile(cachePath, outPath);
  console.log(`wrote ${outPath}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = 1; });
