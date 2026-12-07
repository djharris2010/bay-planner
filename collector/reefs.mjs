// In-bay oyster reef sites for the "Reefs" map layer (DJ, Dec 7: in-bay only, no Gulf reefs, no "restored" label).
// Source: TPWD oyster restoration sites (public ArcGIS feature service, polygons). Writes site/data/reefs.json: one
// simplified outline per site with its location name, cultch type and year. The same layer also feeds the spot finder
// as reef/shell (collector/candidates.mjs LAYERS); this file is only the map display.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TPWD = 'https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services';
// TPWD artificial reef program points (Gulf and nearshore) and fish habitat structures. Names found by listing the
// TPWD org (Dec 7 CI run); the FeatureServer or MapServer type is read from that listing.
// Checked Dec 7 and left out: Texas_Gulf_Reef_Points_Feature_Service (all Gulf, DJ not interested) and
// Texas_Fish_Habitat_Structures_20221206 (freshwater reservoirs).
export const REEF_SERVICES = ['TPWD_Oyster_Restoration_Sites_Mar2021'];

// The layer's field names are not documented, so pick them by pattern (first match wins).
const pick = (attrs, res) => {
  for (const re of res) {
    const k = Object.keys(attrs).find((x) => re.test(x) && attrs[x] != null && String(attrs[x]).trim() !== '');
    if (k) return { k, v: attrs[k] };
  }
  return null;
};
const NAME = [/^location$/i, /^(site_?)?name$/i, /reef_?name/i, /site_?name/i, /name/i, /^site$/i, /label/i];
const KIND = [/cultch_?type/i, /material/i, /^type$/i, /struct.*type/i, /type/i, /category/i, /class/i];
const YEAR = [/^year$/i, /year/i, /deploy/i, /date/i];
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

// Largest ring of a polygon as [[lat, lng], ...] rounded to 5 decimals (about 3 ft), or null for points.
export function outline(g) {
  const rs = (g && g.rings) || []; if (!rs.length) return null;
  const big = rs.reduce((a, r) => (r.length > a.length ? r : a), rs[0]);
  return big.map(([x, y]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5]);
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
    if (year === 0 || year === '0') year = null;
    const ring = outline(f.geometry);
    out.push({ ring, lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, name: nm ? String(nm.v).trim() : null, kind: kd ? String(kd.v).trim() : null, year: year == null ? null : String(year).trim(), depth: dp ? String(dp.v).trim() : null, layer: layerName || null });
  }
  return out;
}

const getJson = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'service error'); return j; };

async function main() {
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const [[s, w], [n, e]] = cfg.region.bounds;
  const out = { generated: new Date().toISOString(), source: TPWD, services: [], note: 'Map display. The spot finder reads the same TPWD layer itself (collector/candidates.mjs).', reefs: [], problem: null };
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
        if (got[0]) console.log(`  sample attributes: ${JSON.stringify(got[0].attributes).slice(0, 500)}`);
        console.log(`  ${name} layer ${L.id}: ${got.length} features in the region box, ${r.length} kept`);
        const kinds = {}; r.forEach((x) => { kinds[x.kind] = (kinds[x.kind] || 0) + 1; });
        console.log(`  kinds: ${JSON.stringify(kinds)}`);
        out.reefs.push(...r.map(({ layer, ...x }) => x));
      }
    } catch (err) { problems.push(`${name}: ${err.message}`); }
  }
  if (!out.reefs.length) problems.push('No reef sites returned inside the region');
  out.problem = problems.join(' | ') || null;
  await writeFile(resolve(ROOT, 'site/data/reefs.json'), JSON.stringify(out, null, 1));
  if (process.env.CI) console.log('REEFS_JSON ' + JSON.stringify(out.reefs)); // for review screenshots from the run log
  console.log(`reefs: ${out.reefs.length} outlines` + (out.problem ? ` (${out.problem})` : '') + '; ' + [...new Set(out.reefs.map((x) => x.name))].join(' | '));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
