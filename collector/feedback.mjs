// Spot finder feedback from the account database (Supabase). Runs in GitHub Actions only, with the service key
// from the repository secret SUPABASE_SERVICE_KEY (never in the page): the new sb_secret_ key (apikey header only)
// or the legacy service_role JWT (also sent as the bearer). Without the secrets it does nothing.
//   - Suggested spots with a thumbs-down (latest verdict across signed-in users) are dropped from
//     site/data/candidates.json, so they stop showing on every device, signed in or not.
//   - site/data/feedback-summary.json gets counts only: thumbs per spot type and results per spot type and species.
//     No user ids, emails, dropped-pin locations or notes are published.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function summarize(feedback, results, candidates) {
  const typeOf = {}; for (const c of candidates) typeOf[c.id] = c.type;
  const latest = {};
  for (const r of feedback) {
    const d = r.data || {}; if (!d.verdict) continue;
    const k = r.user_id + '|' + r.spot_id;
    if (!latest[k] || String(d.at) > String(latest[k].at)) latest[k] = { spot: r.spot_id, verdict: d.verdict, at: d.at };
  }
  const down = new Set(), up = new Set(), thumbs = {};
  for (const v of Object.values(latest)) {
    if (v.verdict === 'down' && typeOf[v.spot]) down.add(v.spot);
    if (v.verdict === 'up' && typeOf[v.spot]) up.add(v.spot);
    const t = typeOf[v.spot]; if (!t) continue;
    const x = thumbs[t] || (thumbs[t] = { up: 0, down: 0 }); x[v.verdict === 'down' ? 'down' : 'up']++;
  }
  const res = {};
  for (const r of results) {
    if (r.deleted) continue; const d = r.data || {}; if (d.result == null || !d.spotType) continue;
    const k = d.spotType + '|' + (d.species || 'any');
    const x = res[k] || (res[k] = { type: d.spotType, species: d.species || null, n: 0, sum: 0 }); x.n++; x.sum += Number(d.result) || 0;
  }
  return {
    downIds: [...down].sort(),
    upIds: [...up].filter((id) => !down.has(id)).sort(), // found pins only (cand- ids); your own spots never listed
    thumbsByType: thumbs,
    resultsByType: Object.values(res).map((x) => ({ type: x.type, species: x.species, n: x.n, mean: Math.round((x.sum / x.n) * 100) / 100 }))
  };
}

async function getAll(url, key, table, select) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/${table}?select=${select}`, { headers: Object.assign({ apikey: key, Range: `${from}-${from + 999}` }, /^eyJ/.test(key) ? { Authorization: `Bearer ${key}` } : {}) });
    if (!r.ok) throw new Error(`${table}: HTTP ${r.status}`);
    const j = await r.json(); out.push(...j); if (j.length < 1000) return out;
  }
}

async function main() {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) { console.log('feedback: no SUPABASE_URL / SUPABASE_SERVICE_KEY secrets; skipped'); return; }
  const cPath = resolve(ROOT, 'site/data/candidates.json');
  const cand = JSON.parse(await readFile(cPath, 'utf8'));
  let s;
  try {
    const [fb, rs] = await Promise.all([getAll(url, key, 'feedback', 'user_id,spot_id,data'), getAll(url, key, 'results', 'data,deleted')]);
    s = summarize(fb, rs, cand.candidates || []);
  } catch (e) { console.log(`feedback: ${e.message}; candidates left as generated`); return; }
  const byId = {}; for (const c of cand.candidates) byId[c.id] = c; // before the thumbs-down filter, for names in the log
  const before = cand.candidates.length, drop = new Set(s.downIds);
  cand.candidates = cand.candidates.filter((c) => !drop.has(c.id));
  cand.feedback = { dropped: before - cand.candidates.length, note: 'Suggested spots with a thumbs-down from a signed-in user are removed.' };
  await writeFile(cPath, JSON.stringify(cand));
  await writeFile(resolve(ROOT, 'site/data/feedback-summary.json'), JSON.stringify({ generated: new Date().toISOString(), downIds: s.downIds, thumbsByType: s.thumbsByType, resultsByType: s.resultsByType }, null, 1)); // upIds stay in the run log only (DJ's pick); the site file keeps its old fields
  // Which found pins got a thumb (DJ, Dec 9 20:09 CT: thumbs now, private store later). Found pins are public already;
  // ids, names and zones only, never who. Thumbs-downs go to the photo check so a confirmed bad pin joins config.spotDrops.
  const tag = (id) => { const c = byId[id] || {}; return `${id}${c.name ? ' (' + c.name + (c.area || c.zone ? ', ' + (c.area || c.zone) : '') + ')' : ''}`; };
  console.log(`feedback: thumbs on found pins: down ${s.downIds.length}${s.downIds.length ? ': ' + s.downIds.map(tag).join('; ') : ''} | up ${s.upIds.length}${s.upIds.length ? ': ' + s.upIds.map(tag).join('; ') : ''}`);
  let listed = new Set(); try { listed = new Set(((JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8')).spotDrops || {}).spots || []).map((x) => x.id)); } catch {}
  const toCheck = s.downIds.filter((id) => !listed.has(id));
  console.log(`feedback: thumbs-down for the photo check (not yet on config.spotDrops): ${toCheck.length ? toCheck.join(', ') : 'none'}`);
  console.log(`feedback: ${s.downIds.length} thumbs-down suggestions dropped (${before} -> ${cand.candidates.length}); results by type: ${s.resultsByType.length}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
