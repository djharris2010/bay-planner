// Before/after top 10 for water temp gauge swaps (thread "Swap estimated temps for live gauges", Dec 9 2026).
// Runs in GitHub Actions. Uses the live site's own latest.json, candidates.json and shoreline.json, the page's engine,
// and swaps.json: { "<variant>": { "<zone>": "<CO-OPS id>" | { "blend": [[id, weight], ...] } } }.
// For each swapped zone: day 0 water temp = the new gauge's latest reading, later days re-projected the same way the
// collector does (projectWater). Everything else is left as live. Writes out/COMPARE.md + compare.json.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { prepareSpots, zoneBuilds, scoreBest } from '../../collector/alert.mjs';
import { projectWater } from '../../collector/lib.mjs';
const P = createRequire(import.meta.url)('../../site/js/engine.js');
const SITE = 'https://djharris2010.github.io/bay-planner/';
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const j = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'bay-planner research' } }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const config = JSON.parse(await readFile(new URL('../../site/config.json', import.meta.url), 'utf8'));
const swaps = JSON.parse(await readFile(new URL('./swaps.json', import.meta.url), 'utf8'));
const data = await j(SITE + 'data/latest.json?x=' + Date.now());
const candidates = (await j(SITE + 'data/candidates.json')).candidates;
let shoreLines = null; try { shoreLines = (await j(SITE + 'data/shoreline.json')).lines; } catch (e) { console.log('no shoreline', e.message); }
const reading = {};
async function latestF(id) {
  if (reading[id] !== undefined) return reading[id];
  const r = await j(`${COOPS}?product=water_temperature&date=latest&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${id}`);
  const d = r.data && r.data[0]; return (reading[id] = d ? { f: +d.v, t: d.t } : null);
}
function rankAll(D, days = 5) {
  const prep = prepareSpots({ config, data: D, candidates, shoreLines });
  const res = {};
  for (const a of config.areas) {
    const zb = zoneBuilds({ config, data: D, a, off: prep.off, boat: prep.boat }); if (!zb) continue;
    const zs = prep.spots.filter((s) => s.area === a.id);
    zb.zone.days.slice(0, days).forEach((day, di) => {
      for (const sp of ['trout', 'redfish']) {
        const key = di + '|' + sp; res[key] = res[key] || [];
        for (const s of zs) {
          let best = null;
          for (const win of Object.keys(P.WINDOWS)) {
            const c = zb.dayFor(s, di).windows[win]; if (!c || c.waterF == null || !P.fitsSpecies(s, sp, c.waterF)) continue;
            const r = scoreBest(s, c, { ...prep.cfg, species: sp }, prep.fetchFor, s.passMi);
            if (!best || r.score > best.score) best = { score: r.score, win, waterF: c.waterF };
          }
          if (best) res[key].push({ id: s.id, name: s.name || s.id, zone: a.id, ...best });
        }
      }
    });
  }
  for (const k of Object.keys(res)) res[k].sort((x, y) => y.score - x.score);
  return res;
}
const before = rankAll(data);
const lines = ['# Water temp swaps: top 10 before vs after', '', `Live data ${data.generatedAt}. Shoreline fetch ${shoreLines ? 'on' : 'OFF'}. Days 0-4, trout + redfish, all zones ranked together (best window per spot).`, ''];
const json = { generatedAt: data.generatedAt, variants: {} };
for (const [variant, zones] of Object.entries(swaps)) {
  const D = JSON.parse(JSON.stringify(data));
  const changes = [];
  for (const [zone, spec] of Object.entries(zones)) {
    const z = D.areas[zone]; if (!z) continue;
    let f = null, label = '';
    if (typeof spec === 'string') { const r = await latestF(spec); f = r && r.f; label = `${spec} ${r ? r.f + ' F at ' + r.t : 'no reading'}`; }
    else if (spec.blend) {
      let s = 0, w = 0; const parts = [];
      for (const [id, wt] of spec.blend) { const r = await latestF(id); if (r) { s += r.f * wt; w += wt; parts.push(`${id} ${r.f}`); } }
      f = w ? Math.round(s / w * 10) / 10 : null; label = `blend ${parts.join(' + ')} = ${f}`;
    }
    if (f == null) { changes.push(`${zone}: skipped (${label})`); continue; }
    const old = z.waterF ? z.waterF[0] : null;
    z.waterF = z.hourly ? projectWater(f, z.hourly, z.waterF ? z.waterF.length : 7) : [f];
    changes.push(`${zone}: ${old} F (${z.sources.waterTemp ? z.sources.waterTemp.stationName : '?'}) -> ${f} F (${label})`);
  }
  const after = rankAll(D);
  lines.push(`## ${variant}`, '', ...changes.map((c) => '- ' + c), '');
  json.variants[variant] = { changes, days: {} };
  for (const key of Object.keys(before)) {
    const [di, sp] = key.split('|'); const b = before[key], a = after[key] || [];
    const bPos = new Map(b.map((r, i) => [r.id, i + 1]));
    const kept = a.slice(0, 10).filter((r) => bPos.get(r.id) <= 10).length;
    const moved = a.slice(0, 10).some((r, i) => bPos.get(r.id) !== i + 1) || b.slice(0, 10).some((r, i) => Math.abs(r.score - ((a.find((x) => x.id === r.id) || {}).score ?? -1)) > 0.5);
    json.variants[variant].days[key] = { kept, before: b.slice(0, 10), after: a.slice(0, 10).map((r) => ({ ...r, was: bPos.get(r.id) })) };
    if (!moved) { lines.push(`Day ${di} ${sp}: top 10 unchanged.`, ''); continue; }
    lines.push(`### Day ${di} ${sp}: ${kept}/10 kept`, '', '| # | Before | zone | score | After | zone | score | was # |', '|---|---|---|---|---|---|---|---|');
    for (let i = 0; i < 10; i++) { const x = b[i], y = a[i]; lines.push(`| ${i + 1} | ${x ? x.name : ''} | ${x ? x.zone : ''} | ${x ? Math.round(x.score) : ''} | ${y ? y.name : ''} | ${y ? y.zone : ''} | ${y ? Math.round(y.score) : ''} | ${y ? bPos.get(y.id) ?? 'new' : ''} |`); }
    lines.push('');
  }
}
await writeFile(new URL('./out/COMPARE.md', import.meta.url), lines.join('\n'));
await writeFile(new URL('./out/compare.json', import.meta.url), JSON.stringify(json, null, 1));
console.log(lines.join('\n'));
