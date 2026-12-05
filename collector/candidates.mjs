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
import { clusterPolys, ringArea, ringCentroid, pointInRing, milesBetween, round1 } from './lib.mjs';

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

// Habitat layers (TPWD public ArcGIS org). Year = survey year, used as the candidate's data vintage.
export const LAYERS = [
  { key: 'oyster_galveston', kind: 'reef', label: 'TPWD oyster habitat, Galveston Bay 2008-2016', svc: 'GalvestonBay_TPWDOysterHabitat_2008_2016', year: 2016 },
  { key: 'oyster_east_matagorda', kind: 'reef', label: 'GLO/BioWest oysters, East Matagorda 2007', svc: 'GLO_Oysters_East_Matagorda_2007_BioWest', year: 2007 },
  { key: 'oyster_lavaca_tp', kind: 'reef', label: 'TPWD oyster habitat, Lavaca/Tres Palacios 2020', svc: 'OysterHabitat_LavacaTP_Merge', year: 2020 },
  { key: 'seagrass_tpwd_2021', kind: 'grass', label: 'TPWD seagrass, merged 2021', svc: 'Seagrass_Merged_Layer__TPWD_2021', year: 2021 }
];
// Judgment calls, not sourced: cluster reefs within 0.5 mi into one candidate; skip patches under 1 acre;
// keep at most 12 candidates per zone so the map stays readable (largest habitat first).
const CLUSTER_MI = 0.5, MIN_ACRES = 1, PER_ZONE = 12;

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
      const deepest = Math.max(v(a.DRVAL1), ...(near.features || []).map((f) => v(f.attributes.DRVAL1)));
      return { chart: L.svc, atM: [v(a.DRVAL1), v(a.DRVAL2)], nearDeepM: deepest,
        shallowFt: round1(v(a.DRVAL1) * M_TO_FT), deepFt: round1(Math.max(v(a.DRVAL2), deepest) * M_TO_FT) };
    } catch (e) { /* try next chart scale */ }
  }
  return null;
}

// Grass edge facing open water: the boundary vertex with the most open water around it (sum of 16-ray fetch).
function grassEdgePoint(ring, shore) {
  const step = Math.max(1, Math.floor(ring.length / 24));
  let best = null;
  for (let i = 0; i < ring.length; i += step) {
    const [lat, lng] = ring[i];
    const f = shore ? P.fetchByDir(lat, lng, shore, 8) : null;
    const open = f ? f.reduce((s, x) => s + x, 0) : 0;
    if (!best || open > best.open) best = { lat, lng, open };
  }
  return best;
}

function zoneOf(cfg, lat, lng) {
  let best = null, bd = Infinity;
  for (const a of cfg.areas) { const d = milesBetween([lat, lng], a.center); if (d < bd) { bd = d; best = a.id; } }
  return best;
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
    const groups = clusterPolys(polys, L.kind === 'reef' ? CLUSTER_MI : 0.25);
    for (const g of groups) {
      const acres = g.reduce((s, r) => s + ringArea(r), 0) / 4046.86;
      if (acres < MIN_ACRES) continue;
      const big = g.sort((a, b) => ringArea(b) - ringArea(a))[0];
      let pt;
      if (L.kind === 'reef') { const [lat, lng] = ringCentroid(big); pt = pointInRing([lat, lng], big) ? { lat, lng } : { lat: big[0][0], lng: big[0][1] }; }
      else pt = grassEdgePoint(big, shore);
      cands.push({ kind: L.kind, layer: L, acres, lat: pt.lat, lng: pt.lng, area: zoneOf(cfg, pt.lat, pt.lng) });
    }
  }

  // Largest habitat first, capped per zone.
  const kept = [], perZone = {};
  cands.sort((a, b) => b.acres - a.acres).forEach((c) => { perZone[c.area] = (perZone[c.area] || 0) + 1; if (perZone[c.area] <= PER_ZONE) kept.push(c); });

  const out = [];
  for (const c of kept) {
    const depth = enc.length ? await depthAt(enc, c.lat, c.lng) : null;
    const fetch16 = shore ? P.fetchByDir(c.lat, c.lng, shore, 15) : null;
    const maxDir = fetch16 ? fetch16.indexOf(Math.max(...fetch16)) : 0;
    const reef = c.kind === 'reef';
    const id = `cand-${c.kind}-${c.lat.toFixed(4)}-${c.lng.toFixed(4)}`.replace(/\./g, '_');
    out.push({
      id, name: `${reef ? 'Reef' : 'Grass edge'} ${c.area.replace(/_/g, ' ')} ${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}`,
      lat: Math.round(c.lat * 1e5) / 1e5, lng: Math.round(c.lng * 1e5) / 1e5,
      type: reef ? 'shell_edge' : 'flat_edge', bottom: reef ? 'shell' : 'grass',
      depthShallowFt: depth ? depth.shallowFt : 2, depthDeepFt: depth ? depth.deepFt : 4,
      depthKnown: !!depth,
      orientationDeg: maxDir * 22.5, fetchMi: fetch16 ? fetch16[maxDir] : 3, drain: 0,
      vintage: c.layer.year,
      origin: 'candidate', status: 'unverified', confidence: 'low',
      basis: `${reef ? 'Mapped oyster reef' : 'Mapped seagrass edge'}, ${round1(c.acres)} acres` +
        (depth ? `; chart depth ${depth.atM[0]}-${depth.atM[1]} m here, bands to ${depth.nearDeepM} m within 0.25 mi` : '; no chart depth (placeholder 2-4 ft)'),
      sources: [{ layer: c.layer.label, date: String(c.layer.year) }].concat(depth ? [{ layer: `NOAA ENC ${depth.chart} Depth_Area`, date: 'current' }] : []).concat(fetch16 ? [{ layer: 'OpenStreetMap coastline', date: 'weekly' }] : [])
    });
  }

  const doc = {
    _readme: 'Generated by collector/candidates.mjs. Suggested spots from mapped habitat (TPWD oyster and seagrass layers), NOAA ENC chart depth and the OSM shoreline. Unverified: rate them on the page; a thumbs-down hides one, results tune the ranking by spot type. Placeholder depths (no chart coverage) are flagged depthKnown false.',
    generated: new Date().toISOString(), rules: { clusterMi: CLUSTER_MI, minAcres: MIN_ACRES, perZone: PER_ZONE, note: 'Judgment-call thresholds, not sourced; tune with feedback.' },
    sources, problems, candidates: out
  };
  await mkdir(dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(doc));
  console.log(`candidates: ${out.length} (${out.filter((c) => c.type === 'shell_edge').length} reef, ${out.filter((c) => c.type === 'flat_edge').length} grass), ${out.filter((c) => c.depthKnown).length} with chart depth; problems: ${problems.join(' | ') || 'none'}`);
  await copyOut();
}
async function copyOut() {
  if ((await ageMs(cachePath)) === Infinity) return;
  await mkdir(dirname(outPath), { recursive: true });
  await copyFile(cachePath, outPath);
  console.log(`wrote ${outPath}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = 1; });
