#!/usr/bin/env node
// Shoreline for wind-fetch math: OpenStreetMap natural=coastline inside the region bounds (Overpass API), plus tidal
// back lakes mapped as water areas that connect to it (Dec 6: Clear Lake was missing),
// simplified and written to site/data/shoreline.json. OSM's coastline follows the bay shores, islands and marsh edges.
// Cached: refetched only when the cached copy is missing or older than 7 days. Fails soft (keeps the old copy).
//
// Usage: node collector/shoreline.mjs [--region <id>] [--cache .cache/shoreline.json] [--out site/data/shoreline.json]
// With --region, only that region's box is fetched and the defaults move to .cache/<id>/ and out/regions/<id>/
// (merge-regions.mjs joins the regions into site/data/shoreline.json).
import { readFile, writeFile, mkdir, stat, copyFile, utimes } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpassToLines, tidalWaterLines, regionConfig } from './lib.mjs';
import { overpass, fallbacks } from './overpass.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.slice(2); return a.includes(k) ? a[a.indexOf(k) + 1] : d; };
const REGION = arg('--region', null);
const cachePath = resolve(ROOT, arg('--cache', REGION ? `.cache/${REGION}/shoreline.json` : '.cache/shoreline.json'));
const outPath = resolve(ROOT, arg('--out', REGION ? `out/regions/${REGION}/shoreline.json` : 'site/data/shoreline.json'));
// Full-detail copy for the spot finder's water check (35 ft off the bank is finer than the page copy's ~100 ft
// simplification). Kept in the build cache only, never shipped to the page.
const finePath = resolve(ROOT, arg('--fine', REGION ? `.cache/${REGION}/shoreline-fine.json` : '.cache/shoreline-fine.json'));
const r6 = (v) => Math.round(v * 1e6) / 1e6;
// Last good copy of each OSM answer, kept across runs (see overpass.mjs). Per region when --region is given.
if (REGION && !process.env.OSM_CACHE_DIR) process.env.OSM_CACHE_DIR = resolve(ROOT, `.cache/${REGION}/osm`);
const MAX_AGE_MS = 7 * 86400000;
async function ageMs(p) { try { return Date.now() - (await stat(p)).mtimeMs; } catch { return Infinity; } }

async function main() {
  let config = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  if (REGION) config = regionConfig(config, REGION);
  const [[s, w], [n, e]] = config.region.bounds;
  if (await ageMs(cachePath) > MAX_AGE_MS) {
    try {
      const q = `[out:json][timeout:180];way["natural"="coastline"](${s},${w},${n},${e});out geom;`;
      const coastJson = await overpass(q, 'shoreline');
      const lines = overpassToLines(coastJson);
      const fineCoast = (coastJson.elements || []).filter((el) => el.type === 'way' && el.geometry && el.geometry.length > 1).map((el) => el.geometry.map((g) => [r6(g.lat), r6(g.lon)]));
      if (!lines.length) throw new Error('no coastline ways returned');
      // Tidal back lakes mapped as water areas (Clear Lake, Moses Lake, ...), connected to the coastline. Fails soft.
      let tidal = { lines: [], names: [], rings: [] }, tidalFailed = false;
      try {
        const wq = `[out:json][timeout:180];(way["natural"="water"](${s},${w},${n},${e});relation["natural"="water"](${s},${w},${n},${e}););out geom;`;
        const wels = (await overpass(wq, 'tidal water')).elements;
        tidal = tidalWaterLines(wels, lines);
        if (REGION === 'sabine') { // TEMP DIAG (PR 63)
          const { shoreIndex, distToShoreMi } = await import('./lib.mjs');
          const ci = shoreIndex(lines);
          console.log('DIAG coast: ' + JSON.stringify(lines.map((l) => [l.length, l[0], l[l.length - 1]])));
          const rows = wels.map((el) => { const parts = el.type === 'way' ? [el.geometry || []] : (el.members || []).filter((m) => m.geometry).map((m) => m.geometry); const pts = parts.flat(); let dmin = Infinity; for (let k = 0; k < pts.length; k += Math.max(1, Math.floor(pts.length / 200))) dmin = Math.min(dmin, distToShoreMi(ci, pts[k].lat, pts[k].lon)); return [el.type, el.id, (el.tags || {}).name || '-', (el.tags || {}).water || '-', parts.length, pts.length, dmin === Infinity ? 'far' : dmin.toFixed(2)]; }).filter((r) => r[5] > 40).sort((x, y) => y[5] - x[5]).slice(0, 60);
          console.log('DIAG water: ' + JSON.stringify(rows));
          console.log('DIAG kept: ' + JSON.stringify(tidal.names) + ' rings ' + tidal.rings.length);
        }
        console.log(`shoreline: ${tidal.lines.length} tidal back-lake edges added (${tidal.names.slice(0, 40).join(', ')})`);
      } catch (err) { tidalFailed = true; console.warn(`shoreline: tidal water fetch failed (${err.message}); coastline only`); }
      // Incomplete or stale this run (back lakes missing, or a last good copy was used): keep last week's shoreline if
      // there is one, so the spots never lose their back lakes; the next run tries again.
      const degraded = tidalFailed || fallbacks.length > 0;
      if (degraded && (await ageMs(cachePath)) < Infinity) throw new Error(tidalFailed ? 'back lakes missing' : `used last good OSM copy (${fallbacks.map((f) => f.tag).join(', ')})`);
      lines.push(...tidal.lines);
      await mkdir(dirname(finePath), { recursive: true });
      await writeFile(finePath, JSON.stringify({ note: 'Full-detail OSM coastline (way order kept: water on the right) and tidal back-lake outer rings, for the spot water check.', coast: fineCoast, lakes: (tidal.rings || []).map((r) => r.map(([a, b]) => [r6(a), r6(b)])) }));
      const pts = lines.reduce((t, l) => t + l.length, 0);
      await mkdir(dirname(cachePath), { recursive: true });
      await writeFile(cachePath, JSON.stringify({ source: 'OpenStreetMap natural=coastline plus tidal back lakes (natural=water touching the coastline) via Overpass API', tidalLakes: tidal.names, license: 'ODbL, (c) OpenStreetMap contributors', fetched: new Date().toISOString(), bounds: config.region.bounds, lines }));
      console.log(`shoreline: fetched ${lines.length} lines, ${pts} points`);
      // Nothing older to keep: ship this one, but mark it stale so the next run refetches instead of keeping it a week.
      if (degraded) { await utimes(cachePath, 0, 0); console.warn('shoreline: incomplete or stale copy shipped; the next run refetches'); }
    } catch (err) {
      console.warn(`shoreline: fetch failed (${err.message}); ${(await ageMs(cachePath)) < Infinity ? 'keeping cached copy' : 'no shoreline this run'}`);
    }
  } else console.log('shoreline: cached copy is fresh');
  if ((await ageMs(cachePath)) < Infinity) {
    await mkdir(dirname(outPath), { recursive: true });
    await copyFile(cachePath, outPath);
    console.log(`wrote ${outPath}`);
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
