#!/usr/bin/env node
// Safety check on the spot list the page is about to ship (DJ, Dec 8): passes and narrows must carry a flow direction.
// PR checks: a failure exits 1 and blocks the merge.
// Deploy (--deploy --fallback <url of the live candidates.json>): the page still ships, so wind, tide and water data
// never go stale because of the spot list. A failing list is swapped for the copy that is live now when that copy
// passes the check, and failed=<reason> is written to $GITHUB_OUTPUT so the job goes red after the page has shipped.
// Usage: node collector/check-spots.mjs [file] [--deploy] [--fallback <url>]
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { flowGuard, applySpotDrops, applySpotPins } from './lib.mjs';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), flag = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const deploy = argv.includes('--deploy'), fallback = flag('--fallback');
const file = resolve(ROOT, argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--fallback') || 'site/data/candidates.json');

export async function resolveSpots(doc, fetchLive) {
  const g = flowGuard(doc.candidates);
  if (g.ok) return { ok: true, reason: g.reason, doc: null };
  let live = null, why = 'no live copy to fall back on';
  if (fetchLive) { try { live = await fetchLive(); } catch (e) { why = 'live copy not readable (' + e.message + ')'; } }
  if (live) { const lg = flowGuard(live.candidates); if (lg.ok && (live.candidates || []).length) return { ok: false, reason: g.reason, doc: live, note: `kept the live spot list (${lg.reason})` }; why = 'the live copy fails the check too'; }
  return { ok: false, reason: g.reason, doc: null, note: `shipped this list as built; ${why}` };
}

async function main() {
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  const r = await resolveSpots(doc, deploy && fallback ? async () => { const res = await fetch(fallback + (fallback.includes('?') ? '&' : '?') + 't=' + Date.now(), { signal: AbortSignal.timeout(30000) }); if (!res.ok) throw new Error('HTTP ' + res.status); return res.json(); } : null);
  console.log(`spot check: ${r.reason}`);
  if (r.ok) return;
  if (!deploy) { console.log(`::error::Spot check failed: ${r.reason}`); process.exit(1); }
  if (r.doc) {
    // The live copy may predate a hand drop: apply config.spotDrops to it too, so a dropped spot never comes back this way.
    try { const cfg = JSON.parse(readFileSync(resolve(ROOT, 'site/config.json'), 'utf8')); const d = applySpotDrops(r.doc, cfg.spotDrops); applySpotPins(r.doc, cfg.spotPins); if (d.length) console.log(`spot check: dropped ${d.length} by hand from the live copy too`); } catch {}
    writeFileSync(file, JSON.stringify(r.doc));
  }
  console.log(`::warning::Spot check failed: ${r.reason}; ${r.note}. The page still ships; this run goes red after the deploy.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `failed=${r.reason}; ${r.note}\n`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exitCode = deploy ? 0 : 1; });
