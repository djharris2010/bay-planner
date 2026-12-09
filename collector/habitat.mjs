// Full oyster reef and seagrass outlines for the two habitat map layers (DJ, Dec 9). Display only: nothing here
// feeds the spot finder or the score (the finder reads the same TPWD layers itself, collector/candidates.mjs LAYERS).
// Writes site/data/habitat-reef.json and habitat-grass.json (outlines) plus the small site/data/habitat.json index the
// page reads at load, so the big files are fetched only when a layer is ticked. A kind's file is written only when
// every one of its source layers answered: a half-fetched map would look like "no reef here".
import { readFile, writeFile, stat, appendFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAYERS } from './candidates.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TPWD = 'https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services';
const OFFSET_DEG = 0.00008; // outline simplified to about 30 ft; the layers draw from zoom 11 in
const r5 = (v) => Math.round(v * 1e5) / 1e5;

// Survey years in a layer label ("... 2008-2016" gives [2008, 2016]); falls back to the layer's own year.
export function labelYears(L) { const m = (L.label.match(/\b(19|20)\d\d\b/g) || []).map(Number); return m.length ? [Math.min(...m), Math.max(...m)] : [L.year, L.year]; }

// Esri polygon features -> [[layerIndex, [ring, ...]], ...]; a ring is a flat [lat, lng, lat, lng, ...] list rounded
// to 5 decimals. Rings with fewer than 4 points are dropped. Features already seen (by id) are skipped, since the
// region boxes overlap.
export function toPolys(features, li, seen, idField, skip) {
  const out = [];
  for (const f of features || []) {
    if (skip && skip(f.attributes || {})) continue;
    const a = f.attributes || {}, id = idField && a[idField] != null ? a[idField] : a.OBJECTID != null ? a.OBJECTID : a.FID != null ? a.FID : a.ObjectId;
    if (id != null) { const k = li + ':' + id; if (seen.has(k)) continue; seen.add(k); }
    const rings = ((f.geometry && f.geometry.rings) || []).filter((r) => r.length >= 4).map((r) => { const o = []; r.forEach(([x, y]) => { o.push(r5(y), r5(x)); }); return o; });
    if (rings.length) out.push([li, rings]);
  }
  return out;
}

// Class-like fields of a survey layer: text fields with at most 15 different values. Returns { field: { value: count } }.
export function classTally(features) {
  const t = {};
  for (const f of features || []) for (const [k, v] of Object.entries(f.attributes || {})) { if (typeof v !== 'string' || !v.trim()) continue; (t[k] = t[k] || {})[v.trim()] = ((t[k] || {})[v.trim()] || 0) + 1; }
  for (const k of Object.keys(t)) if (Object.keys(t[k]).length > 15) delete t[k];
  return t;
}
// Oyster surveys also map ground that is not reef (dredge spoil, channel). Those classes are left off the reef layer.
export const NOT_REEF = /spoil|channel|dredg|placement|disposal/i;
// Only class-like fields are tested (the ones classTally keeps), so a reef NAMED after a channel is never dropped.
// Returns a test for one feature's attributes: 'FIELD=value' of the first non-reef class it carries, else null.
export const notReef = (features) => { const fields = Object.keys(classTally(features)); return (attrs) => { for (const k of fields) { const v = attrs[k]; if (typeof v === 'string' && NOT_REEF.test(v)) return `${k}=${v.trim()}`; } return null; }; };

// A merged layer's label carries the merge date, not the survey dates. Where the features name their survey in a
// "Survey" field ("GalvST1987", "NOAA2007SAB"), the years come from there. Returns [first, last] or null.
export function surveyYears(features) {
  const ys = [];
  for (const f of features || []) for (const [k, v] of Object.entries(f.attributes || {})) { if (!/^survey$/i.test(k) || typeof v !== 'string') continue; const m = v.match(/(19|20)\d\d/); if (m) ys.push(+m[0]); }
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null;
}

// The index entry for one kind: what the layer menu and map key need without loading the outlines.
export function indexEntry(kind, layers, polys, bytes) {
  const ys = layers.map((L) => L.years || labelYears(L)), lo = Math.min(...ys.map((y) => y[0])), hi = Math.max(...ys.map((y) => y[1]));
  return { file: `data/habitat-${kind}.json`, years: [lo, hi], polygons: polys.length, kb: Math.round(bytes / 1024), layers: layers.map((L, i) => ({ label: L.label, n: polys.filter((p) => p[0] === i).length })) };
}

