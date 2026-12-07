// Daily forecast check (DJ, Dec 7 2026): compare what the page forecast for a day, at each lead time, with what
// NOAA gauges and airport (ASOS) stations measured. Appends rows to snapshots/forecast-check/scorecard.csv and
// rewrites snapshots/forecast-check/SUMMARY.md with running totals. Runs through CHECK_UNTIL, then stops.
// Inputs: archived forecasts (collector/forecast-archive.mjs output, or full latest.json files) in --archives.
// Usage: node collector/forecast-check.mjs --archives .cache/fa [--date YYYY-MM-DD] [--out snapshots/forecast-check]
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { slimForecast } from './forecast-archive.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const IEM = 'https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py';
export const CHECK_UNTIL = '2027-01-08';
const TZ = 'America/Chicago';
const KT = 1.15078;
export const MAX_LEAD = 6;

// Truth stations per zone: an over-water NOAA gauge with a wind sensor, and the nearest coastal airport.
// Picked Dec 7 2026 from the first manual check (inland Angleton is skipped for San Luis / Christmas Bay).
export const TRUTH = {
  bolivar_east: { gauge: '8770971', asos: null },
  lower_gb: { gauge: '8771013', asos: 'GLS' },
  upper_gb: { gauge: '8770613', asos: 'HOU' },
  trinity: { gauge: '8770613', asos: null },
  west_bay: { gauge: '8771486', asos: 'GLS' },
  san_luis: { gauge: '8771972', asos: null },
  christmas: { gauge: '8771972', asos: null },
  east_mat: { gauge: '8773146', asos: 'BYY' },
  mat_east: { gauge: '8773146', asos: 'BYY' },
  mat_west: { gauge: '8773701', asos: 'PSX' },
  tres_palacios: { gauge: '8773701', asos: 'PSX' }
};

const r1 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 100) / 100);
const mean = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);
export const localDate = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));
export const localHour = (iso) => Number(new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', hour: 'numeric' }).format(new Date(iso)));
export const addDays = (ymd, n) => { const p = ymd.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + n)).toISOString().slice(0, 10); };
// Local wall-clock 'YYYY-MM-DD HH:MM' as minutes since epoch (naive, no zone), for local-time arithmetic.
export const wallMin = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16)) / 60000;
export function localWall(iso) {
  const p = {}; new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).forEach((x) => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}
export function boatCall(mph, boat) { return mph == null ? null : mph <= boat.greenMph ? 'go' : mph <= boat.amberMph ? 'caution' : 'stay'; }

/* Pick one forecast per lead for a target date. Lead 0: the last one issued that morning before 06:00. Lead n >= 1:
 * the last one issued on the local day n days before (what you would have looked at that evening). */
export function pickByLead(archives, date) {
  const out = {};
  for (const f of archives) {
    const ld = localDate(f.generatedAt);
    let lead = Math.round((Date.parse(date) - Date.parse(ld)) / 86400000);
    if (lead < 0 || lead > MAX_LEAD) continue;
    if (lead === 0 && localHour(f.generatedAt) >= 6) continue;
    if (!out[lead] || f.generatedAt > out[lead].generatedAt) out[lead] = f;
  }
  return out;
}

// Hourly bins keyed by local 'YYYY-MM-DD HH': mean of readings within 30 minutes of the hour.
export function hourlyBins(rows) {
  const b = {};
  for (const [t, v] of rows) {
    if (v == null || Number.isNaN(v)) continue;
    const m = wallMin(t) + 30, d = new Date(m * 60000).toISOString();
    const k = d.slice(0, 10) + ' ' + d.slice(11, 13);
    (b[k] = b[k] || []).push(v);
  }
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, mean(v)]));
}

/* Observed highs/lows matched to table events: 1-hour running mean of the 6-minute water level, then the max (H) or
 * min (L) within 3 hours of each predicted time. A turn at the window edge has no clear timing (timeMin null). */
export function matchTides(series, events) {
  const s = series.map(([t, v]) => [wallMin(t), v]).filter((x) => x[1] != null).sort((a, b) => a[0] - b[0]);
  const sm = s.map(([t], i) => { const w = s.slice(Math.max(0, i - 5), i + 6).map((x) => x[1]); return [t, mean(w)]; });
  const out = [];
  for (const [t, type, ft] of events) {
    const tp = wallMin(t);
    const win = sm.filter(([x]) => Math.abs(x - tp) <= 180);
    if (win.length < 30) continue;
    const ext = win.reduce((b, x) => (type === 'H' ? (x[1] > b[1] ? x : b) : (x[1] < b[1] ? x : b)));
    const dt = ext[0] - tp;
    out.push({ t, type, predFt: ft, obsFt: r2(ext[1]), timeMin: Math.abs(dt) >= 174 ? null : dt });
  }
  return out;
}

