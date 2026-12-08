// High-score spot alert (DJ, Dec 6): after each hourly collect on main, score the suggested spots with the page's own
// engine for the next 5 days (config alert.days). If any spot scores ALERT_MIN or more in a window on a day whose average 06:00-17:00 wind
// is within DJ's "go" limit (config boat.greenMph), open a GitHub issue assigned to the repo owner. The GitHub phone app
// pushes it. At most one alert per local day; older open alerts are closed when a new one opens. Never blocks the deploy.
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = createRequire(import.meta.url)('../site/js/engine.js');
export const ALERT_MIN = 90;          // default; DJ picked 90 (Dec 7). config alert.minScore wins
export const ALERT_SPECIES = ['trout', 'redfish']; // DJ: trout first, then reds
export const ALERT_DAYS = 5;          // default: the page's 5-day plan. config alert.days wins
export const LABEL = 'spot-alert';

export function utcOffsetH(startDate, timeZone) {
  const p = startDate.split('-').map(Number), t = Date.UTC(p[0], p[1] - 1, p[2], 12);
  const parts = {};
  new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' })
    .formatToParts(new Date(t)).forEach((x) => { parts[x.type] = Number(x.value); });
  return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour) - t) / 3600000);
}

// Best station of a suggested patch, same as the page (scoreBest in app.js).
export function scoreBest(s, c, conf, fetchFor, passMi) {
  if (!s.stations || s.stations.length < 2) return P.scoreSpot({ ...s, passMi }, c, conf, null);
  let best = null;
  s.stations.forEach((st, i) => {
    const v = { ...s, ...st, stationIdx: i }; delete v.fetchByDir;
    v.passMi = passMi; const fb = fetchFor(v); if (fb) v.fetchByDir = fb;
    const r = P.scoreSpot(v, c, conf, null);
    if (!best || r.score > best.score) best = r;
  });
  return best;
}

/* Same prep as the page: scoring config, measured fetch, and the suggested spots with zone + pass distance.
 * Shared with the forecast archive (day scores). */
export function prepareSpots({ config, data, candidates, shoreLines }) {
  const off = utcOffsetH(data.startDate, config.timeZone || 'America/Chicago');
  const boat = config.boat || P.DEFAULT_CONFIG.boat;
  const cfg = { ...P.DEFAULT_CONFIG, boat };
  const fetchCache = {};
  const fetchFor = (s) => {
    if (!shoreLines) return null;
    const k = s.lat.toFixed(5) + ',' + s.lng.toFixed(5);
    return fetchCache[k] || (fetchCache[k] = P.fetchByDir(s.lat, s.lng, shoreLines, 15));
  };
  // Same prep as the page's loadSpots(): zone = nearest area center; miles to the nearest Gulf pass; measured fetch.
  const passPts = gulfPassPoints(config, data);
  const spots = candidates.filter((s) => typeof s.lat === 'number' && typeof s.lng === 'number').map((s) => {
    const v = { origin: 'candidate', status: 'unverified', ...s, source: 'candidate' };
    let best = null, bd = Infinity;
    for (const a of config.areas) { const d = miles([v.lat, v.lng], a.center); if (d < bd) { bd = d; best = a.id; } }
    v.area = best;
    v.passMi = passPts.length ? Math.min(...passPts.map((pt) => miles([v.lat, v.lng], pt))) : null;
    const fb = fetchFor(v); if (fb) v.fetchByDir = fb;
    return v;
  });
  return { off, boat, cfg, fetchFor, spots };
}

/* Every (spot, species, day, window) at or over min on a go-wind day, best first. nowLocalH: windows that ended
 * before this local hour today are skipped. */
