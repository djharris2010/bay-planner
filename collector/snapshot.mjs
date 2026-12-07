#!/usr/bin/env node
// Weekly snapshot of the suggested spots for review outside the page (DJ, Dec 7).
// Writes <outDir>/candidates.json (as generated), candidates.csv (one row per spot) and SUMMARY.md (counts by type and zone).
// Leaves the folder untouched when the spots are the same as last time (only the timestamp changed), so the
// workflow commits only when the spot list really changes.
//
// Usage: node collector/snapshot.mjs <candidates.json> <outDir>
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const KINDS = ['reef', 'grass', 'channel', 'drain', 'pass', 'structure'];
const kindOf = (c) => (c.id && (c.id.match(/^cand-([a-z]+)-/) || [])[1]) || c.type || 'other';
const sig = (d) => JSON.stringify({ c: d.candidates || [], p: d.problems || [] });
const csvCell = (v) => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function toCsv(doc) {
  const cols = ['id', 'kind', 'type', 'area', 'name', 'lat', 'lng', 'depthShallowFt', 'depthDeepFt', 'depthKnown', 'depthQuality', 'bottom', 'acres', 'fetchMi', 'stations', 'vintage', 'basis'];
  const rows = (doc.candidates || []).map((c) => [c.id, kindOf(c), c.type, c.area, c.name, c.lat, c.lng, c.depthShallowFt, c.depthDeepFt, c.depthKnown, c.depthQuality, c.bottom, c.acres, c.fetchMi, c.stations ? c.stations.length : 1, c.vintage, c.basis]);
  return [cols].concat(rows).map((r) => r.map(csvCell).join(',')).join('\n') + '\n';
}

export function toSummary(doc) {
  const cs = doc.candidates || [], areas = [...new Set(cs.map((c) => c.area || '?'))].sort();
  const kinds = KINDS.concat([...new Set(cs.map(kindOf))].filter((k) => KINDS.indexOf(k) < 0));
  const n = (f) => cs.filter(f).length;
  const lines = [
    '# Suggested spots snapshot', '',
    `Generated ${doc.generated || '?'}${doc.partial ? ' (PARTIAL run: a source failed, see problems)' : ''}. ${cs.length} spots, ${n((c) => c.depthKnown)} with known depth.`, '',
    '| Zone | ' + kinds.join(' | ') + ' | Total |', '|---|' + kinds.map(() => '---:').join('|') + '|---:|'
  ];
  for (const a of areas) lines.push(`| ${a} | ` + kinds.map((k) => n((c) => (c.area || '?') === a && kindOf(c) === k)).join(' | ') + ` | ${n((c) => (c.area || '?') === a)} |`);
  lines.push('| **All** | ' + kinds.map((k) => `**${n((c) => kindOf(c) === k)}**`).join(' | ') + ` | **${cs.length}** |`, '');
  lines.push('## Problems', '', ...((doc.problems || []).length ? doc.problems.map((p) => `- ${p}`) : ['- none']), '');
  return lines.join('\n');
}

async function main() {
  const [inPath, outDir] = process.argv.slice(2);
  if (!inPath || !outDir) { console.error('usage: snapshot.mjs <candidates.json> <outDir>'); process.exitCode = 2; return; }
  const doc = JSON.parse(await readFile(inPath, 'utf8'));
  if (!(doc.candidates || []).length) { console.log('snapshot: no candidates, nothing written'); return; }
  // A partial run (a source failed) is retried every hour; snapshot only complete runs so the repo isn't committed hourly.
  if (doc.partial) { console.log('snapshot: partial run, skipped until a complete run'); return; }
  let prev = null;
  try { prev = JSON.parse(await readFile(join(outDir, 'candidates.json'), 'utf8')); } catch { /* first snapshot */ }
  if (prev && sig(prev) === sig(doc)) { console.log('snapshot: spots unchanged, nothing written'); return; }
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, 'candidates.json'), JSON.stringify(doc, null, 1) + '\n');
  await writeFile(join(outDir, 'candidates.csv'), toCsv(doc));
  await writeFile(join(outDir, 'SUMMARY.md'), toSummary(doc));
  console.log(`snapshot: wrote ${doc.candidates.length} spots to ${outDir}`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = 1; });
