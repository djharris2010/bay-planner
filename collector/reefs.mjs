// Artificial reefs and fish habitat structures for the "Artificial reefs" map layer. DISPLAY ONLY (DJ, Dec 7):
// nothing here feeds the spot finder or the score. Using them as scored structure is a separate call for DJ.
// Source: TPWD Texas_Fish_Habitat_Structures (public ArcGIS feature service). Writes site/data/reefs.json:
// one point per site inside the region, with the name, kind and year the layer carries.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TPWD = 'https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services';
// TPWD artificial reef program points (Gulf and nearshore) and fish habitat structures. Names found by listing the
// TPWD org (Dec 7 CI run); the FeatureServer or MapServer type is read from that listing.
// Texas_Fish_Habitat_Structures_20221206 was checked too: it is freshwater reservoir structures (Texana etc.), so left out.
export const REEF_SERVICES = ['TPWD_Oyster_Restoration_Sites_Mar2021'];
// The Gulf reef layer has one point per deployed piece (rigs, culverts, vessels), thousands in the region. Pieces with
// the same name and type within SITE_MI of each other become one site marker (judgment call).
export const SITE_MI = 1;

// The layer's field names are not documented, so pick them by pattern (first match wins).
const pick = (attrs, res) => {
  for (const re of res) {
    const k = Object.keys(attrs).find((x) => re.test(x) && attrs[x] != null && String(attrs[x]).trim() !== '');
    if (k) return { k, v: attrs[k] };
  }
  return null;
};
const NAME = [/^(site_?)?name$/i, /reef_?name/i, /site_?name/i, /name/i, /^site$/i, /label/i];
const KIND = [/material/i, /^type$/i, /struct.*type/i, /type/i, /category/i, /class/i];
const YEAR = [/year/i, /deploy/i, /date/i];
const DEPTH = [/depth_?m/i, /depth/i];

// One representative point for any Esri geometry (point, multipoint, line or polygon): the mean of its vertices.
export function repPoint(g) {
  if (!g) return null;
  if (isFinite(g.x) && isFinite(g.y)) return [g.y, g.x];
  const pts = (g.points || []).concat(...(g.paths || []), ...(g.rings || []));
  if (!pts.length) return null;
  const lng = pts.reduce((a, p) => a + p[0], 0) / pts.length, lat = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  return [lat, lng];
}

// features: Esri JSON features; bounds [[s, w], [n, e]]. Returns [{ lat, lng, name, kind, year, depth, layer }].
export function toReefs(features, bounds, layerName) {
  const [[s, w], [n, e]] = bounds, out = [];
  for (const f of features || []) {
    const p = repPoint(f.geometry); if (!p) continue;
    const [lat, lng] = p; if (lat < s || lat > n || lng < w || lng > e) continue;
    const a = f.attributes || {}, nm = pick(a, NAME), kd = pick(a, KIND), yr = pick(a, YEAR), dp = pick(a, DEPTH);
    let year = yr ? yr.v : null;
    if (typeof year === 'number' && year > 3e9) year = new Date(year).getUTCFullYear(); // epoch ms date field
    out.push({ lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, name: nm ? String(nm.v).trim() : null, kind: kd ? String(kd.v).trim() : null, year: year == null ? null : String(year).trim(), depth: dp ? String(dp.v).trim() : null, layer: layerName || null });
  }
  return out;
}

