// Water temp gauge probe (thread "Swap estimated temps for live gauges", Dec 9 2026). Research only, no effect on the site.
// Runs in GitHub Actions (cloud sessions can't reach NOAA/USGS). Writes analysis/wt-swap/out/probe.json + PROBE.md.
// A. Every CO-OPS water temp gauge within 30 mi of each zone: latest reading and age.
// B. In-bay USGS/TWDB sondes (seasonal) vs each candidate CO-OPS gauge: hourly bias / mean abs diff, cold months apart.
// C. Other networks: NDBC, NERR (CDMO, GCOOS ERDDAP), TWDB coastal API. D. Live latest.json copy for before/after.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { milesBetween, nearestStations } from '../../collector/lib.mjs';
const OUT = new URL('./out/', import.meta.url);
await mkdir(OUT, { recursive: true });
const config = JSON.parse(await readFile(new URL('../../site/config.json', import.meta.url), 'utf8'));
const COOPS = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const UA = { 'User-Agent': 'bay-planner research (github.com/djharris2010/bay-planner)' };
const log = [];
async function get(url, type = 'json', ms = 60000) {
  for (let i = 0; i < 3; i++) {
    try {
      const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
      const r = await fetch(url, { headers: UA, signal: c.signal }); clearTimeout(t);
      const body = type === 'json' ? await r.json().catch(() => null) : await r.text();
      if (r.ok) return { status: r.status, body };
      if (r.status < 500) return { status: r.status, body };
    } catch (e) { if (i === 2) return { status: 0, error: String(e) }; }
    await new Promise((s) => setTimeout(s, 2000 * (i + 1)));
  }
  return { status: 0 };
}
const out = { generatedAt: new Date().toISOString(), zones: {}, sondes: {}, other: {} };

// A. CO-OPS
const st = (await get('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=watertemp')).body.stations
  .map((s) => ({ id: s.id, name: s.name, lat: s.lat, lng: s.lng }));
const latest = {};
async function coopsLatest(id) {
  if (latest[id] !== undefined) return latest[id];
  const r = await get(`${COOPS}?product=water_temperature&date=latest&units=english&time_zone=lst_ldt&format=json&application=bay_planner&station=${id}`);
  const d = r.body && r.body.data && r.body.data[0];
  return (latest[id] = d ? { f: +d.v, t: d.t } : null);
}
for (const a of config.areas) {
  const near = nearestStations(st, a.center, 30);
  const rows = [];
  for (const s of near) rows.push({ id: s.id, name: s.name, miles: Math.round(s.miles * 10) / 10, ...(await coopsLatest(s.id)) });
  out.zones[a.id] = { name: a.name, center: a.center, coops: rows };
}