export function scoreDay({ date, archives, obs, preds }) {
  const rows = [];
  const byLead = pickByLead(archives, date);
  for (const [lead, f] of Object.entries(byLead)) {
    const boat = f.boat || { greenMph: 15, amberMph: 20 };
    const issuedMin = wallMin(localWall(f.generatedAt));
    const dayIdx = Math.round((Date.parse(date) - Date.parse(f.startDate)) / 86400000);
    for (const [zone, z] of Object.entries(f.areas)) {
      const tr = TRUTH[zone]; if (!tr) continue;
      const fcH = {};
      for (const [h, w, , air, p] of z.hourly || []) {
        const d = new Date((wallMin(f.startDate + ' 00:00') + h * 60) * 60000).toISOString();
        if (d.slice(0, 10) !== date) continue;
        fcH[+d.slice(11, 13)] = { w, air, p };
      }
      const g = obs.gauge[tr.gauge] || {}, a = tr.asos ? obs.asos[tr.asos] || {} : {};
      const k = (h) => `${date} ${String(h).padStart(2, '0')}`;
      const win = [...Array(12)].map((_, i) => i + 6);
      // 06-17 average wind over hours the forecast covered and the station reported.
      const avgPair = (src) => {
        const pr = win.filter((h) => fcH[h] && fcH[h].w != null && src[k(h)] && src[k(h)].w != null).map((h) => [fcH[h].w, src[k(h)].w]);
        return pr.length >= 9 ? [mean(pr.map((x) => x[0])), mean(pr.map((x) => x[1]))] : [null, null];
      };
      const [fcG, obG] = avgPair(g), [fcA, obA] = avgPair(a);
      const fcWind = fcG ?? fcA, obWind = obG ?? obA;
      const allH = [...Array(24).keys()];
      const airSrc = Object.keys(a).length ? a : g;
      const obsAir = allH.map((h) => airSrc[k(h)] && airSrc[k(h)].air).filter((x) => x != null);
      const fcAir = allH.map((h) => fcH[h] && fcH[h].air).filter((x) => x != null);
      const pe = allH.filter((h) => fcH[h] && fcH[h].p != null && airSrc[k(h)] && airSrc[k(h)].p != null).map((h) => fcH[h].p - airSrc[k(h)].p);
      const wtObs = obs.waterTemp[z.waterTempStation] && obs.waterTemp[z.waterTempStation][date];
      const wtFc = z.waterF ? z.waterF[Math.min(dayIdx, z.waterF.length - 1)] : null;
      // Tides at the zone's tide station if it is a gauge, else at its live water-level gauge (that gauge's own table).
      let tide = {};
      const tSt = obs.waterLevel[z.tideStation] ? z.tideStation : (z.waterLevel && obs.waterLevel[z.waterLevel.station] ? z.waterLevel.station : null);
      if (tSt) {
        const ev = (preds[tSt] || []).filter((e) => e[0].slice(0, 10) === date);
        const m = matchTides(obs.waterLevel[tSt], ev);
        const off = z.waterLevel && z.waterLevel.offsetFt != null ? z.waterLevel.offsetFt : 0;
        const fadeH = z.tideOffset && z.tideOffset.fadeHours > 0 ? z.tideOffset.fadeHours : 48;
        const adj = (e) => off * Math.max(0, Math.min(1, 1 - (wallMin(e.t) - issuedMin) / (fadeH * 60)));
        const timed = m.filter((e) => e.timeMin != null);
        tide = {
          station: tSt, n: m.length, offsetFt: z.waterLevel && z.waterLevel.offsetFt != null ? z.waterLevel.offsetFt : null,
          timeMae: timed.length ? Math.round(mean(timed.map((e) => Math.abs(e.timeMin)))) : null,
          htBias: m.length ? r2(mean(m.map((e) => e.obsFt - e.predFt))) : null,
          htMae: m.length ? r2(mean(m.map((e) => Math.abs(e.obsFt - e.predFt)))) : null,
          htMaeAdj: m.length ? r2(mean(m.map((e) => Math.abs(e.obsFt - (e.predFt + adj(e)))))) : null
        };
      }
      const day = (z.days || []).find((x) => x.d === dayIdx) || {};
      rows.push({
        date, zone, lead: +lead, issued: f.generatedAt,
        fcWind: r1(fcWind), obsWind: r1(obWind), obsWindGauge: r1(obG), obsWindAsos: r1(obA),
        windErr: fcWind != null && obWind != null ? r1(fcWind - obWind) : null,
        boatFc: day.boat || boatCall(fcWind, boat), boatObs: boatCall(obWind, boat),
        hiFc: fcAir.length ? Math.max(...fcAir) : null, hiObs: obsAir.length >= 18 ? r1(Math.max(...obsAir)) : null,
        loFc: fcAir.length ? Math.min(...fcAir) : null, loObs: obsAir.length >= 18 ? r1(Math.min(...obsAir)) : null,
        pressErr: pe.length >= 12 ? r1(mean(pe)) : null,
        waterFc: wtFc ?? null, waterObs: r1(wtObs),
        tideStation: tide.station || null, tideOffsetFt: tide.offsetFt ?? null, tideN: tide.n ?? 0, tideTimeMae: tide.timeMae ?? null,
        tideHtBias: tide.htBias ?? null, tideHtMae: tide.htMae ?? null, tideHtMaeAdj: tide.htMaeAdj ?? null,
        dayScore: day.dayScore ?? null, topSpot: day.topSpot || null
      });
    }
  }
  return rows;
}