const mi = (a, b) => { const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return 3958.8 * Math.sqrt(x * x + y * y); };
// Pieces -> sites: same name and kind within SITE_MI of the site's first piece. Sample or placeholder points are dropped.
export function toSites(pieces) {
  const sites = [];
  for (const p of pieces) {
    if (p.name && /sample site|not on list/i.test(p.name)) continue;
    if (p.kind && !/artificial/i.test(p.kind)) continue; // natural banks are not artificial reefs (DJ asked for artificial)
    const s = sites.find((x) => x.name === p.name && x.kind === p.kind && mi(x.first, p) <= SITE_MI);
    if (s) s.pts.push(p); else sites.push({ name: p.name, kind: p.kind, layer: p.layer, first: p, pts: [p] });
  }
  return sites.map((s) => {
    const lat = s.pts.reduce((a, p) => a + p.lat, 0) / s.pts.length, lng = s.pts.reduce((a, p) => a + p.lng, 0) / s.pts.length;
    const d = s.pts.map((p) => parseFloat(p.depth)).filter((x) => isFinite(x) && x > 0).sort((a, b) => a - b);
    const depthFt = d.length ? Math.round(d[Math.floor(d.length / 2)] * 3.28084) : null;
    return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, name: s.name, kind: s.kind, pieces: s.pts.length, depth: depthFt ? depthFt + ' ft' : null, year: null, layer: s.layer };
  });
}

const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'service error'); return j; };

async function main() {
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const [[s, w], [n, e]] = cfg.region.bounds;
  const out = { generated: new Date().toISOString(), source: TPWD, services: [], note: 'Display only. Not used by the spot finder or the score.', reefs: [], problem: null };
  const problems = [];
  let list = [];
  try { list = (await getJson(`${TPWD}?f=json`)).services || []; console.log('  TPWD services matching reef: ' + (list.map((x) => x.name).filter((x) => /reef|habitat_struct/i.test(x)).join(', ') || 'none')); } catch (err) { problems.push('TPWD service list: ' + err.message); }
  for (const name of REEF_SERVICES) {
    try {
      const svc = list.find((x) => x.name === name), url = svc && svc.url ? svc.url : `${TPWD}/${name}/FeatureServer`;
      const meta = await getJson(`${url}?f=json`), layers = meta.layers || [];
      out.services.push(url);
      for (const L of layers) {
        const lm = await getJson(`${url}/${L.id}?f=json`);
        console.log(`  ${name} layer ${L.id} "${L.name}" (${lm.geometryType}): fields ${(lm.fields || []).map((f) => f.name).join(', ')}`);
        let offset = 0, got = [];
        for (;;) {
          const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', geometryPrecision: '5', resultOffset: String(offset), resultRecordCount: '1000', f: 'json' });
          const j = await getJson(`${url}/${L.id}/query?${q}`);
          got = got.concat(j.features || []); offset += (j.features || []).length;
          if (!j.exceededTransferLimit || !(j.features || []).length) break;
        }
        const r = toReefs(got, cfg.region.bounds, L.name);
        if (got[0]) { console.log(`  sample attributes: ${JSON.stringify(got[0].attributes).slice(0, 500)}`); console.log('  geometry sample: ' + JSON.stringify(got[0].geometry).slice(0, 300)); got.forEach((g) => console.log('  ATTR ' + JSON.stringify(g.attributes).slice(0, 300) + ' ' + JSON.stringify(repPoint(g.geometry)))); }
        console.log(`  ${name} layer ${L.id}: ${got.length} features in the region box, ${r.length} kept`);
        const kinds = {}; r.forEach((x) => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
        console.log(`  kinds: ${JSON.stringify(kinds)}`);
        out.reefs.push(...toSites(r));
      }
    } catch (err) { problems.push(`${name}: ${err.message}`); }
  }
  if (!out.reefs.length) problems.push('No artificial reef sites returned inside the region');
  out.problem = problems.join(' | ') || null;
  await writeFile(resolve(ROOT, 'site/data/reefs.json'), JSON.stringify(out, null, 1));
  if (out.reefs.length && out.reefs.length <= 400) console.log('REEFS_JSON ' + JSON.stringify(out.reefs));
  console.log(`reefs: ${out.reefs.length} sites` + (out.problem ? ` (${out.problem})` : '') + '; ' + out.reefs.map((x) => `${x.name || '?'} [${x.kind || '?'}, ${x.pieces}] @${x.lat},${x.lng}`).join(' | '));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