// B. Sondes vs CO-OPS. USGS IV 15-min, Oct 2023 on. Hourly means keyed 'YYYY-MM-DDTHH' UTC.
const SONDES = {
  '08067302': ['TRIN', 'trinity'], '08067303': ['FISH', 'trinity'], '08077652': ['EAGLEP', 'lower_gb'], '08067320': ['BOLI', 'lower_gb'],
  '08077910': ['WBAY', 'west_bay'], '08117975': ['EMB', 'east_mat'], '08162675': ['TPAL', 'tres_palacios'], '08162695': ['MATA', 'mat_east'],
  '08164828': ['COX', 'lavaca'], '08041820': ['SAB1', 'sabine_north'], '08041910': ['SAB2', 'sabine_south'], '08079200': ['SURF', 'christmas']
};
const hourKey = (ms) => new Date(ms).toISOString().slice(0, 13);
const toF = (c) => c * 9 / 5 + 32;
const coopsHist = {};
async function coopsHourly(id, months) {
  coopsHist[id] = coopsHist[id] || {};
  for (const m of months) {
    if (coopsHist[id][m]) continue;
    const [y, mo] = m.split('-').map(Number); const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    const r = await get(`${COOPS}?product=water_temperature&interval=h&units=english&time_zone=gmt&format=json&application=bay_planner&station=${id}&begin_date=${y}${String(mo).padStart(2, '0')}01&end_date=${y}${String(mo).padStart(2, '0')}${last}`);
    const h = {}; for (const d of (r.body && r.body.data) || []) if (d.v !== '') h[d.t.replace(' ', 'T').slice(0, 13)] = +d.v;
    coopsHist[id][m] = h;
  }
  return Object.assign({}, ...months.map((m) => coopsHist[id][m]));
}
for (const [site, [code, zone]] of Object.entries(process.env.SKIP_SONDES ? {} : SONDES)) {
  const rec = { code, zone, site };
  const parts = [['2023-10-01', '2024-04-30'], ['2024-05-01', '2024-12-31'], ['2025-01-01', '2025-08-31'], ['2025-09-01', '2026-04-30'], ['2026-05-01', new Date().toISOString().slice(0, 10)]];
  const hr = {};
  for (const [b, e] of parts) {
    const r = await get(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${site}&parameterCd=00010&startDT=${b}&endDT=${e}`, 'json', 120000);
    const ts = r.body && r.body.value && r.body.value.timeSeries || [];
    rec.meta = rec.meta || (ts[0] && { name: ts[0].sourceInfo.siteName, lat: ts[0].sourceInfo.geoLocation.geogLocation.latitude, lng: ts[0].sourceInfo.geoLocation.geogLocation.longitude });
    for (const t of ts) for (const v of t.values[0].value) {
      const x = +v.value; if (!Number.isFinite(x) || x < -5 || x > 40) continue;
      const k = hourKey(Date.parse(v.dateTime)); (hr[k] = hr[k] || []).push(x);
    }
  }
  const hourly = Object.fromEntries(Object.entries(hr).map(([k, v]) => [k, toF(v.reduce((s, y) => s + y, 0) / v.length)]));
  const keys = Object.keys(hourly).sort();
  const months = [...new Set(keys.map((k) => k.slice(0, 7)))];
  rec.hours = keys.length; rec.first = keys[0] || null; rec.last = keys[keys.length - 1] || null; rec.months = Object.fromEntries(months.map((m) => [m, keys.filter((k) => k.startsWith(m)).length]));
  rec.compare = [];
  if (rec.meta && keys.length) {
    const cands = nearestStations(st, [rec.meta.lat, rec.meta.lng], 35);
    for (const c of cands) {
      const ch = await coopsHourly(c.id, months);
      const diffs = { all: [], cold: [] };
      for (const k of keys) if (ch[k] != null) { const d = ch[k] - hourly[k]; diffs.all.push(d); const mo = +k.slice(5, 7); if (mo >= 11 || mo <= 3) diffs.cold.push(d); }
      const stat = (a) => a.length ? { n: a.length, bias: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(2), mad: +(a.reduce((s, x) => s + Math.abs(x), 0) / a.length).toFixed(2), p90: +a.map(Math.abs).sort((x, y) => x - y)[Math.floor(a.length * 0.9)].toFixed(2) } : null;
      rec.compare.push({ id: c.id, name: c.name, miles: Math.round(c.miles * 10) / 10, all: stat(diffs.all), cold: stat(diffs.cold) });
    }
  }
  out.sondes[code] = rec;
}

// C. Other networks
const box = { s: 27.9, n: 30.2, w: -97.3, e: -93.5 };
const ndbc = await get('https://www.ndbc.noaa.gov/activestations.xml', 'text');
out.other.ndbc = { status: ndbc.status, stations: [] };
for (const m of String(ndbc.body || '').matchAll(/<station ([^>]*)>/g)) {
  const at = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  if (+at.lat > box.s && +at.lat < box.n && +at.lon > box.w && +at.lon < box.e) {
    const rt = await get(`https://www.ndbc.noaa.gov/data/realtime2/${at.id.toUpperCase()}.txt`, 'text');
    const lines = String(rt.body || '').split('\n'); const hdr = (lines[0] || '').replace('#', '').trim().split(/\s+/); const row = (lines[2] || '').trim().split(/\s+/);
    const wi = hdr.indexOf('WTMP');
    out.other.ndbc.stations.push({ id: at.id, name: at.name, owner: at.owner, type: at.type, lat: +at.lat, lng: +at.lon, rtStatus: rt.status, wtmpC: wi >= 0 ? row[wi] : null, time: row.slice(0, 5).join(' ') });
  }
}
const tries = {
  cdmo_marmbwq: 'https://cdmo.baruch.sc.edu/webservices2/requests.cfc?method=exportAllParamsDateRangeXMLNew&station_code=marmbwq&mindate=12/07/2026&maxdate=12/09/2026',
  cdmo_maraswq: 'https://cdmo.baruch.sc.edu/webservices2/requests.cfc?method=exportAllParamsDateRangeXMLNew&station_code=maraswq&mindate=12/07/2026&maxdate=12/09/2026',
  gcoos_search_mesquite: 'https://erddap.gcoos.org/erddap/search/index.json?searchFor=mesquite&page=1&itemsPerPage=50',
  gcoos_search_aransas: 'https://erddap.gcoos.org/erddap/search/index.json?searchFor=aransas&page=1&itemsPerPage=50',
  gcoos_search_matagorda: 'https://erddap.gcoos.org/erddap/search/index.json?searchFor=matagorda&page=1&itemsPerPage=50',
  gcoos_search_galveston: 'https://erddap.gcoos.org/erddap/search/index.json?searchFor=galveston%20temperature&page=1&itemsPerPage=50',
  gcoos_search_sabine: 'https://erddap.gcoos.org/erddap/search/index.json?searchFor=sabine&page=1&itemsPerPage=50',
  twdb_api: 'https://waterdatafortexas.org/coastal/api/stations',
  twdb_page: 'https://waterdatafortexas.org/coastal/sondes',
  tcoon: 'https://tidesandcurrents.noaa.gov/tcoon.html',
  lighthouse: 'https://lighthouse.tamucc.edu/overview',
  usgs_la: 'https://waterservices.usgs.gov/nwis/iv/?format=json&bBox=-93.95,29.6,-93.6,30.1&parameterCd=00010&siteStatus=active&period=P1D'
};
for (const [k, u] of Object.entries(tries)) {
  const r = await get(u, 'text');
  out.other[k] = { url: u, status: r.status, error: r.error, len: r.body ? r.body.length : 0, head: r.body ? r.body.slice(0, 4000) : null };
}

// D. live data copy (site serves it publicly)
const live = await get('https://djharris2010.github.io/bay-planner/data/latest.json', 'text');
if (live.status === 200) await writeFile(new URL('latest.json', OUT), live.body);
out.liveStatus = live.status;

await writeFile(new URL('probe.json', OUT), JSON.stringify(out, null, 1));
// Short markdown
const md = ['# Water temp gauge probe', '', `Run ${out.generatedAt}`, '', '## Sondes vs CO-OPS (F, CO-OPS minus sonde; cold = Nov-Mar)', ''];
for (const s of Object.values(out.sondes)) {
  md.push(`### ${s.code} (${s.meta ? s.meta.name : 'no data'}) zone ${s.zone}: ${s.hours} h, ${s.first} to ${s.last}`);
  md.push('| Gauge | mi | n | bias | mean abs | p90 | cold n | cold bias | cold mean abs | cold p90 |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const c of s.compare) md.push(`| ${c.name} ${c.id} | ${c.miles} | ${c.all ? c.all.n : 0} | ${c.all ? c.all.bias : ''} | ${c.all ? c.all.mad : ''} | ${c.all ? c.all.p90 : ''} | ${c.cold ? c.cold.n : 0} | ${c.cold ? c.cold.bias : ''} | ${c.cold ? c.cold.mad : ''} | ${c.cold ? c.cold.p90 : ''} |`);
  md.push('');
}
md.push('## NDBC in box', '', ...out.other.ndbc.stations.map((s) => `- ${s.id} ${s.name} (${s.owner}, ${s.type}) WTMP ${s.wtmpC} C at ${s.time}`), '');
md.push('## Other endpoints', '', ...Object.entries(out.other).filter(([k]) => k !== 'ndbc').map(([k, v]) => `- ${k}: HTTP ${v.status} ${v.len} bytes`));
await writeFile(new URL('PROBE.md', OUT), md.join('\n'));
console.log(md.join('\n'));
