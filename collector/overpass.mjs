// Shared Overpass API client. Public servers sometimes answer 502/504, rate-limit, or return an XML error page with
// HTTP 200, so try each in turn, four rounds with a growing pause.
//
// Last good copy (DJ, Dec 7: OSM outages dropped spots three times in one day): when OSM_CACHE_DIR is set, every
// good answer is saved there under its tag and a hash of the query, and a query that still fails after all retries
// returns that saved answer instead of throwing. Each use is recorded in `fallbacks` so the caller can report it
// (and not cache the run for the week, so the next hourly run tries for fresh data). The folder is kept across runs
// in the Actions cache, one per region.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const fallbacks = [];
const savedPath = (dir, q, tag) => join(dir, `${tag.replace(/[^a-z0-9]+/gi, '-')}-${createHash('sha1').update(q).digest('hex').slice(0, 10)}.json`);

async function fetchOverpass(q, tag, rounds = 4) {
  let last;
  for (let round = 0; round < rounds; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
        let j;
        if (typeof r.text !== 'function') j = await r.json();
        else { const txt = await r.text(); try { j = JSON.parse(txt); } catch { throw new Error(`not JSON from ${new URL(url).host}: ${txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`); } }
        // Overpass reports a server-side timeout or memory abort as a "remark" with HTTP 200 and partial elements.
        if (j && typeof j.remark === 'string' && /runtime error|timed out|out of memory/i.test(j.remark)) throw new Error(`Overpass ${j.remark.slice(0, 120)}`);
        return j;
      } catch (e) { last = e; console.warn(`${tag}: ${e.message}`); }
    }
    if (round < rounds - 1) await new Promise((res) => setTimeout(res, 15000 * (round + 1)));
  }
  throw last;
}

export async function overpass(q, tag = 'overpass', { cacheDir = process.env.OSM_CACHE_DIR, rounds = 4 } = {}) {
  try {
    const j = await fetchOverpass(q, tag, rounds);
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
      } catch { /* no saved copy: fall through */ }
    }
    throw err;
  }
}