export const COLS = ['date', 'zone', 'lead', 'issued', 'fcWind', 'obsWind', 'obsWindGauge', 'obsWindAsos', 'windErr', 'boatFc', 'boatObs',
  'hiFc', 'hiObs', 'loFc', 'loObs', 'pressErr', 'waterFc', 'waterObs', 'tideStation', 'tideOffsetFt', 'tideN', 'tideTimeMae', 'tideHtBias', 'tideHtMae', 'tideHtMaeAdj', 'dayScore', 'topSpot'];
const NUM = new Set(['lead', 'fcWind', 'obsWind', 'obsWindGauge', 'obsWindAsos', 'windErr', 'hiFc', 'hiObs', 'loFc', 'loObs', 'pressErr', 'waterFc', 'waterObs', 'tideOffsetFt', 'tideN', 'tideTimeMae', 'tideHtBias', 'tideHtMae', 'tideHtMaeAdj', 'dayScore']);
export const toCsv = (rows) => [COLS.join(','), ...rows.map((r) => COLS.map((c) => (r[c] == null ? '' : String(r[c]))).join(','))].join('\n') + '\n';
export function fromCsv(text) {
  const [head, ...lines] = text.trim().split('\n');
  if (!head) return [];
  const cols = head.split(',');
  return lines.filter(Boolean).map((l) => Object.fromEntries(l.split(',').map((v, i) => [cols[i], v === '' ? null : NUM.has(cols[i]) ? Number(v) : v])));
}

