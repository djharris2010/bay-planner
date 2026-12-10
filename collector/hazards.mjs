// Charted hazards and spoil areas for two map layers (DJ, Dec 9). Display only: nothing here feeds the spot finder or
// the score. Source: NOAA ENC Direct (the current electronic navigational charts), the same service the finder reads
// for dredged channels and seabed notes. Kinds: wrecks, obstructions, piles (points) and charted spoil /
// dumping ground areas (outlines). Writes site/data/hazards.json, read only when a layer is ticked,
// plus a small entry in site/data/hazards-index.json the page reads at load. The file is written only when every
// chart scale answered for every region: a half-fetched chart would look like "no hazard here".
import { writeFile, appendFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ENC = 'https://encdirect.noaa.gov/arcgis/rest/services/encdirect';
// Most detailed chart scale first: a feature already taken from a finer chart is not drawn again from a coarser one.
const SCALES = ['enc_harbour', 'enc_approach', 'enc_coastal'];
const OFFSET_DEG = 0.00008, r5 = (v) => Math.round(v * 1e5) / 1e5;
export const KINDS = ['wreck', 'obstruction', 'pile', 'spoil'];

// Which kind an ENC Direct layer feeds, from its name ("Harbor.Wreck_point"), and its shape; null = not a hazard layer.
export function layerKind(name) {
  const m = /\.([A-Za-z_]+)_(point|line|area)$/.exec(name || ''); if (!m) return null;
  const n = m[1].toLowerCase(), shape = m[2];
  const kind = n === 'wreck' ? 'wreck' : n === 'obstruction' ? 'obstruction' : n === 'pile' ? 'pile' : n === 'dumping_ground' || n === 'spoil_ground' ? 'spoil' : /^pipeline/.test(n) ? 'pipeline' : null;
  if (!kind) return null;
  // Points for the three point kinds, lines for pipelines, outlines for spoil. Other shapes of the same object
  // (an obstruction drawn as an area, a pipeline area) are listed in the log but not drawn.
  // Pipelines are never drawn (Fable's review, Dec 9; not a pick DJ made): overhead ones are not in the water, submarine ones are buried
  // and only charted at approach scale, so coverage would be uneven. They stay in the log.
  const want = kind === 'spoil' ? 'area' : 'point';
  return { kind, shape, drawn: kind !== 'pipeline' && shape === want };
}

// A coarser chart repeats objects a finer chart already has, a little off. near() asks whether a FINER chart already
// gave this kind within COPY_FT (true distance); add() notes this chart's own; commit() ends a chart scale. Objects of
// the same scale are never dropped against each other (two piles 100 ft apart are two piles).
export const COPY_FT = 650;
export function dedupe() {
  const CELL = 0.002, fine = new Map(), cur = [], key = (k, i, j) => k + ':' + i + ':' + j, ci = (v) => Math.round(v / CELL);
  const ft = (a, b, c, d) => Math.hypot((a - c) * 364000, (b - d) * 364000 * Math.cos((a * Math.PI) / 180));
  const near = (k, la, ln) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = fine.get(key(k, ci(la) + i, ci(ln) + j)); if (l && l.some((p) => ft(la, ln, p[0], p[1]) <= COPY_FT)) return true; } return false; };
  return { near, add: (k, la, ln) => cur.push([k, la, ln]), commit: () => { for (const [k, la, ln] of cur) { const kk = key(k, ci(la), ci(ln)); if (!fine.has(kk)) fine.set(kk, []); fine.get(kk).push([la, ln]); } cur.length = 0; } };
}