// The zone's days, plus one build per extra tide gauge its spots read (tide gauge per spot, DJ Dec 8).
export function zoneBuilds({ config, data, a, off, boat }) {
  const d = data.areas && data.areas[a.id];
  if (!d || !d.hourly) return null;
  const opts = { boat, fishingWindow: config.fishingWindow, startDate: data.startDate, center: a.center, utcOffsetH: off, zone: a.id, riverHigh: (data.rivers || []).some((r) => (r.zones || []).includes(a.id) && r.pct != null && r.pct >= 90), flounderRun: d.flounderRun || null, liveSalinity: d.salinity || null };
  const base = { hourly: d.hourly, past: d.past || [], waterF: d.waterF || [null] };
  const zone = P.buildDays({ ...base, tides: d.tides || [] }, opts), byKey = {};
  for (const [k, g] of Object.entries(data.tideGauges || {})) if (g.zone === a.id) byKey[k] = P.buildDays({ ...base, tides: g.tides || [] }, opts);
  // a spot's own day: its gauge's build when it has one, else the zone's
  const dayFor = (s, di) => { const t = data.spotTide && data.spotTide[s.id]; return ((t && byKey[t.key]) || zone).days[di]; };
  return { zone, dayFor };
}
export function findHits({ config, data, candidates, shoreLines, nowLocalH = 0, min = alertMin(config), days = alertDays(config) }) {
  const { off, boat, cfg, fetchFor, spots } = prepareSpots({ config, data, candidates, shoreLines });
  const hits = [];
  for (const a of config.areas) {
    const zb = zoneBuilds({ config, data, a, off, boat });
    if (!zb) continue;
    const built = zb.zone;
    const zoneSpots = spots.filter((s) => s.area === a.id);
    built.days.slice(0, days).forEach((day, di) => {
      // Go days, plus borderline days just over the go limit (DJ, Dec 8: NWS wind ran ~3 mph high, 15-18 may be fishable).
      if (!goOrBorderline(day.summary)) return;
      for (const [win, [, endH]] of Object.entries(P.WINDOWS)) {
        if (di === 0 && endH < nowLocalH) continue;
        const c0 = day.windows[win];
        if (!c0 || c0.waterF == null) continue;
        for (const s of zoneSpots) for (const sp of ALERT_SPECIES) {
          const c = zb.dayFor(s, di).windows[win];
          if (!P.fitsSpecies(s, sp, c.waterF)) continue;
          const r = scoreBest(s, c, { ...cfg, species: sp }, fetchFor, s.passMi);
          if (r.score >= min) hits.push({ id: s.id, name: s.name, zone: a.name, species: sp, day: di, date: c.month ? isoDay(data.startDate, di) : null, window: win, score: Math.round(r.score), windMph: Math.round(day.summary.windAvgMph), type: s.type, borderline: day.summary.boat !== 'go', early: di >= EARLY_LOOK_FROM_DAY });
        }
      }
    });
  }
  return hits.sort((x, y) => y.score - x.score || x.day - y.day);
}
export function goOrBorderline(summary) { return summary.boat === 'go' || (summary.boat === 'caution' && !!summary.boatBorderline); }
export const EARLY_LOOK_FROM_DAY = 3; // day index 3-4 = days 4-5 of the plan (DJ, Dec 8: keep them, label as an early look)
export function alertMin(config) { const v = config && config.alert && config.alert.minScore; return Number.isFinite(v) ? v : ALERT_MIN; }
export function alertDays(config) { const v = config && config.alert && config.alert.days; return Number.isFinite(v) ? v : ALERT_DAYS; }
function miles(a, b) {
  const R = 3958.8, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Gulf pass points, as the page's passes(): the current station named in config, else the tide station's coordinates.
function gulfPassPoints(config, data) {
  const out = [];
  for (const g of (config.gulfPasses && config.gulfPasses.list) || []) {
    let pt = null;
    if (g.current) { const cs = ((config.currents && config.currents.stations) || []).find((c) => c.id === g.current); if (cs) pt = [cs.lat, cs.lng]; }
    if (!pt && g.station && data.areas) for (const k of Object.keys(data.areas)) {
      const st = (data.areas[k].nearbyStations || []).find((x) => x.id === g.station && typeof x.lat === 'number');
      if (st) { pt = [st.lat, st.lng]; break; }
    }
    if (!pt && typeof g.lat === 'number' && typeof g.lng === 'number') pt = [g.lat, g.lng];
    if (pt) out.push(pt);
  }
  return out;
}
function isoDay(start, d) { const p = start.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2] + d)).toISOString().slice(0, 10); }

const WIN_LABEL = { dawn: '06-09', midday: '10-13', afternoon: '14-17', evening: '17-20' };
const dayLabel = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' });

