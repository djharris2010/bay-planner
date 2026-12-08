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
const latestDate = Object.keys(byDate).sort().pop();
const isoAdd = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
for (const [date, data] of Object.entries(byDate).sort()) {
  const prep = prepareSpots({ config, data, candidates, shoreLines });
  const zones = [];
  for (const a of config.areas) {
    const d = data.areas[a.id]; if (!d || !d.hourly) continue;
    const built = NEW.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] },
      { boat: prep.boat, fishingWindow: config.fishingWindow, startDate: data.startDate, center: a.center, utcOffsetH: prep.off, zone: a.id, riverHigh: false, flounderRun: d.flounderRun || null });
    built.days.forEach((day, di) => { (zones[di] = zones[di] || []).push({ a, day }); });
  }
  zones.forEach((zs, di) => {
    if (!zs || !zs.length || (di > 0 && date !== latestDate)) return; // archived day 0s, plus the newest copy's forecast days
    const wind = zs.reduce((s, z) => s + z.day.summary.windAvgMph, 0) / zs.length;
    const front = zs.some((z) => z.day.summary.frontToday);
    const d = isoAdd(date, di);
    if (di > 0 && days.some((x) => x.date === d)) return;
    days.push({ date: d, lead: di, data, prep, zones: zs, wind, front, dir: NEW.dirName(zs[0].day.summary.windFromDeg), gen: data.generatedAt });
  });
}
const lines = ['# Fish the wind: top 10 before vs after', '', 'Days available (lead 0 = archived, else forecast from the newest copy): ' + days.map((d) => `${d.date} L${d.lead} ${d.wind.toFixed(1)} mph ${d.dir}${d.front ? ' FRONT' : ''}`).join('; '), ''];
// Archived (lead 0) first; a forecast day only when no archived day fits. Calmest, closest to 12.5 mph, a front day.
const pref = (list, key) => list.slice().sort((a, b) => (a.lead > 0) - (b.lead > 0) || key(a) - key(b));
const used = new Set();
const take = (d) => { if (d) used.add(d.date); return d; };
const calm = take(pref(days.filter((d) => !d.front && d.wind < 8), (d) => d.wind)[0] || pref(days.filter((d) => !d.front), (d) => d.wind)[0]);
const front = take(pref(days.filter((d) => d.front && !used.has(d.date)), (d) => d.lead)[0]);
const mid = take(pref(days.filter((d) => !used.has(d.date) && !d.front), (d) => Math.abs(d.wind - 12.5))[0]);
const chosen = [['Calm', calm], ['10-15 mph', mid], ['Front day', front]];
const json = {};
for (const [label, D] of chosen) {
  if (!D) { lines.push(`## ${label}: no archived day found`, ''); continue; }
  for (const species of ['trout', 'redfish']) {
    const rank = (E, extra = {}) => {
      const rows = [];
      for (const { a, day } of D.zones) for (const s of D.prep.spots.filter((x) => x.area === a.id)) {
        let best = null;
        for (const win of Object.keys(NEW.WINDOWS)) {
          const c = day.windows[win]; if (!c || c.waterF == null || !E.fitsSpecies(s, species, c.waterF)) continue;
          const r = scoreBest(E, s, c, { ...D.prep.cfg, species, ...extra }, D.prep.fetchFor);
          if (!best || r.score > best.score) best = { score: r.score, win, ws: r.parts.windside ? r.parts.windside.points : 0, wind: Math.round(c.windMph), dir: NEW.dirName(c.windFromDeg) };
        }
        if (best) rows.push({ id: s.id, name: s.name || s.id, zone: a.name, type: s.type, ...best });
      }
      return rows.sort((x, y) => y.score - x.score);
    };
    const o = rank(OLD), n = rank(NEW), sh = rank(NEW, { windsideMaxPoints: 0 });
    const keptSh = sh.slice(0, 10).filter((r) => o.findIndex((q) => q.id === r.id) < 10 && o.findIndex((q) => q.id === r.id) >= 0).length;
    const oPos = new Map(o.map((r, i) => [r.id, i + 1])), nPos = new Map(n.map((r, i) => [r.id, i + 1]));
    const kept = n.slice(0, 10).filter((r) => oPos.get(r.id) <= 10).length;
    lines.push(`## ${label}: ${D.date}${D.lead ? ' (forecast, ' + D.lead + ' d ahead)' : ' (archived)'} (${D.wind.toFixed(1)} mph avg 06-17, ${D.dir}${D.front ? ', front' : ''}), ${species}`, '', `Top 10 kept: ${kept}/10 with the +5 wind side; ${keptSh}/10 with the shelter change only`, '',
      '| # | Before | score | After (+5 wind side) | score | was # | wind side | Shelter change only | score |', '|---|---|---|---|---|---|---|---|---|');
    for (let i = 0; i < 10; i++) {
      const b = o[i], a = n[i];
      lines.push(`| ${i + 1} | ${b ? `${b.name} (${b.zone})` : ''} | ${b ? Math.round(b.score) : ''} | ${a ? `${a.name} (${a.zone})` : ''} | ${a ? Math.round(a.score) : ''} | ${a ? oPos.get(a.id) : ''} | ${a && a.ws ? '+' + a.ws.toFixed(1) + ` (${a.win} ${a.wind} ${a.dir})` : ''} | ${sh[i] ? `${sh[i].name} (${sh[i].zone})` : ''} | ${sh[i] ? Math.round(sh[i].score) : ''} |`);
    }
    lines.push('');
    json[`${label}|${species}`] = { date: D.date, wind: D.wind, before: o.slice(0, 10), after: n.slice(0, 10).map((r) => ({ ...r, was: oPos.get(r.id) })) };
  }
}
await writeFile(outPath, lines.join('\n'));
await writeFile(outPath.replace(/\.md$/, '.json'), JSON.stringify(json, null, 1));
console.log(lines.join('\n'));