const ORDER = { go: 0, caution: 1, stay: 2 };
export function summarize(rows) {
  const f = (x, d = 1) => (x == null ? '-' : (x > 0 && d === 1 ? '+' : '') + x.toFixed(d));
  const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-');
  const dates = [...new Set(rows.map((r) => r.date))].sort();
  const L = ['# Forecast check', '', `What the page forecast vs what NOAA gauges and airports measured. ${dates.length} days (${dates[0] || '-'} to ${dates[dates.length - 1] || '-'}), ${rows.length} zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.`, '',
    'Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).', '',
    '| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const lead0 = new Map(rows.filter((r) => r.lead === 0).map((r) => [r.date + r.zone, r.dayScore]));
  for (let l = 0; l <= MAX_LEAD; l++) {
    const rs = rows.filter((r) => r.lead === l);
    if (!rs.length) continue;
    const w = rs.filter((r) => r.windErr != null), b = rs.filter((r) => r.boatFc && r.boatObs);
    const air = rs.flatMap((r) => [r.hiFc != null && r.hiObs != null ? Math.abs(r.hiFc - r.hiObs) : null, r.loFc != null && r.loObs != null ? Math.abs(r.loFc - r.loObs) : null]).filter((x) => x != null);
    const pr = rs.map((r) => r.pressErr).filter((x) => x != null), wt = rs.filter((r) => r.waterFc != null && r.waterObs != null).map((r) => r.waterFc - r.waterObs);
    const tt = rs.map((r) => r.tideTimeMae).filter((x) => x != null), tb = rs.map((r) => r.tideHtBias).filter((x) => x != null);
    const tm = rs.map((r) => r.tideHtMae).filter((x) => x != null), ta = rs.map((r) => r.tideHtMaeAdj).filter((x) => x != null);
    const ds = rs.filter((r) => r.dayScore != null && lead0.get(r.date + r.zone) != null).map((r) => Math.abs(r.dayScore - lead0.get(r.date + r.zone)));
    L.push(`| ${l} | ${rs.length} | ${f(mean(w.map((r) => r.windErr)))} mph | ${w.length ? mean(w.map((r) => Math.abs(r.windErr))).toFixed(1) : '-'} mph | ${pct(b.filter((r) => r.boatFc === r.boatObs).length, b.length)} | ${b.filter((r) => ORDER[r.boatFc] > ORDER[r.boatObs]).length} | ${b.filter((r) => ORDER[r.boatFc] < ORDER[r.boatObs]).length} | ${air.length ? mean(air).toFixed(1) + ' F' : '-'} | ${pr.length ? f(mean(pr)) + ' hPa' : '-'} | ${wt.length ? f(mean(wt)) + ' F' : '-'} | ${tt.length ? Math.round(mean(tt)) + ' min' : '-'} | ${tb.length ? f(mean(tb), 2) + ' ft' : '-'} | ${tm.length ? mean(tm).toFixed(2) + ' ft' : '-'} | ${ta.length ? mean(ta).toFixed(2) + ' ft' : '-'} | ${l === 0 ? '-' : ds.length ? mean(ds).toFixed(1) : '-'} |`);
  }
  L.push('', '## Wind bias by zone (lead 1, forecast minus measured)', '', '| Zone | Days | Bias | Miss | Boat right |', '|---|---|---|---|---|');
  for (const z of Object.keys(TRUTH)) {
    const rs = rows.filter((r) => r.zone === z && r.lead === 1 && r.windErr != null);
    if (!rs.length) continue;
    L.push(`| ${z} | ${rs.length} | ${f(mean(rs.map((r) => r.windErr)))} mph | ${mean(rs.map((r) => Math.abs(r.windErr))).toFixed(1)} mph | ${pct(rs.filter((r) => r.boatFc === r.boatObs).length, rs.length)} |`);
  }
  const recent = rows.filter((r) => r.lead === 1 && r.boatFc && r.boatObs && r.boatFc !== r.boatObs && dates.slice(-7).includes(r.date));
  L.push('', '## Boat-call misses, last 7 days (lead 1)', '');
  if (!recent.length) L.push('- none');
  for (const r of recent) L.push(`- ${r.date} ${r.zone}: forecast ${r.fcWind} mph (${r.boatFc}), measured ${r.obsWind} mph (${r.boatObs})`);
  return L.join('\n') + '\n';
}

// ---------- fetching (GitHub Actions only; NOAA and IEM are not reachable from the cloud sandbox) ----------
async function getJson(url) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'bay-planner-forecast-check' }, signal: AbortSignal.timeout(60000) });
      if (r.ok) return await r.json();
    } catch { /* retry */ }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
  return null;
}
async function coops(station, product, begin, end, extra = '') {
  const j = await getJson(`${COOPS}?product=${product}${extra}&datum=MLLW&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${station}&begin_date=${begin}&end_date=${end}`);
  return (j && (j.data || j.predictions)) || [];
}
async function asos(st, date) {
  const [y, m, d] = addDays(date, -1).split('-'), [y2, m2, d2] = addDays(date, 2).split('-');
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(`${IEM}?station=${st}&data=sknt&data=tmpf&data=mslp&year1=${y}&month1=${+m}&day1=${+d}&year2=${y2}&month2=${+m2}&day2=${+d2}&tz=America%2FChicago&format=onlycomma&latlon=no&missing=M&report_type=3`, { signal: AbortSignal.timeout(90000) });
      if (r.ok) {
        const lines = (await r.text()).trim().split('\n').slice(1);
        const num = (x) => (x === 'M' || x === '' ? null : Number(x));
        return lines.map((l) => l.split(',')).map(([, t, sk, tf, p]) => ({ t, w: num(sk) == null ? null : num(sk) * KT, air: num(tf), p: num(p) }));
      }
    } catch { /* retry */ }
  }
  return [];
}
export async function fetchObs(date, archives) {
  const b = addDays(date, -1).replaceAll('-', ''), e = addDays(date, 1).replaceAll('-', '');
  const gauges = new Set(Object.values(TRUTH).map((t) => t.gauge));
  const tideSt = new Set(), wtSt = new Set();
  for (const f of archives) for (const z of Object.values(f.areas)) {
    if (z.tideStation) tideSt.add(z.tideStation);
    if (z.waterLevel && z.waterLevel.station) tideSt.add(z.waterLevel.station);
    if (z.waterTempStation) wtSt.add(z.waterTempStation);
  }
  const obs = { gauge: {}, asos: {}, waterLevel: {}, waterTemp: {} }, preds = {};
  const binObj = (rows) => {
    const keys = {}; for (const r of rows) for (const [kk, v] of Object.entries(r)) if (kk !== 't') (keys[kk] = keys[kk] || []).push([r.t, v]);
    const bins = Object.fromEntries(Object.entries(keys).map(([kk, v]) => [kk, hourlyBins(v)]));
    const out = {}; for (const [kk, m] of Object.entries(bins)) for (const [h, v] of Object.entries(m)) (out[h] = out[h] || {})[kk] = v;
    return out;
  };
  for (const s of gauges) {
    const [w, air, p] = await Promise.all([coops(s, 'wind', b, e), coops(s, 'air_temperature', b, e), coops(s, 'air_pressure', b, e)]);
    const rows = [...w.map((x) => ({ t: x.t, w: x.s === '' ? null : Number(x.s) * KT })), ...air.map((x) => ({ t: x.t, air: x.v === '' ? null : Number(x.v) })), ...p.map((x) => ({ t: x.t, p: x.v === '' ? null : Number(x.v) }))];
    obs.gauge[s] = binObj(rows);
  }
  for (const st of new Set(Object.values(TRUTH).map((t) => t.asos).filter(Boolean))) obs.asos[st] = binObj(await asos(st, date));
  for (const s of tideSt) {
    const wl = await coops(s, 'water_level', b, e);
    if (wl.length) {
      obs.waterLevel[s] = wl.filter((x) => x.v !== '').map((x) => [x.t, Number(x.v)]);
      preds[s] = (await coops(s, 'predictions', b, e, '&interval=hilo')).map((x) => [x.t, x.type, Number(x.v)]);
    }
  }
  for (const s of wtSt) {
    const wt = await coops(s, 'water_temperature', b, e);
    const by = {}; for (const x of wt) if (x.v !== '') (by[x.t.slice(0, 10)] = by[x.t.slice(0, 10)] || []).push(Number(x.v));
    obs.waterTemp[s] = Object.fromEntries(Object.entries(by).map(([d, v]) => [d, mean(v)]));
  }
  return { obs, preds };
}

