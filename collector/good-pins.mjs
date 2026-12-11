#!/usr/bin/env node
/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
// Good-pin gate (DJ, Dec 11): every photo-checked good pin in collector/good-pins.json must still be on the spot list
// (same kind within 300 ft), unless it is released or hand-dropped (see lib.mjs goodPinsMissing).
// PR check: a missing pin exits 1 and blocks the merge. Deploy (--deploy): the page still ships, missing=<n> goes to
// $GITHUB_OUTPUT and the job goes red after the page has shipped (same as held pins), so a person decides.
// Usage: node collector/good-pins.mjs [site/data/candidates.json] [--deploy]
import { readFileSync, appendFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { goodPinsMissing } from './lib.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), deploy = argv.includes('--deploy');
const file = resolve(ROOT, argv.find((a) => !a.startsWith('--')) || 'site/data/candidates.json');
function main() {
  const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
  const doc = read(file), good = read(resolve(ROOT, 'collector/good-pins.json')), cfg = read(resolve(ROOT, 'site/config.json'));
  const missing = goodPinsMissing(doc.candidates, good, cfg.spotDrops);
  const lines = [`### Good-pin gate`, '', `${good.pins.length - missing.length} of ${good.pins.length} photo-checked good pins on the list (${(good.released || []).length} released).`];
  if (missing.length) {
    lines.push('', `**${missing.length} missing.** A photo-checked good pin is gone. Either the change is wrong, or DJ OKs the loss and the pin goes on good-pins.json "released" (id + why) or config.spotDrops.`, '', '| id | name | check |', '|---|---|---|');
    for (const p of missing) lines.push(`| ${p.id} | ${p.name} | ${p.check} |`);
  }
  console.log(lines.join('\n'));
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  if (missing.length) {
    if (deploy) { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `missing=${missing.length}\n`); }
    else process.exitCode = 1;
  }
}
// Deploy: a crash (unreadable file, bad JSON) must never block the page; it reports like a miss and the job goes red later.
try { main(); } catch (e) {
  console.log('good-pin gate could not run: ' + e.message);
  if (deploy && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'missing=check failed\n'); else process.exitCode = 1;
}
