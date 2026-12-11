/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
// CI run summary (moved out of ci.yml, cleanup Dec 11): collector run table, NWS front lines, candidates, shoreline,
// nearby stations. Writes to the job summary when GITHUB_STEP_SUMMARY is set, and always prints.
import { createRequire } from 'node:module';
const require = createRequire(new URL('../package.json', import.meta.url)); // './site/...' resolves from the repo root
process.chdir(new URL('..', import.meta.url).pathname);
const d = require('./site/data/latest.json');
const lines = ['### Collector run', '', 'Pulled ' + d.generatedAt + ' (start ' + d.startDate + ')', '', '| Area | Forecast | Tide station | Tide events | Water temp | Water level vs table | Pressure h | Barometer | Problems |', '|---|---|---|---|---|---|---|---|---|'];
for (const a of Object.values(d.areas)) {
  const t = a.sources.tides, w = a.sources.waterTemp, f = a.sources.forecast;
  lines.push('| ' + [a.name, f ? f.office + ', ' + f.coveredHours + ' h' : 'MISSING', t ? t.stationName + ' (' + t.station + ', ' + t.miles + ' mi)' : 'MISSING', (a.tides||[]).length, w ? w.f + ' F, ' + w.stationName + ' (' + w.miles + ' mi)' : 'MISSING', a.waterLevel ? (a.waterLevel.offsetFt >= 0 ? '+' : '') + a.waterLevel.offsetFt + ' ft, ' + a.waterLevel.stationName : 'MISSING', a.hourly ? a.hourly.filter(h => h.pressure != null).length : 0, a.barometer ? a.barometer.hPa + ' hPa, ' + a.barometer.stationName : '-', (a.problems||[]).join('; ') || '-'].join(' | ') + ' |');
}
for (const [o, f] of Object.entries(d.afd || {})) { lines.push('', '#### NWS ' + o + ' discussion ' + f.issued + ' (front lines)', ''); f.lines.forEach(l => lines.push('- ' + l)); if (!f.lines.length) lines.push('- none'); }
try { const c = require('./site/data/candidates.json'); lines.push('', 'Candidates: ' + c.candidates.length + ' (' + c.candidates.filter(x => x.depthKnown).length + ' with chart depth). Sources: ' + Object.values(c.sources).map(s => s.label + ' ' + s.features).join('; ') + '. Problems: ' + (c.problems.join('; ') || 'none') + '. Depth check: ' + JSON.stringify(c.demCheck)); const z = {}; c.candidates.forEach(x => { z[x.name.split(' ').slice(-3)[0]] = 1; }); ['shell_edge','flat_edge','channel','drain','pass'].flatMap(k => c.candidates.filter(x => x.type === k || x.id.includes('-' + k + '-')).slice(0, 5)).forEach(x => lines.push('- ' + x.name + ' | ' + x.type + ' | ' + x.depthShallowFt + '-' + x.depthDeepFt + ' ft | ' + x.basis)); } catch (e) { lines.push('', 'Candidates: MISSING ' + e.message); }
try { const sh = require('./site/data/shoreline.json'); lines.push('', 'Shoreline: ' + sh.lines.length + ' lines, ' + sh.lines.reduce((t, l) => t + l.length, 0) + ' points, ' + (require('fs').statSync('./site/data/shoreline.json').size / 1e6).toFixed(1) + ' MB, fetched ' + sh.fetched); } catch (e) { lines.push('', 'Shoreline: MISSING'); }
for (const a of Object.values(d.areas)) {
  lines.push('', '#### Stations near ' + a.name, '', '| ID | Name | mi | Tide pred | WL gauge | Temp listed |', '|---|---|---|---|---|---|');
  for (const s of a.nearbyStations.slice(0, 12)) lines.push('| ' + [s.id, s.name, s.miles, s.tidePredictions ? (s.subordinate ? 'sub' : 'yes') : '', s.waterLevel ? 'yes' : '', s.waterTempListed ? 'yes' : ''].join(' | ') + ' |');
}
if (process.env.GITHUB_STEP_SUMMARY) require('fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
console.log(lines.join('\n'));
