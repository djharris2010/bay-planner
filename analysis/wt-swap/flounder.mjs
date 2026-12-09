// Fable check on PR 100 (Dec 9): the flounder fall-run trigger reads the same gauge as the zone's water temp.
// Run date this season (from Sep 26) at the old and new gauge for Trinity and Tres Palacios. Actions only.
import { writeFile } from 'node:fs/promises';
import { dailyMeans, flounderRunStart } from '../../collector/lib.mjs';
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const rows = [];
for (const [zone, id, name] of [['trinity', '8770613', 'Morgans Point (old)'], ['trinity', '8771013', 'Eagle Point (new)'], ['tres_palacios', '8773701', "Port O'Connor (old)"], ['tres_palacios', '8773259', 'Port Lavaca (new)']]) {
  const r = await fetch(`${COOPS}?product=water_temperature&interval=h&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${id}&begin_date=20260926&end_date=20261209`);
  const j = await r.json();
  const run = flounderRunStart(dailyMeans((j.data || []).map((x) => ({ t: x.t, v: x.v }))));
  rows.push(`| ${zone} | ${name} ${id} | ${(j.data || []).length} | ${run ? `${run.date} (drop ${run.dropF} F to ${run.toF} F)` : 'none'} |`);
}
const md = ['# Flounder run date, old vs new water temp gauge (2026 season)', '', '| Zone | Gauge | hourly rows | Run start |', '|---|---|---|---|', ...rows].join('\n');
await writeFile(new URL('./out/FLOUNDER.md', import.meta.url), md); console.log(md);
