// Measured conditions for each catch (DJ, Dec 8): what the NOAA gauges actually read while you fished, saved on the
// catch next to the forecast snapshot the page saved at logging time. Runs in GitHub Actions with the service key
// (SUPABASE_URL / SUPABASE_SERVICE_KEY); without the secrets it does nothing. Catches logged a day or more later are
// filled in the same way (back-fill), since the gauges keep their history.
//
// Window: from the catch's "when" (fishedAt) for hoursFished hours (1 h if not given). Stations: the NOAA CO-OPS gauges
// the hourly run already lists for the catch's zone (latest.json nearbyStations), nearest to the catch first, within
// 30 mi. Wind = mean speed, vector-mean direction and peak gust; water temp = mean; tide = water level change over the
// window (rising / falling / turning / slack). Nothing is guessed: a reading the gauges don't have stays missing.
// Logs counts only, never user ids, spots or notes.
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const KT = 1.15078, MAX_MI = 30, MAX_ROWS = 60, RETRY_H = 48;
const r1 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10);
const r2 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 100) / 100);
const mean = (a) => (a.length ? a.reduce((t, x) => t + x, 0) / a.length : null);
function miles(a, b) {
  const R = 3958.8, dLat = (b[0] - a[0]) * Math.PI / 180, dLng = (b[1] - a[1]) * Math.PI / 180;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * Math.PI / 180) * Math.cos(b[0] * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/* ---------- pure parts (tested) ---------- */
export function catchWindow(d) {
  const start = Date.parse(d.fishedAt || d.at);
  if (!Number.isFinite(start)) return null;
  const h = Math.min(12, Math.max(0.25, Number(d.hoursFished) || 1));
  return { start, end: start + h * 3600000, hours: h };
}
// Which catches need measuring now: not deleted, window over by 30 min (gauge latency), not already complete. A partial
// result is retried until RETRY_H hours after the window (late gauge uploads), then left as is.
export function needsMeasuring(row, now) {
  if (row.deleted || !row.data) return false;
  const w = catchWindow(row.data); if (!w || w.end + 30 * 60000 > now) return false;
  const m = row.data.measured;
  if (!m) return true;
  return m.missing && m.missing.length > 0 && now < w.end + RETRY_H * 3600000 && Date.parse(m.at) < now - 50 * 60000;
}
export function stationsFor(catchLL, area) {
  return ((area && area.nearbyStations) || [])
    .filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number')
    .map((s) => ({ ...s, mi: r1(miles(catchLL, [s.lat, s.lng])) }))
    .filter((s) => s.mi <= MAX_MI).sort((a, b) => a.mi - b.mi);
}
// CO-OPS wind rows { t, s (kt), d (deg), g (kt) } -> mean mph, vector-mean from-direction, peak gust mph.
export function windSummary(rows) {
  const ok = rows.filter((x) => x.s !== '' && x.s != null && !Number.isNaN(Number(x.s)));
  if (ok.length < 2) return null;
  const sp = ok.map((x) => Number(x.s) * KT);
  let sx = 0, sy = 0; ok.forEach((x) => { const v = Number(x.s), a = Number(x.d) * Math.PI / 180; if (Number.isFinite(a)) { sx += v * Math.sin(a); sy += v * Math.cos(a); } });
  const dir = (Math.round(Math.atan2(sx, sy) * 180 / Math.PI) + 360) % 360;
  const g = ok.map((x) => Number(x.g)).filter(Number.isFinite);
  return { mph: r1(mean(sp)), fromDeg: dir, gustMph: g.length ? r1(Math.max(...g) * KT) : null, n: ok.length };
}
// 6-minute water levels -> stage over the window. Turning = it rose and fell (or fell and rose) by 0.1 ft or more.
export function tideSummary(rows) {
  const v = rows.filter((x) => x.v !== '' && x.v != null).map((x) => Number(x.v)).filter(Number.isFinite);
  if (v.length < 4) return null;
  const a = v[0], b = v[v.length - 1], hi = Math.max(...v), lo = Math.min(...v), d = b - a;
  const turned = hi - Math.max(a, b) >= 0.1 || Math.min(a, b) - lo >= 0.1;
  const stage = turned ? 'turning' : d >= 0.1 ? 'rising' : d <= -0.1 ? 'falling' : 'slack';
  return { stage, changeFt: r2(d), startFt: r2(a), endFt: r2(b), n: v.length };
}
export function waterSummary(rows) {
  const v = rows.filter((x) => x.v !== '' && x.v != null).map((x) => Number(x.v)).filter(Number.isFinite);
  return v.length ? { f: r1(mean(v)), n: v.length } : null;
}

/* ---------- fetching (GitHub Actions only) ---------- */
const gmt = (ms) => { const d = new Date(ms).toISOString(); return d.slice(0, 10).replaceAll('-', '') + ' ' + d.slice(11, 16); };
async function coops(station, product, w) {
  const u = `${COOPS}?product=${product}&datum=MLLW&units=english&time_zone=gmt&format=json&application=bay_planner&station=${station}&begin_date=${encodeURIComponent(gmt(w.start))}&end_date=${encodeURIComponent(gmt(w.end))}`;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(45000) });
      if (r.ok) { const j = await r.json(); return j.data || []; }
    } catch { /* retry */ }
  }
  return [];
}
async function firstWith(list, product, w, summarize) {
  for (const s of list.slice(0, 4)) {
    const v = summarize(await coops(s.id, product, w));
    if (v) return { ...v, station: s.id, stationName: s.name || null, miles: s.mi };
  }
  return null;
}
export async function measure(d, area) {
  const w = catchWindow(d);
  const ll = typeof d.lat === 'number' ? [d.lat, d.lng] : area && area.center ? area.center : null;
  const st = ll ? stationsFor(ll, area) : [];
  const wind = await firstWith(st, 'wind', w, windSummary);
  const water = await firstWith(st.filter((s) => s.waterTempListed), 'water_temperature', w, waterSummary);
  const tide = await firstWith(st.filter((s) => s.waterLevel), 'water_level', w, tideSummary);
  const missing = [!wind && 'wind', !water && 'waterTemp', !tide && 'tide'].filter(Boolean);
  const sideVsWind = wind ? P.sideVsWind(d.sideFished, wind.fromDeg, wind.mph) : null; // windward / lee / crosswind by the measured wind
  return { at: new Date().toISOString(), from: new Date(w.start).toISOString(), hours: w.hours, wind, water, tide, sideVsWind, missing, source: 'NOAA CO-OPS gauges' };
}