// Esri features of one layer -> items of the output file: points [kindIdx, lat, lng], paths [kindIdx, [flat line, ...]].
export function toItems(features, kind, shape, dd) {
  const ki = KINDS.indexOf(kind), pts = [], paths = []; let copies = 0;
  for (const f of features || []) {
    const g = f.geometry || {};
    if (shape === 'point') {
      if (g.x == null || g.y == null) continue;
      if (dd.near(kind, g.y, g.x)) { copies++; continue; }
      dd.add(kind, g.y, g.x); pts.push([ki, r5(g.y), r5(g.x)]);
    } else {
      const parts = (shape === 'line' ? g.paths : g.rings) || [], keep = [];
      for (const p of parts) {
        if (p.length < (shape === 'line' ? 2 : 4)) continue;
        // A coarser chart's copy is dropped when its start, middle and end all sit on a finer chart's line.
        const probes = [p[0], p[Math.floor(p.length / 2)], p[p.length - 1]];
        if (probes.every(([x, y]) => dd.near(kind, y, x))) { copies++; continue; }
        const flat = []; p.forEach(([x, y]) => { flat.push(r5(y), r5(x)); }); keep.push({ flat, p });
      }
      for (const k of keep) { k.p.forEach(([x, y]) => dd.add(kind, y, x)); }
      if (keep.length) paths.push([ki, keep.map((k) => k.flat)]);
    }
  }
  return { pts, paths, copies };
}

const getOnce = async (u) => { const r = await fetch(u, { signal: AbortSignal.timeout(45000) }); if (!r.ok) throw new Error(`HTTP ${r.status}`); const j = await r.json(); if (j.error) throw new Error(j.error.message || 'service error'); return j; };
const getJson = async (u) => { for (let t = 0; ; t++) { try { return await getOnce(u); } catch (err) { if (t >= 2) throw err; console.log(`  hazards: retry ${t + 1} after ${err.message}`); await new Promise((ok) => setTimeout(ok, t ? 5000 : 2000)); } } };

// Every feature of one layer inside a box. A layer that pages is read page by page; one that does not (or that hands
// back a page it already gave) has its box split into quarters until each answer is whole.
async function query(svc, id, box, pageable, depth = 0) {
  const [[s, w], [n, e]] = box, out = [], had = new Set();
  const idOf = (f) => { const a = f.attributes || {}; return a.OBJECTID != null ? a.OBJECTID : a.FID; };
  for (let offset = 0; ; offset += 1000) {
    const q = new URLSearchParams({ where: '1=1', geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'true', geometryPrecision: '5', maxAllowableOffset: String(OFFSET_DEG), f: 'json' });
    if (pageable) { q.set('resultOffset', String(offset)); q.set('resultRecordCount', '1000'); }
    const j = await getJson(`${ENC}/${svc}/MapServer/${id}/query?${q}`), fs = j.features || [];
    const fresh = fs.filter((f) => { const k = idOf(f); if (k == null) return true; if (had.has(k)) return false; had.add(k); return true; });
    out.push(...fresh);
    if (!j.exceededTransferLimit || !fs.length) return out;
    if (pageable && fresh.length && offset < 49000) continue;
    // Cut off, and paging is off or went nowhere: ask for the four quarters instead.
    if (depth >= 6) throw new Error('answer cut off and the box could not be split further');
    const ms = (s + n) / 2, mw = (w + e) / 2, all = [];
    for (const b of [[[s, w], [ms, mw]], [[s, mw], [ms, e]], [[ms, w], [n, mw]], [[ms, mw], [n, e]]]) all.push(...await query(svc, id, b, false, depth + 1));
    return all;
  }
}

// Class-like attributes worth reading in the log (S-57 codes such as CATWRK, WATLEV, CATOBS, CATPIL, CATPIP, STATUS).
function codes(features) {
  const t = {};
  for (const f of features) for (const k of ['CATWRK', 'CATOBS', 'CATPIL', 'CATPIP', 'WATLEV', 'STATUS', 'CATDPG', 'PRODCT']) { const v = (f.attributes || {})[k]; if (v == null || v === '') continue; (t[k] = t[k] || {})[v] = ((t[k] || {})[v] || 0) + 1; }
  return Object.keys(t).map((k) => `${k}: ` + Object.entries(t[k]).map(([v, c]) => `${v}=${c}`).join(', ')).join(' | ');
}

