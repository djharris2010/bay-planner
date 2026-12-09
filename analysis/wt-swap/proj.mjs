// Projected water temp error by lead (DJ via coordinator, Dec 9 2026). Research only.
// Backtest of collector/lib.mjs projectWater: day 0 = gauge water reading at 06:00 local, day k = reading + 0.3 x (mean air
// day k - mean air day 0), using MEASURED air at the same gauge (a perfect air forecast, so this is the method's own
// error; the real page adds NWS air forecast error on top). Truth = measured daily mean water at the same gauge.
// Also persistence (day k = day 0 reading) and best damp factor, for comparison only. Cold months Nov-Mar, 3 winters.
// Plus TWDB coastal station list filtered to active stations in the app's box.
import { writeFile, mkdir } from 'node:fs/promises';
import { projectWater } from '../../collector/lib.mjs';
const OUT = new URL('./out/', import.meta.url); await mkdir(OUT, { recursive: true });
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const get = async (u) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u); if (r.ok) return await r.json(); } catch {} await new Promise((s) => setTimeout(s, 3000)); } return null; };
// one gauge per zone as the app reads it today (latest.json Dec 9), deduped
const GAUGES = { '8770971': 'Rollover Pass', '8771013': 'Eagle Point', '8770613': 'Morgans Point', '8771486': 'Galveston RR Bridge', '8771972': 'San Luis Pass',
  '8773146': 'Matagorda City', '8773701': "Port O'Connor", '8773259': 'Port Lavaca', '8774230': 'Aransas Wildlife Refuge', '8773037': 'Seadrift', '8770475': 'Port Arthur', '8770822': 'Texas Point' };
const MONTHS = []; for (const y of [2023, 2024, 2025]) { for (const m of [11, 12]) MONTHS.push([y, m]); for (const m of [1, 2, 3]) MONTHS.push([y + 1, m]); }
MONTHS.push([2026, 11], [2026, 12]);
const series = async (id, product) => {
  const h = {};
  for (const [y, m] of MONTHS) {
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate(), mm = String(m).padStart(2, '0');
    const j = await get(`${COOPS}?product=${product}&interval=h&units=english&time_zone=lst&format=json&application=bay_planner&station=${id}&begin_date=${y}${mm}01&end_date=${y}${mm}${last}`);
    for (const d of (j && j.data) || []) if (d.v !== '' && d.v != null) h[d.t] = +d.v; // 'YYYY-MM-DD HH:MM' LST
  }
  return h;
};
const dayMean = (h, date) => { const v = []; for (let k = 0; k < 24; k++) { const x = h[`${date} ${String(k).padStart(2, '0')}:00`]; if (x != null) v.push(x); } return v.length >= 18 ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LEADS = 7, DAMPS = [0, 0.1, 0.2, 0.3, 0.4, 0.5], STARTS = ['06', '12', '16'];
const sameHr = {}; for (const sh of STARTS) for (const ro of ['all', 'noRollover']) sameHr[sh + '|' + ro] = Array.from({ length: LEADS }, () => []);
const err = {}; DAMPS.forEach((d) => { err[d] = Array.from({ length: LEADS }, () => []); });
const perGauge = {}, worst = [];
for (const [id, name] of Object.entries(GAUGES)) {
  const W = await series(id, 'water_temperature'), A = await series(id, 'air_temperature');
  perGauge[id] = { name, waterH: Object.keys(W).length, airH: Object.keys(A).length, e: Array.from({ length: LEADS }, () => []) };
  const dates = [...new Set(Object.keys(W).map((k) => k.slice(0, 10)))].sort();
  for (const d0 of dates) {
    const w0 = W[`${d0} 06:00`]; if (w0 == null) continue;
    const hourly = []; let ok = true;
    for (let k = 0; k < LEADS; k++) { const dd = addDays(d0, k); for (let hh = 0; hh < 24; hh++) { const x = A[`${dd} ${String(hh).padStart(2, '0')}:00`]; hourly.push({ airF: x ?? null }); } if (dayMean(A, dd) == null) ok = false; }
    if (!ok) continue;
    // Fable fix (a): truth at the same clock hour on day k, for 06/12/16 starts, damp 0.3
    for (const sh of STARTS) {
      const ws = W[`${d0} ${sh}:00`]; if (ws == null) continue;
      const p = projectWater(ws, hourly, LEADS, 0.3);
      for (let k = 1; k < LEADS; k++) { const o = W[`${addDays(d0, k)} ${sh}:00`]; if (o == null) continue; sameHr[sh + '|all'][k].push(p[k] - o); if (id !== '8770971') sameHr[sh + '|noRollover'][k].push(p[k] - o); }
    }
    for (const damp of DAMPS) {
      const p = projectWater(w0, hourly, LEADS, damp);
      for (let k = 1; k < LEADS; k++) {
        const obs = dayMean(W, addDays(d0, k)); if (obs == null) continue;
        err[damp][k].push(p[k] - obs);
        if (damp === 0.3) { perGauge[id].e[k].push(p[k] - obs); if (Math.abs(p[k] - obs) >= 6) worst.push({ gauge: name, from: d0, lead: k, proj: p[k], obs: Math.round(obs * 10) / 10 }); }
      }
    }
  }
}
const st = (a) => a.length ? { n: a.length, bias: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2), mae: +(a.reduce((s, x) => s + Math.abs(x), 0) / a.length).toFixed(2), p90: +a.map(Math.abs).sort((x, y) => x - y)[Math.floor(a.length * 0.9)].toFixed(1), over3: +(a.filter((x) => Math.abs(x) >= 3).length / a.length * 100).toFixed(0) } : null;
const res = { sameHour: Object.fromEntries(Object.entries(sameHr).map(([k, v]) => [k, v.map(st)])), damps: Object.fromEntries(DAMPS.map((d) => [d, err[d].map(st)])), perGauge: Object.fromEntries(Object.entries(perGauge).map(([k, v]) => [k, { name: v.name, waterH: v.waterH, airH: v.airH, lead: v.e.map(st) }])), worstCount: worst.length, worst: worst.slice(0, 60) };
// TWDB coastal station list
const tw = await get('https://waterdatafortexas.org/coastal/api/stations');
res.twdb = (tw || []).filter((s) => s.coordinates && s.coordinates[1] > 27.9 && s.coordinates[1] < 30.2 && s.coordinates[0] > -97.3 && s.coordinates[0] < -93.5 && (!s.stationstatus || s.stationstatus.name !== 'retired'))
  .map((s) => ({ code: s.station_code, desc: s.description, status: s.stationstatus && s.stationstatus.name, agency: s.agency && s.agency.abbreviation, bay: s.bay, lat: s.coordinates[1], lng: s.coordinates[0], max: s.max_date }));
