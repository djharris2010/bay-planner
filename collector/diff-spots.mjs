#!/usr/bin/env node
// Compares two suggested-spot files by spot id (e.g. this run vs snapshots/candidates.json on main) and prints a short
// Markdown summary: counts, spots added and removed, and spots that moved more than 50 ft. Used by CI on pull requests.
//
// Usage: node collector/diff-spots.mjs <base.json> <new.json>
import { readFile } from 'node:fs/promises';
import { milesBetween } from './lib.mjs';

const [baseP, newP] = process.argv.slice(2);
const load = async (p) => JSON.parse(await readFile(p, 'utf8')).candidates || [];
const base = await load(baseP), cur = await load(newP);
const b = new Map(base.map((c) => [c.id, c])), n = new Map(cur.map((c) => [c.id, c]));
const added = cur.filter((c) => !b.has(c.id)), removed = base.filter((c) => !n.has(c.id));
const moved = cur.filter((c) => b.has(c.id) && milesBetween([c.lat, c.lng], [b.get(c.id).lat, b.get(c.id).lng]) * 5280 > 50);
const list = (xs) => xs.slice(0, 30).map((c) => `- ${c.name} (${c.id})`).concat(xs.length > 30 ? [`- ...and ${xs.length - 30} more`] : []);
const lines = ['### Spots vs main snapshot', '', `Main: ${base.length} spots. This run: ${cur.length}. Same id: ${cur.length - added.length}. Added: ${added.length}. Removed: ${removed.length}. Moved >50 ft: ${moved.length}.`];
if (added.length) lines.push('', '**Added**', ...list(added));
if (removed.length) lines.push('', '**Removed**', ...list(removed));
if (moved.length) lines.push('', '**Moved**', ...list(moved));
console.log(lines.join('\n'));
