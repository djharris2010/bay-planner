#!/usr/bin/env node
// Safety check on the spot list the page is about to ship (DJ, Dec 8). Exits 1 when the passes and narrows have lost
// their flow direction, so the deploy job stops before publishing and the live page keeps its last good copy.
// Usage: node collector/check-spots.mjs [site/data/candidates.json]
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flowGuard } from './lib.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const doc = JSON.parse(readFileSync(resolve(ROOT, process.argv[2] || 'site/data/candidates.json'), 'utf8'));
const g = flowGuard(doc.candidates);
console.log(`spot check: ${g.reason}`);
if (!g.ok) { console.log(`::error::Spot check failed: ${g.reason}. Nothing was published; the live page keeps its last good copy.`); process.exit(1); }
