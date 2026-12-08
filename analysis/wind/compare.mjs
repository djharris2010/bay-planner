// Fish-the-wind check (DJ, Dec 8): top 10 before vs after on three archived days (calm, 10-15 mph, front day).
// Usage: node compare.mjs <dir of latest.json copies> <candidates.json> <shoreline.json|-> <old engine.js> <out.md>
// Weather = archived CI copies of data/latest.json (day 0 of each, the freshest forecast for that date).
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { prepareSpots } from '../../collector/alert.mjs';
const require = createRequire(import.meta.url);
const NEW = require('../../site/js/engine.js');
const [dir, candPath, shorePath, oldPath, outPath] = process.argv.slice(2);
const OLD = require(resolve(oldPath));
const config = JSON.parse(await readFile(new URL('../../site/config.json', import.meta.url), 'utf8'));
const candidates = JSON.parse(await readFile(candPath, 'utf8')).candidates;
const shoreLines = shorePath !== '-' ? JSON.parse(await readFile(shorePath, 'utf8')).lines : null;
const files = [];
async function walk(d) { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) await walk(p); else if (e.name === 'latest.json') files.push(p); } }
await walk(dir);
const byDate = {};
for (const f of files) {
  const data = JSON.parse(await readFile(f, 'utf8'));
  if (!data.startDate || !data.areas) continue;
  const prev = byDate[data.startDate];
  if (!prev || data.generatedAt < prev.generatedAt) byDate[data.startDate] = data; // earliest copy = most of day 0 still ahead
}
function scoreBest(E, s, c, conf, fetchFor) {
  if (!s.stations || s.stations.length < 2) return E.scoreSpot(s, c, conf, null);
  let best = null;
  s.stations.forEach((st, i) => { const v = { ...s, ...st, stationIdx: i }; delete v.fetchByDir; const fb = fetchFor(v); if (fb) v.fetchByDir = fb; const r = E.scoreSpot(v, c, conf, null); if (!best || r.score > best.score) best = r; });
  return best;
}
const days = [];
for (const [date, data] of Object.entries(byDate).sort()) {
  const prep = prepareSpots({ config, data, candidates, shoreLines });
  const zones = [];
  for (const a of config.areas) {
    const d = data.areas[a.id]; if (!d || !d.hourly) continue;
    const built = NEW.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] },
      { boat: prep.boat, fishingWindow: config.fishingWindow, startDate: data.startDate, center: a.center, utcOffsetH: prep.off, zone: a.id, riverHigh: false, flounderRun: d.flounderRun || null });
    if (built.days[0]) zones.push({ a, day: built.days[0] });
  }
  if (!zones.length) continue;
  const wind = zones.reduce((s, z) => s + z.day.summary.windAvgMph, 0) / zones.length;
  const front = zones.some((z) => z.day.summary.frontToday);
  days.push({ date, data, prep, zones, wind, front, dir: NEW.dirName(zones[0].day.summary.windFromDeg), gen: data.generatedAt });
}
const lines = ['# Fish the wind: top 10 before vs after', '', 'Archived days available: ' + days.map((d) => `${d.date} ${d.wind.toFixed(1)} mph ${d.dir}${d.front ? ' FRONT' : ''}`).join('; '), ''];
const pick = (f) => days.filter(f).sort((a, b) => a.date.localeCompare(b.date)).pop();
const chosen = [
  ['Calm', pick((d) => d.wind < 8 && !d.front) || days.slice().sort((a, b) => a.wind - b.wind)[0]],
  ['10-15 mph', pick((d) => d.wind >= 10 && d.wind <= 15 && !d.front) || days.slice().sort((a, b) => Math.abs(a.wind - 12.5) - Math.abs(b.wind - 12.5))[0]],
  ['Front day', pick((d) => d.front)]
];
const json = {};
for (const [label, D] of chosen) {
  if (!D) { lines.push(`## ${label}: no archived day found`, ''); continue; }
  for (const species of ['trout', 'redfish']) {
    const rank = (E) => {
      const rows = [];
      for (const { a, day } of D.zones) for (const s of D.prep.spots.filter((x) => x.area === a.id)) {
        let best = null;
        for (const win of Object.keys(NEW.WINDOWS)) {
          const c = day.windows[win]; if (!c || c.waterF == null || !E.fitsSpecies(s, species, c.waterF)) continue;
          const r = scoreBest(E, s, c, { ...D.prep.cfg, species }, D.prep.fetchFor);
          if (!best || r.score > best.score) best = { score: r.score, win, ws: r.parts.windside ? r.parts.windside.points : 0, wind: Math.round(c.windMph), dir: NEW.dirName(c.windFromDeg) };
        }
        if (best) rows.push({ id: s.id, name: s.name || s.id, zone: a.name, type: s.type, ...best });
      }
      return rows.sort((x, y) => y.score - x.score);
    };
    const o = rank(OLD), n = rank(NEW);
    const oPos = new Map(o.map((r, i) => [r.id, i + 1])), nPos = new Map(n.map((r, i) => [r.id, i + 1]));
    const kept = n.slice(0, 10).filter((r) => oPos.get(r.id) <= 10).length;
    lines.push(`## ${label}: ${D.date} (${D.wind.toFixed(1)} mph avg 06-17, ${D.dir}${D.front ? ', front' : ''}), ${species}`, '', `Top 10 kept: ${kept}/10`, '',
      '| # | Before | score | After | score | was # | wind side |', '|---|---|---|---|---|---|---|');
    for (let i = 0; i < 10; i++) {
      const b = o[i], a = n[i];
      lines.push(`| ${i + 1} | ${b ? `${b.name} (${b.zone})` : ''} | ${b ? Math.round(b.score) : ''} | ${a ? `${a.name} (${a.zone})` : ''} | ${a ? Math.round(a.score) : ''} | ${a ? oPos.get(a.id) : ''} | ${a && a.ws ? '+' + a.ws.toFixed(1) + ` (${a.win} ${a.wind} ${a.dir})` : ''} |`);
    }
    lines.push('');
    json[`${label}|${species}`] = { date: D.date, wind: D.wind, before: o.slice(0, 10), after: n.slice(0, 10).map((r) => ({ ...r, was: oPos.get(r.id) })) };
  }
}
await writeFile(outPath, lines.join('\n'));
await writeFile(outPath.replace(/\.md$/, '.json'), JSON.stringify(json, null, 1));
console.log(lines.join('\n'));
