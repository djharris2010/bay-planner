#!/usr/bin/env node
// Weekly shoreline + spot rebuild for every region, in one job (Actions minutes, DJ Dec 8). Replaces the per-region
// matrix jobs: GitHub bills each job rounded up to a whole minute, and on most hourly runs those jobs only restored a
// cache. Same rules as before, region by region in config.regions order:
// - Shoreline and spots are rebuilt by their own scripts when the cached copy is 7+ days old (unchanged).
// - A version stamp per region stands in for the old cache-key bump: when .cache/<id>/candidates.version differs from
//   CANDIDATES_VERSION the spots are rebuilt with --force; when shoreline.version differs from SHORELINE_VERSION the
//   shoreline is refetched. A missing stamp counts as current (copies carried over from the old per-region caches).
// - Each region gets its own time budget (REGION_TIMEOUT_MIN, default 20, as the old job limit), and a failed or
//   timed-out region falls back to its cached files, so one region never blanks the others.
// - rasterio (NOAA BlueTopo depth reader) is installed only when a region's spots will be rebuilt.
// Writes failed=<ids> and rasterio=1|0 to $GITHUB_OUTPUT. Exit code is 0 even when a region failed; the workflow
// turns the job red after the deploy instead, so the page still ships.
//
// Usage: node collector/spots-all.mjs [--force] [--no-guard]   (PR checks: --force rebuilds every region, --no-guard
// is passed to the spot generator so a PR shows its own spot changes)
import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync, copyFileSync, rmSync, appendFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { regionsOf } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CAND_V = process.env.CANDIDATES_VERSION || '', SHORE_V = process.env.SHORELINE_VERSION || '';
const BUDGET_MS = Number(process.env.REGION_TIMEOUT_MIN || 20) * 60000;
const WEEK_MS = 7 * 86400000;
const FORCE_ALL = process.argv.includes('--force'), NO_GUARD = process.argv.includes('--no-guard');

const read = (p) => { try { return readFileSync(p, 'utf8').trim(); } catch { return null; } };
const age = (p) => { try { return Date.now() - statSync(p).mtimeMs; } catch { return Infinity; } };

// Pure plan for one region, so the rules are testable: what to clear, and whether spots will be rebuilt.
export function planRegion({ candAgeMs, candStamp, shoreStamp, candVersion, shoreVersion }) {
  const shoreReset = shoreVersion !== '' && shoreStamp != null && shoreStamp !== shoreVersion;
  const force = candVersion !== '' && candStamp != null && candStamp !== candVersion;
  // A new shoreline moves drain mouths, narrows and the water check, so it also forces a spot rebuild (PR 63 shipped
  // a shoreline fix that sat unused until the weekly rebuild).
  return { shoreReset, force: force || shoreReset, rebuild: force || shoreReset || !(candAgeMs < WEEK_MS) };
}

const mtime = (p) => { try { return statSync(p).mtimeMs; } catch { return null; } };
export function stampAfter({ rebuild, candVersion, before, after }) { return !!(rebuild && candVersion && after != null && after !== before); }

function run(args, deadline) {
  const left = deadline - Date.now();
  if (left <= 0) return { ok: false, why: 'out of time' };
  const r = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit', timeout: left, killSignal: 'SIGTERM', env: process.env });
  if (r.error && r.error.code === 'ETIMEDOUT') return { ok: false, why: `timed out after ${Math.round(BUDGET_MS / 60000)} min` };
  return r.status === 0 ? { ok: true } : { ok: false, why: `exit ${r.status ?? r.signal}` };
}

function main() {
  const cfg = JSON.parse(readFileSync(resolve(ROOT, 'site/config.json'), 'utf8'));
  const failed = [];
  let rasterio = false;
  for (const { id } of regionsOf(cfg)) {
    const dir = resolve(ROOT, '.cache', id), out = resolve(ROOT, 'out/regions', id);
    mkdirSync(dir, { recursive: true }); mkdirSync(out, { recursive: true });
    const plan = planRegion({
      candAgeMs: age(join(dir, 'candidates.json')), candStamp: read(join(dir, 'candidates.version')),
      shoreStamp: read(join(dir, 'shoreline.version')), candVersion: CAND_V, shoreVersion: SHORE_V
    });
    if (FORCE_ALL) Object.assign(plan, { force: true, rebuild: true });
    console.log(`::group::Region ${id}: ${plan.rebuild ? (plan.force ? 'spots rebuild (version changed)' : 'spots rebuild (weekly)') : 'spots from cache'}${plan.shoreReset ? ', shoreline refetch (version changed)' : ''}`);
    if (plan.shoreReset) for (const f of ['shoreline.json', 'shoreline-fine.json']) rmSync(join(dir, f), { force: true });
    if (plan.rebuild && !rasterio) {
      const p = spawnSync('pip', ['install', '--quiet', '--disable-pip-version-check', 'rasterio'], { stdio: 'inherit' });
      rasterio = p.status === 0;
      if (!rasterio) console.warn('rasterio install failed; BlueTopo depth falls back inside the spot generator');
    }
    const deadline = Date.now() + BUDGET_MS;
    let r = run(['collector/shoreline.mjs', '--region', id], deadline);
    if (r.ok) { if (SHORE_V && read(join(dir, 'shoreline.version')) !== SHORE_V) writeFileSync(join(dir, 'shoreline.version'), SHORE_V); }
    else failed.push(`${id} shoreline (${r.why})`);
    if (r.ok) {
      const before = mtime(join(dir, 'candidates.json'));
      r = run(['collector/candidates.mjs', '--region', id, ...(plan.force ? ['--force'] : []), ...(NO_GUARD ? ['--no-guard'] : [])], deadline);
      // Stamp the version only when this run wrote a new cached list. A run the drop guard rejected exits 0 but keeps
      // the old cached list, and stamping it made the next run trust a list from the older version (Dec 8).
      if (r.ok) { if (stampAfter({ rebuild: plan.rebuild, candVersion: CAND_V, before, after: mtime(join(dir, 'candidates.json')) })) writeFileSync(join(dir, 'candidates.version'), CAND_V); }
      else failed.push(`${id} spots (${r.why})`);
    }
    // Fall back to last week's files if this run made none (timeout or a failed source), as the old region job did.
    for (const f of ['candidates', 'shoreline']) {
      const o = join(out, `${f}.json`), c = join(dir, `${f}.json`);
      if (!existsSync(o) && existsSync(c)) { copyFileSync(c, o); console.log(`${id} ${f}: using cached copy`); }
    }
    console.log('::endgroup::');
  }
  for (const f of failed) console.log(`::error::Region ${f}`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `failed=${failed.join('; ')}\nrasterio=${rasterio ? 1 : 0}\n`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
