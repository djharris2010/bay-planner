#!/usr/bin/env node
// Shoreline for wind-fetch math: OpenStreetMap natural=coastline inside the region bounds (Overpass API),
// simplified and written to site/data/shoreline.json. OSM's coastline follows the bay shores, islands and marsh edges.
// Cached: refetched only when the cached copy is missing or older than 7 days. Fails soft (keeps the old copy).
//
// Usage: node collector/shoreline.mjs [--cache .cache/shoreline.json] [--out site/data/shoreline.json]
import { readFile, writeFile, mkdir, stat, copyFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { overpassToLines } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k, d) => { const a = process.argv.slice(2); return a.includes(k) ? a[a.indexOf(k) + 1] : d; };
const cachePath = resolve(ROOT, arg('--cache', '.cache/shoreline.json'));
const outPath = resolve(ROOT, arg('--out', 'site/data/shoreline.json'));
const MAX_AGE_MS = 7 * 86400000;
// Public Overpass servers; the main one sometimes answers 502/504 under load, so try the others in turn.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

async function overpass(q) {
  let last;
  for (let round = 0; round < 2; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
        return await r.json();
      } catch (e) { last = e; console.warn(`shoreline: ${e.message}`); }
    }
    await new Promise((res) => setTimeout(res, 10000));
  }
  throw last;
}

async function ageMs(p) { try { return Date.now() - (await stat(p)).mtimeMs; } catch { return Infinity; } }

async function main() {
  const config = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const [[s, w], [n, e]] = config.region.bounds;
  if (await ageMs(cachePath) > MAX_AGE_MS) {
    try {
      const q = `[out:json][timeout:180];way["natural"="coastline"](${s},${w},${n},${e});out geom;`;
      const lines = overpassToLines(await overpass(q));
      if (!lines.length) throw new Error('no coastline ways returned');
      const pts = lines.reduce((t, l) => t + l.length, 0);
      await mkdir(dirname(cachePath), { recursive: true });
      await writeFile(cachePath, JSON.stringify({ source: 'OpenStreetMap natural=coastline via Overpass API', license: 'ODbL, (c) OpenStreetMap contributors', fetched: new Date().toISOString(), bounds: config.region.bounds, lines }));
      console.log(`shoreline: fetched ${lines.length} lines, ${pts} points`);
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
