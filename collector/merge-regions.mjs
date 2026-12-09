#!/usr/bin/env node
// Joins the per-region weekly outputs (out/regions/<id>/candidates.json and shoreline.json, one region job each) into
// site/data/candidates.json and site/data/shoreline.json for the page. Regions follow config.regions order. A region
// with no output this run is listed as a problem and skipped, so one failed region never blanks the others.
//
// Usage: node collector/merge-regions.mjs [--in out/regions] [--list]   (--list prints the region ids as JSON)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { regionsOf, mergeCandidateDocs, mergeShorelineDocs, applySpotDrops, applySpotPins } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const inDir = resolve(ROOT, arg('--in', 'out/regions'));
const readJson = async (p) => { try { return JSON.parse(await readFile(p, 'utf8')); } catch { return null; } };

async function main() {
  const cfg = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const regions = regionsOf(cfg);
  if (argv.includes('--list')) { console.log(JSON.stringify(regions.map((r) => r.id))); return; }
  const cands = [], shores = [], missing = [];
  for (const r of regions) {
    const c = await readJson(join(inDir, r.id, 'candidates.json')), s = await readJson(join(inDir, r.id, 'shoreline.json'));
    if (c) cands.push({ id: r.id, doc: c }); else missing.push(`${r.id} spots`);
    if (s) shores.push({ id: r.id, doc: s }); else missing.push(`${r.id} shoreline`);
  }
  if (shores.length) {
    const doc = mergeShorelineDocs(shores), p = resolve(ROOT, 'site/data/shoreline.json');
    await mkdir(dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(doc));
    console.log(`merge: shoreline ${shores.map((x) => x.id).join(', ')}: ${doc.lines.length} lines`);
  }
  if (cands.length) {
    const doc = mergeCandidateDocs(cands);
    for (const m of missing.filter((x) => / spots$/.test(x))) doc.problems.push(`Region ${m.replace(/ spots$/, '')}: no spot output this run (kept out until its job succeeds)`);
    if (missing.some((x) => / spots$/.test(x))) doc.partial = true;
    // Hand drops after a photo check (config.spotDrops, DJ Dec 8): applied here so no finder rebuild is needed.
    const dropped = applySpotDrops(doc, cfg.spotDrops);
    console.log(`merge: dropped by hand (config.spotDrops): ${dropped.length} of ${((cfg.spotDrops || {}).spots || []).length} listed${dropped.length ? ': ' + dropped.join(', ') : ''}`);
    const moved = applySpotPins(doc, cfg.spotPins);
    console.log(`merge: pins moved by hand (config.spotPins): ${moved.length} of ${((cfg.spotPins || {}).spots || []).length} listed${moved.length ? ': ' + moved.join(', ') : ''}`);
    const p = resolve(ROOT, 'site/data/candidates.json');
    await mkdir(dirname(p), { recursive: true }); await writeFile(p, JSON.stringify(doc));
    console.log(`merge: spots ${Object.entries(doc.regions).map(([k, v]) => `${k} ${v.spots}${v.partial ? ' (partial)' : ''}`).join(', ')}; total ${doc.candidates.length}`);
  }
  if (missing.length) console.warn(`merge: missing ${missing.join(', ')}`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