export async function loadArchives(dir, config) {
  const out = [];
  let names = [];
  try { names = (await readdir(dir, { recursive: true })).filter((n) => n.endsWith('.json')); } catch { return out; }
  for (const n of names) {
    try {
      const j = JSON.parse(await readFile(resolve(dir, n), 'utf8'));
      if (j.v === 1 && j.areas) out.push(j);
      else if (j.generatedAt && j.areas) out.push(slimForecast({ config, data: j, dayScores: false })); // full latest.json
    } catch (e) { console.warn(`forecast check: skip ${n}: ${e.message}`); }
  }
  const seen = new Set();
  return out.filter((f) => (seen.has(f.generatedAt) ? false : seen.add(f.generatedAt)));
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const today = localDate(new Date().toISOString());
  if (today > CHECK_UNTIL) { console.log(`forecast check: past ${CHECK_UNTIL}, not running`); return; }
  const date = arg('--date') || addDays(today, -1);
  const outDir = resolve(ROOT, arg('--out') || 'snapshots/forecast-check');
  const config = JSON.parse(await readFile(resolve(ROOT, 'site/config.json'), 'utf8'));
  const archives = await loadArchives(resolve(ROOT, arg('--archives') || '.cache/fa'), config);
  const picked = pickByLead(archives, date);
  console.log(`forecast check ${date}: ${archives.length} archived forecasts, leads ${Object.keys(picked).join(',') || 'none'}`);
  if (!Object.keys(picked).length) return;
  const { obs, preds } = await fetchObs(date, Object.values(picked));
  const rows = scoreDay({ date, archives, obs, preds });
  console.log(`forecast check ${date}: ${rows.length} rows, ${rows.filter((r) => r.obsWind != null).length} with measured wind, ${rows.filter((r) => r.tideN).length} with tides`);
  await mkdir(outDir, { recursive: true });
  let prev = [];
  try { prev = fromCsv(await readFile(resolve(outDir, 'scorecard.csv'), 'utf8')); } catch { /* first run */ }
  const all = [...prev.filter((r) => r.date !== date), ...rows].sort((a, b) => (a.date + a.zone + a.lead).localeCompare(b.date + b.zone + b.lead));
  await writeFile(resolve(outDir, 'scorecard.csv'), toCsv(all));
  await writeFile(resolve(outDir, 'SUMMARY.md'), summarize(all));
  console.log(summarize(all).split('\n').slice(0, 16).join('\n'));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('forecast check: ' + e.message); process.exitCode = 1; });