async function main() {
  const cfg = JSON.parse(readFileSync(resolve(ROOT, 'site/config.json'), 'utf8'));
  const boxes = (cfg.regions && cfg.regions.length ? cfg.regions.map((r) => r.bounds) : [cfg.region.bounds]);
  const dd = dedupe(), points = [], paths = [], counts = Object.fromEntries(KINDS.map((k) => [k, 0])), copies = Object.fromEntries(KINDS.map((k) => [k, 0])), bad = [], ids = new Set(), harbourWrecks = [];
  for (let si = 0; si < SCALES.length; si++) {
    const svc = SCALES[si];
    let layers = [];
    try { layers = ((await getJson(`${ENC}/${svc}/MapServer?f=json`)).layers || []).map((l) => ({ id: l.id, name: l.name, k: layerKind(l.name) })).filter((l) => l.k); }
    catch (err) { bad.push(`${svc}: ${err.message}`); continue; }
    console.log(`  hazards ${svc}: layers ` + (layers.map((l) => `${l.name}${l.k.drawn ? '' : ' (listed, not drawn)'}`).join(', ') || 'none'));
    for (const L of layers) {
      try {
        let feats = [];
        const meta = await getJson(`${ENC}/${svc}/MapServer/${L.id}?f=json`), pageable = !!(meta.advancedQueryCapabilities && meta.advancedQueryCapabilities.supportsPagination);
        for (const box of boxes) feats.push(...await query(svc, L.id, box, pageable));
        // The region boxes overlap: one feature, one copy.
        feats = feats.filter((f) => { const a = f.attributes || {}, id = a.OBJECTID != null ? a.OBJECTID : a.FID; if (id == null) return true; const k = svc + L.id + ':' + id; if (ids.has(k)) return false; ids.add(k); return true; });
        const c = codes(feats);
        if (!L.k.drawn) { console.log(`  hazards ${L.name}: ${feats.length} features, not drawn${c ? '; ' + c : ''}`); continue; }
        const it = toItems(feats, L.k.kind, L.k.shape, dd);
        if (L.k.kind === 'wreck' && si === 0) it.pts.forEach((p) => harbourWrecks.push(p));
        if (L.k.kind === 'wreck' && si > 0 && harbourWrecks.length) {
          // How far each kept coarser-chart wreck sits from the nearest harbour-chart wreck (to judge possible doubles).
          const ft = (a, b) => Math.hypot((a[1] - b[1]) * 364000, (a[2] - b[2]) * 364000 * Math.cos((a[1] * Math.PI) / 180));
          const d = it.pts.map((p) => Math.min(...harbourWrecks.map((h) => ft(p, h)))), under = (x) => d.filter((v) => v <= x).length;
          console.log(`  hazards ${L.name}: kept wrecks by distance to the nearest harbour-chart wreck: under 1000 ft ${under(1000)}, under 2000 ft ${under(2000)}, under 1 mi ${under(5280)}, of ${d.length}`);
        }
        points.push(...it.pts); paths.push(...it.paths); counts[L.k.kind] += it.pts.length + it.paths.length;
        copies[L.k.kind] += it.copies;
        console.log(`  hazards ${L.name}: ${feats.length} features, ${it.pts.length + it.paths.length} kept, ${it.copies} dropped as copies of a finer chart${pageable ? '' : ' (layer does not page)'}${c ? '; ' + c : ''}`);
      } catch (err) { bad.push(`${L.name}: ${err.message}`); }
    }
    dd.commit(); // what this scale gave now counts as the finer chart for the scales after it
  }
  const done = !bad.length && (points.length + paths.length) > 0;
  if (!done) { console.log(`hazards: NOT refreshed (${bad.join(' | ') || 'nothing returned'}); keeping any earlier copy`); }
  else {
    const body = JSON.stringify({ generated: new Date().toISOString(), source: ENC, kinds: KINDS, points, paths });
    await writeFile(resolve(ROOT, 'site/data/hazards.json'), body);
    await writeFile(resolve(ROOT, 'site/data/hazards-index.json'), JSON.stringify({ file: 'data/hazards.json', generated: new Date().toISOString(), kb: Math.round(Buffer.byteLength(body) / 1024), counts }));
    console.log(`hazards: ${KINDS.map((k) => `${k} ${counts[k]} (+${copies[k]} copies dropped)`).join(', ')}; ${Math.round(Buffer.byteLength(body) / 1024)} KB`);
  }
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `complete=${done}\n`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exitCode = 1; });