async function main() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/$/, ''), key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) { console.log('measured: no SUPABASE_URL / SUPABASE_SERVICE_KEY secrets; skipped'); return; }
  const H = Object.assign({ apikey: key, 'Content-Type': 'application/json' }, /^eyJ/.test(key) ? { Authorization: `Bearer ${key}` } : {});
  let latest, rows;
  try { latest = JSON.parse(await readFile(resolve(ROOT, 'site/data/latest.json'), 'utf8')); } catch { console.log('measured: no latest.json; skipped'); return; }
  try {
    const r = await fetch(`${url}/rest/v1/results?select=user_id,id,data,deleted&deleted=eq.false`, { headers: H });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    rows = await r.json();
  } catch (e) { console.log(`measured: could not read catches (${e.message}); skipped`); return; }
  const now = Date.now(), todo = rows.filter((x) => needsMeasuring(x, now)).slice(0, MAX_ROWS);
  let done = 0, partial = 0, failed = 0;
  for (const row of todo) {
    try {
      const area = latest.areas[row.data.zone] || null;
      const m = await measure(row.data, area);
      const data = { ...row.data, measured: m };
      const r = await fetch(`${url}/rest/v1/results?user_id=eq.${encodeURIComponent(row.user_id)}&id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', headers: { ...H, Prefer: 'return=minimal' }, body: JSON.stringify({ data }) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      if (m.missing.length) partial++; else done++;
    } catch { failed++; }
  }
  console.log(`measured: ${rows.length} catches, ${todo.length} to measure: ${done} complete, ${partial} partial (retried for ${RETRY_H} h), ${failed} failed`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