await writeFile(new URL('proj.json', OUT), JSON.stringify(res, null, 1));
const md = ['# Projected water temp: error by lead (backtest)', '', 'Method error only: measured air stands in for the NWS forecast. Error = projected minus measured daily mean water, F. Cold months Nov-Mar 2023-26 + Nov-Dec 2026.', '',
  '| Lead (days) | ' + DAMPS.map((d) => `damp ${d} MAE / bias / p90 / % off 3F+`).join(' | ') + ' |', '|---|' + DAMPS.map(() => '---').join('|') + '|'];
for (let k = 1; k < LEADS; k++) md.push(`| ${k} | ` + DAMPS.map((d) => { const s = res.damps[d][k]; return s ? `${s.mae} / ${s.bias} / ${s.p90} / ${s.over3}% (n ${s.n})` : ''; }).join(' | ') + ' |');
md.push('', '## Same-hour truth (Fable fix a), damp 0.3: MAE / bias / % off 3F+', '', '| Lead | ' + Object.keys(res.sameHour).join(' | ') + ' |', '|---|' + Object.keys(res.sameHour).map(() => '---').join('|') + '|');
for (let k = 1; k < LEADS; k++) md.push(`| ${k} | ` + Object.values(res.sameHour).map((a) => a[k] ? `${a[k].mae} / ${a[k].bias} / ${a[k].over3}%` : '').join(' | ') + ' |');
md.push('', '## Per gauge, damp 0.3 (live setting), MAE by lead 1-6', '', '| Gauge | water h | air h | ' + [1, 2, 3, 4, 5, 6].map((k) => 'L' + k).join(' | ') + ' |', '|---|---|---|' + '---|'.repeat(6));
for (const g of Object.values(res.perGauge)) md.push(`| ${g.name} | ${g.waterH} | ${g.airH} | ` + [1, 2, 3, 4, 5, 6].map((k) => g.lead[k] ? g.lead[k].mae : '').join(' | ') + ' |');
md.push('', `Misses of 6 F or more at damp 0.3: ${worst.length}`, '', '## TWDB coastal stations not retired, in box', '', ...res.twdb.map((s) => `- ${s.code} ${s.desc} (${s.agency}, ${s.status}) ${s.bay} last ${s.max}`));
await writeFile(new URL('PROJ.md', OUT), md.join('\n'));
console.log(md.join('\n'));
