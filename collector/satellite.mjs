// Latest low-cloud Sentinel-2 pass over the region, for the "Latest satellite" map layer. DISPLAY ONLY (DJ, Dec 5):
// nothing here feeds the spot finder or the score.
// Source: Esri Sentinel-2 Views image service (public, 10 m, Copernicus Sentinel-2 L2A). Writes site/data/satellite.json:
// the newest acquisition day whose scenes over the bays are mostly clear, so the page can lock the layer to that day
// and show its date.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const S2_SERVICE = 'https://sentinel.arcgis.com/arcgis/rest/services/Sentinel2/ImageServer';
export const MAX_CLOUD = 0.2;   // scene cloud fraction (judgment call)
export const MIN_SHARE = 0.6;   // share of the region's zone centers that day's clear scenes must cover (judgment call)
const LOOKBACK_DAYS = 45;

// features: [{ attributes: { acquisitiondate (ms), cloudcover (0-1), name } , geometry? }]
// covers(feature, point) says whether a scene footprint covers a zone center.
// Returns the newest UTC day where clear scenes cover at least MIN_SHARE of the centers, or null.
export function pickPass(features, centers, covers) {
  const byDay = new Map();
  for (const f of features) {
    const a = f.attributes || {}; if (a.acquisitiondate == null || a.cloudcover == null || a.cloudcover > MAX_CLOUD) continue;
    const day = new Date(a.acquisitiondate).toISOString().slice(0, 10);
    (byDay.get(day) || byDay.set(day, []).get(day)).push(f);
  }
  const days = [...byDay.keys()].sort().reverse();
  for (const day of days) {
    const fs = byDay.get(day);
    const hit = centers.filter((c) => fs.some((f) => covers(f, c))).length;
    if (centers.length && hit / centers.length >= MIN_SHARE) {
      const clouds = fs.map((f) => f.attributes.cloudcover);
      return { date: day, scenes: fs.length, zonesCovered: hit, zones: centers.length, maxCloudPct: Math.round(Math.max(...clouds) * 100), ids: fs.map((f) => f.attributes.objectid).filter((x) => x != null) };
    }
  }
  return null;
}
// Point inside any ring of an Esri polygon (rings in lng/lat). Each ring is tested on its own: scene footprints can
// come as several overlapping rings, and an even-odd test across rings would cancel out where they overlap.
export function inRings(geom, [lat, lng]) {
  return ((geom && geom.rings) || []).some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  });
}

async function main() {
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const [[s, w], [n, e]] = cfg.region.bounds, centers = cfg.areas.map((a) => a.center);
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const q = new URLSearchParams({
    where: `cloudcover <= ${MAX_CLOUD} AND acquisitiondate >= DATE '${since}'`, geometry: [w, s, e, n].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'objectid,acquisitiondate,cloudcover,name', orderByFields: 'acquisitiondate DESC', returnGeometry: 'true', geometryPrecision: '4', resultRecordCount: '400', f: 'json'
  });
  try {
    const q2 = new URLSearchParams({ where: `acquisitiondate >= DATE '${new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)}'`, geometry: [w, s, e, n].join(','), geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'acquisitiondate,cloudcover,name', orderByFields: 'acquisitiondate DESC', returnGeometry: 'false', resultRecordCount: '30', f: 'json' });
    const r2 = await (await fetch(`${S2_SERVICE}/query?${q2}`)).json();
    console.log(`  last 10 days, any cloud: ${(r2.features || []).map((f) => new Date(f.attributes.acquisitiondate).toISOString().slice(0, 10) + ' ' + Math.round(f.attributes.cloudcover * 100) + '% ' + f.attributes.name).join('; ') || JSON.stringify(r2.error || 'none')}`);
  } catch { /* diagnostics only */ }
  const out = { generated: new Date().toISOString(), source: S2_SERVICE, note: 'Display only. Not used by the spot finder or the score.', pass: null, problem: null };
  try {
    const r = await fetch(`${S2_SERVICE}/query?${q}`); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); if (j.error) throw new Error(j.error.message || 'query error');
    out.pass = pickPass(j.features || [], centers, (f, c) => inRings(f.geometry, c));
    // Log the newest days so a skipped recent pass can be explained (coverage or cloud).
    const days = {};
    for (const f of j.features || []) { const d = new Date(f.attributes.acquisitiondate).toISOString().slice(0, 10); const x = days[d] || (days[d] = { n: 0, cov: new Set(), cloud: [] }); x.n++; x.rings = (x.rings || 0) + ((f.geometry && f.geometry.rings) || []).length; x.cloud.push(f.attributes.cloudcover); centers.forEach((c, i) => { if (inRings(f.geometry, c)) x.cov.add(i); }); }
    Object.keys(days).sort().reverse().slice(0, 6).forEach((d) => console.log(`  ${d}: ${days[d].n} scenes, covers ${days[d].cov.size}/${centers.length} zones, ${days[d].rings} rings, cloud ${days[d].cloud.map((c) => Math.round(c * 100)).join('/')}%`));
    const miss = centers.map((c, i) => i).filter((i) => !(days[out.pass ? out.pass.date : ''] || { cov: new Set() }).cov.has(i)).map((i) => cfg.areas[i].id);
    if (out.pass) console.log(`  zones outside the ${out.pass.date} pass: ${miss.join(', ') || 'none'}`);
    console.log(`  query returned ${(j.features || []).length} scenes${j.exceededTransferLimit ? ' (limit hit)' : ''}`);
    if (!out.pass) out.problem = `No pass in the last ${LOOKBACK_DAYS} days with scenes under ${MAX_CLOUD * 100}% cloud over most of the bays`;
  } catch (err) { out.problem = `Sentinel-2 query: ${err.message}`; }
  await writeFile(resolve(ROOT, 'site/data/satellite.json'), JSON.stringify(out, null, 1));
  console.log(out.pass ? `satellite: ${out.pass.date}, ${out.pass.scenes} scenes, ${out.pass.zonesCovered}/${out.pass.zones} zones, max cloud ${out.pass.maxCloudPct}%` : `satellite: none (${out.problem})`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