const getOnce = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'service error'); return j; };
// One dropped connection must not cost a whole layer for the run: three tries, 2 s then 5 s apart.
const getJson = async (u) => { for (let t = 0; ; t++) { try { return await getOnce(u); } catch (err) { if (t >= 2) throw err; console.log(`  habitat: retry ${t + 1} after ${err.message}`); await new Promise((ok) => setTimeout(ok, t ? 5000 : 2000)); } } };

async function fetchLayer(svc, boxes, li, seen, kind) {
  const url = `${TPWD}/${svc}/FeatureServer/0`, meta = await getJson(`${url}?f=json`);
  const page = !!(meta.advancedQueryCapabilities && meta.advancedQueryCapabilities.supportsPagination), size = Math.min(meta.maxRecordCount || 1000, 1000);
  const all = [];
  for (const [[s, w], [n, e]] of boxes) {
    for (let offset = 0; offset < 100000; offset += size) {
      const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', geometryPrecision: '5', maxAllowableOffset: String(OFFSET_DEG), f: 'json' });
      if (page) { q.set('resultOffset', String(offset)); q.set('resultRecordCount', String(size)); }
      const j = await getJson(`${url}/query?${q}`);
      all.push(...(j.features || []));
      const more = !!j.exceededTransferLimit && (j.features || []).length > 0;
      if (!more) break;
      // More features than one answer holds and no way to ask for the rest: a cut-off map must not pass as whole.
      if (!page || offset + size >= 100000) throw new Error('answer cut off (exceededTransferLimit) and the rest could not be paged');
    }
  }
  const tally = classTally(all), skip = kind === 'reef' ? notReef(all) : null, why = {};
  if (skip) for (const f of all) { const w = skip(f.attributes || {}); if (w) why[w] = (why[w] || 0) + 1; }
  const out = toPolys(all, li, seen, meta.objectIdField, skip);
  console.log(`  habitat ${kind} classes, ${svc}: ` + (Object.keys(tally).map((k) => `${k}: ` + Object.entries(tally[k]).map(([v, c]) => `${v}=${c}`).join(', ')).join(' | ') || 'no class-like field') + (skip ? `; left off as not reef: ${Object.entries(why).map(([w, c]) => `${w} x${c}`).join(', ') || 'none'} (of ${all.length}, counted per region box)` : ''));
  out.years = surveyYears(all);
  return out;
}

async function main() {
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const boxes = (cfg.regions && cfg.regions.length ? cfg.regions.map((r) => r.bounds) : [cfg.region.bounds]);
  const idxPath = resolve(ROOT, 'site/data/habitat.json');
  let index = {}; try { index = JSON.parse(await readFile(idxPath, 'utf8')); } catch { /* first run */ }
  let fresh = 0;
  for (const kind of ['reef', 'grass']) {
    const layers = LAYERS.filter((L) => L.kind === kind), polys = [], seen = new Set(), bad = [];
    for (let i = 0; i < layers.length; i++) {
      try { const p = await fetchLayer(layers[i].svc, boxes, i, seen, kind); polys.push(...p); if (p.years) layers[i] = { ...layers[i], years: p.years }; console.log(`  habitat ${kind}: ${layers[i].label}: ${p.length} polygons`); }
      catch (err) { bad.push(`${layers[i].label}: ${err.message}`); }
    }
    const file = resolve(ROOT, `site/data/habitat-${kind}.json`);
    if (bad.length || !polys.length) {
      // Keep whatever copy is already on disk (the workflow restores last week's from its cache); never write a partial map.
      let kept = false; try { await stat(file); kept = !!index[kind]; } catch { /* none */ }
      if (!kept) delete index[kind];
      console.log(`habitat ${kind}: NOT refreshed (${bad.join(' | ') || 'no polygons returned'}); ${kept ? 'keeping the earlier copy' : 'layer not offered this run'}`);
      continue;
    }
    const body = JSON.stringify({ generated: new Date().toISOString(), kind, source: TPWD, layers: layers.map((L) => ({ label: L.label, year: L.year, years: L.years || labelYears(L) })), polys });
    await writeFile(file, body);
    index[kind] = indexEntry(kind, layers, polys, Buffer.byteLength(body)); fresh++;
    const verts = polys.reduce((a, p) => a + p[1].reduce((b, r) => b + r.length / 2, 0), 0);
    console.log(`habitat ${kind}: ${polys.length} polygons, ${verts} points, ${index[kind].kb} KB, surveys ${index[kind].years.join('-')}`);
  }
  await writeFile(idxPath, JSON.stringify(index));
  // Tells the workflow whether this week's copy is whole and can be cached.
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `complete=${fresh === 2}\n`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exitCode = 1; });