// One line per spot (its best species/window), top n.
export function alertText(hits, siteUrl, n = 5, min = ALERT_MIN) {
  const seen = new Set(), top = [];
  for (const h of hits) { if (seen.has(h.id)) continue; seen.add(h.id); top.push(h); if (top.length >= n) break; }
  if (!top.length) return null;
  const t = top[0];
  const short = (nm) => nm.split(', ').slice(0, 2).join(', ');
  const title = `Bay Planner: ${t.score} at ${short(t.name)}, ${dayLabel(t.date)}${t.early ? ' (early look)' : ''} ${WIN_LABEL[t.window]} (${P.SPECIES[t.species].label.toLowerCase()})`;
  const body = [
    `Suggested spots scoring ${min}+ on a day with average 06:00-17:00 wind within your go limit, or just over it (borderline):`, '',
    '| Score | Spot | Zone | Day | Window | Species | Avg wind |', '|---|---|---|---|---|---|---|',
    ...top.map((h) => `| ${h.score} | ${h.name} | ${h.zone} | ${dayLabel(h.date)}${h.early ? ' (early look)' : ''} | ${WIN_LABEL[h.window]} | ${P.SPECIES[h.species].label} | ${h.windMph} mph${h.borderline ? ' (borderline)' : ''} |`),
    ...(top.some((h) => h.early) ? ['', 'Early look: days 4-5 of the plan; the forecast is still firming up.'] : []),
    ...(top.some((h) => h.borderline) ? ['', 'Borderline: the forecast wind is just over your go limit; NWS ran about 3 mph high in our December check.'] : []),
    '', `${hits.length} spot-window hits in all. Open the planner: ${siteUrl}`, '',
    'Suggested spots are unverified. One alert per day at most; this issue closes itself when the next alert opens.'
  ].join('\n');
  return { title, body };
}

async function gh(method, path, body) {
  const res = await fetch(`https://api.github.com${path}`, {
    method, headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'bay-planner-alert', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY, owner = process.env.GITHUB_REPOSITORY_OWNER;
  const read = async (p) => JSON.parse(await readFile(resolve(ROOT, p), 'utf8'));
  const config = await read('site/config.json'), data = await read('site/data/latest.json');
  const candidates = (await read('site/data/candidates.json')).candidates || [];
  let shoreLines = null; try { shoreLines = (await read('site/data/shoreline.json')).lines; } catch { /* exposure falls back */ }
  const tz = config.timeZone || 'America/Chicago';
  const nowLocalH = Number(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', hour: 'numeric' }).format(new Date()));
  const hits = findHits({ config, data, candidates, shoreLines, nowLocalH });
  const min = alertMin(config), days = alertDays(config);
  const msg = alertText(hits, repo ? `https://${repo.split('/')[0]}.github.io/${repo.split('/')[1]}/` : '', 5, min);
  console.log(`alert: ${hits.length} hits at ${min}+ on go-wind days${msg ? '; top: ' + msg.title : ''}`);
  // How often each threshold would fire: distinct spots and distinct days with a hit, for tuning.
  for (const t of [80, 85, 90, 95, 100]) { const h = hits.filter((x) => x.score >= t); console.log(`alert: at ${t}+: ${new Set(h.map((x) => x.id)).size} spots, ${new Set(h.map((x) => x.day)).size} of ${days} days`); }
  const on = config.alert && config.alert.enabled === true;
  if (!on) { console.log('alert: off in config (alert.enabled), not posting'); return; }
  if (!msg) return;
  if (!repo || !process.env.GH_TOKEN) { console.log('alert: no GITHUB_REPOSITORY/GH_TOKEN, not posting'); return; }
  // One per local day: any alert created since local midnight blocks another.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  const recent = await gh('GET', `/repos/${repo}/issues?labels=${LABEL}&state=all&per_page=20&sort=created&direction=desc`);
  const localDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
  if (recent.some((i) => localDay(i.created_at) === today)) { console.log('alert: already sent today'); return; }
  const made = await gh('POST', `/repos/${repo}/issues`, { title: msg.title, body: msg.body, labels: [LABEL], assignees: owner ? [owner] : [] });
  console.log(`alert: opened #${made.number}`);
  for (const i of recent.filter((x) => x.state === 'open')) await gh('PATCH', `/repos/${repo}/issues/${i.number}`, { state: 'closed', state_reason: 'completed' }).catch((e) => console.warn(e.message));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('alert: ' + e.message); });
