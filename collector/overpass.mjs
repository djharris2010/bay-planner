// Shared Overpass API client. Public servers sometimes answer 502/504, rate-limit, or return an XML error page with
// HTTP 200, so try each in turn, four rounds with a growing pause.
//
// Last good copy (DJ, Dec 7: OSM outages dropped spots three times in one day): when OSM_CACHE_DIR is set, every
// good answer is saved there under its tag and a hash of the query, and a query that still fails after all retries
// returns that saved answer instead of throwing. Each use is recorded in `fallbacks` so the caller can report it
// (and not cache the run for the week, so the next hourly run tries for fresh data). The folder is kept across runs
// in the Actions cache, one per region.
//
// Second copy in the repo (Fable review, DJ OK'd Dec 8): the Actions cache can be evicted (7 days unused, 10 GB cap),
// so after each run the deploy force-pushes the saved answers, gzipped, to the branch `osm-backup` (one commit, no
// history; collector/osm-backup.mjs). Runs unpack that branch to OSM_BACKUP_DIR, read here when the cache copy is missing.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const fallbacks = [];
export const savedPath = (dir, q, tag) => join(dir, `${tag.replace(/[^a-z0-9]+/gi, '-')}-${createHash('sha1').update(q).digest('hex').slice(0, 10)}.json`);

async function fetchOverpass(q, tag) {
  let last;
  for (let round = 0; round < 4; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
        const j = await r.json();
        // Overpass reports a server-side timeout or memory abort as a "remark" with HTTP 200 and partial elements.
        if (j && typeof j.remark === 'string' && /runtime error|timed out|out of memory/i.test(j.remark)) throw new Error(`Overpass ${j.remark.slice(0, 120)}`);
        return j;
      } catch (e) { last = e; console.warn(`${tag}: ${e.message}`); }
    }
    if (round < 3) await new Promise((res) => setTimeout(res, 15000 * (round + 1)));
  }
  throw last;
}

export async function overpass(q, tag = 'overpass', { cacheDir = process.env.OSM_CACHE_DIR } = {}) {
  try {
    const j = await fetchOverpass(q, tag);
    if (cacheDir) {
      try { await mkdir(cacheDir, { recursive: true }); await writeFile(savedPath(cacheDir, q, tag), JSON.stringify({ saved: new Date().toISOString(), tag, data: j })); }
      catch (e) { console.warn(`${tag}: could not save last good copy (${e.message})`); }
    }
    return j;
  } catch (err) {
    if (cacheDir) {
      try {
        const s = JSON.parse(await readFile(savedPath(cacheDir, q, tag), 'utf8'));
        fallbacks.push({ tag, saved: s.saved, error: err.message });
        console.warn(`${tag}: server failed (${err.message}); using last good copy from ${s.saved}`);
        return s.data;
      } catch { /* no saved copy: try the repo backup */ }
    }
    const backupDir = process.env.OSM_BACKUP_DIR;
    if (backupDir) {
      try {
        const s = JSON.parse(gunzipSync(await readFile(savedPath(backupDir, q, tag) + '.gz')).toString('utf8'));
        fallbacks.push({ tag, saved: s.saved, error: err.message, from: 'repo backup' });
        console.warn(`${tag}: server failed (${err.message}); using the repo backup copy from ${s.saved}`);
        return s.data;
      } catch { /* no backup either */ }
    }
    throw err;
  }
}
