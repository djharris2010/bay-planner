// Pure helpers for the collector. No network here, so they can be tested offline.

export const TZ = 'America/Chicago';

/* ---------- Time ---------- */

// Local calendar date (YYYY-MM-DD) in the planner's time zone.
export function localDate(ms, tz = TZ) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms));
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

// UTC offset of the time zone at an instant, in minutes (Chicago: -360 in winter, -300 in summer).
export function tzOffsetMin(ms, tz = TZ) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(ms))
    .find((x) => x.type === 'timeZoneName').value; // "GMT-06:00"
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(s);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
}

// Epoch ms of local midnight that starts the given local date.
export function localMidnightMs(dateStr, tz = TZ) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d);
  // Offset at that midnight (try twice in case the guess sits on the other side of a DST change).
  let off = tzOffsetMin(guess, tz);
  off = tzOffsetMin(guess - off * 60000, tz);
  return guess - off * 60000;
}

// "2026-12-05 03:12" local wall time -> hours after local midnight of startDate.
// Uses wall-clock arithmetic, so a DST change inside the week shifts later times by an hour (noted in README).
export function localStampToH(stamp, startDate) {
  const [date, time] = stamp.trim().split(/[ T]/);
  const [y, mo, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const [sy, smo, sd] = startDate.split('-').map(Number);
  const days = (Date.UTC(y, mo - 1, d) - Date.UTC(sy, smo - 1, sd)) / 86400000;
  return days * 24 + hh + mm / 60;
}

// ISO 8601 duration ("PT1H", "P1DT6H", "PT30M") -> hours.
export function durationHours(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(iso);
  if (!m) return 1;
  return Number(m[1] || 0) * 24 + Number(m[2] || 0) + Number(m[3] || 0) / 60;
}

/* ---------- Geo ---------- */

export function milesBetween(a, b) {
  const R = 3958.8, rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// stations: [{id, name, lat, lng}] -> nearest first, with miles, within maxMi.
export function nearestStations(stations, center, maxMi = 30) {
  return stations
    .filter((s) => Number.isFinite(+s.lat) && Number.isFinite(+s.lng))
    .map((s) => ({ id: String(s.id), name: s.name, lat: +s.lat, lng: +s.lng, type: s.type, miles: milesBetween(center, [+s.lat, +s.lng]) }))
    .filter((s) => s.miles <= maxMi)
    .sort((a, b) => a.miles - b.miles);
}

/* ---------- NWS gridpoint data ---------- */

const UNIT = {
  'wmoUnit:km_h-1': (v) => v * 0.621371,
  'wmoUnit:m_s-1': (v) => v * 2.23694,
  'wmoUnit:degC': (v) => (v * 9) / 5 + 32,
  'wmoUnit:degF': (v) => v,
  'wmoUnit:mm': (v) => v / 25.4,
  'wmoUnit:percent': (v) => v,
  'wmoUnit:degree_(angle)': (v) => v,
  'wmoUnit:Pa': (v) => v / 100
};

// Expand one NWS grid layer ({uom, values:[{validTime:"start/duration", value}]}) onto an hourly array.
// mode 'hold' repeats the value over its interval; 'split' divides an amount (rain) across the interval's hours.
export function expandLayer(layer, startMs, nHours, mode = 'hold') {
  const out = new Array(nHours).fill(null);
  if (!layer || !Array.isArray(layer.values)) return out;
  const conv = UNIT[layer.uom] || ((v) => v);
  for (const { validTime, value } of layer.values) {
    if (value == null) continue;
    const [start, dur] = validTime.split('/');
    const h0 = (Date.parse(start) - startMs) / 3600000;
    const len = Math.max(1, Math.round(durationHours(dur)));
    const v = conv(value);
    for (let k = 0; k < len; k++) {
      const h = Math.round(h0) + k;
      if (h >= 0 && h < nHours) out[h] = mode === 'split' ? v / len : v;
    }
  }
  return out;
}

// Fill gaps: carry the nearest known value. Returns {values, filled} (filled = hours that were not in the source).
export function fillGaps(arr) {
  const vals = arr.slice();
  let filled = 0;
  const first = vals.findIndex((v) => v != null);
  if (first < 0) return { values: vals, filled: vals.length, empty: true };
  for (let i = 0; i < vals.length; i++) {
    if (vals[i] == null) {
      filled++;
      vals[i] = i < first ? vals[first] : vals[i - 1];
    }
  }
  return { values: vals, filled, empty: false };
}

// Turn NWS gridpoint properties into the engine's hourly contract plus daily rain.
export function nwsToHourly(props, startMs, nHours = 168) {
  const wind = expandLayer(props.windSpeed, startMs, nHours);
  const gust = expandLayer(props.windGust, startMs, nHours);
  const dir = expandLayer(props.windDirection, startMs, nHours);
  const temp = expandLayer(props.temperature, startMs, nHours);
  const sky = expandLayer(props.skyCover, startMs, nHours);
  const pop = expandLayer(props.probabilityOfPrecipitation, startMs, nHours);
  const qpf = expandLayer(props.quantitativePrecipitation, startMs, nHours, 'split');
  const covered = wind.filter((v) => v != null).length;
  const lastKnown = wind.reduce((acc, v, i) => (v != null ? i : acc), -1);
  const W = fillGaps(wind), D = fillGaps(dir), T = fillGaps(temp), S = fillGaps(sky);
  const hourly = [];
  for (let h = 0; h < nHours; h++) {
    hourly.push({
      h,
      windMph: round1(W.values[h]),
      gustMph: gust[h] == null ? null : round1(gust[h]),
      windFrom: round1(D.values[h]),
      airF: round1(T.values[h]),
      cloud: S.values[h] == null ? 0.5 : round2(S.values[h] / 100),
      pressure: null, // not in NWS gridded data; engine treats as steady
      known: wind[h] != null
    });
  }
  const nDays = Math.floor(nHours / 24);
  const rain = [];
  for (let d = 0; d < nDays; d++) {
    const p = pop.slice(d * 24, d * 24 + 24).filter((v) => v != null);
    const q = qpf.slice(d * 24, d * 24 + 24).filter((v) => v != null);
    rain.push({ pct: p.length ? Math.round(Math.max(...p)) : null, inches: q.length ? round2(q.reduce((s, v) => s + v, 0)) : null });
  }
  return { hourly, rain, coveredHours: covered, lastKnownHour: lastKnown, updateTime: props.updateTime || null };
}

/* ---------- NOAA CO-OPS ---------- */

// predictions (interval=hilo, time_zone=lst_ldt) -> [{h, type, ft, t}]
export function coopsHilo(predictions, startDate) {
  return (predictions || [])
    .map((p) => ({ h: round2(localStampToH(p.t, startDate)), type: p.type === 'H' ? 'H' : 'L', ft: round2(Number(p.v)), t: p.t }))
    .filter((e) => Number.isFinite(e.ft))
    .sort((a, b) => a.h - b.h);
}

/* ---------- Water temperature ---------- */

// Gauges to try for a zone's water temperature, in order (DJ, Dec 9): the zone's pinned gauge(s) first
// (config waterTempStation, a station id or a list), then the nearest gauges with a water temp or water level feed,
// so a pinned gauge that is down or stale falls back to the nearest one that reports. n caps the nearest list.
export function waterTempTryIds(area, nearbyStations, n = 6) {
  const pin = area && area.waterTempStation;
  const pinned = (Array.isArray(pin) ? pin : pin ? [pin] : []).map(String);
  const near = (nearbyStations || []).filter((s) => s.waterTempListed || s.waterLevel).slice(0, n).map((s) => String(s.id));
  return { ids: [...new Set([...pinned, ...near])], pinned };
}

// Day 0 is the gauge reading. Later days are projected from the air temperature trend and labeled as estimates.
// Water follows the change in daily mean air temperature at a damped rate (0.3); the 0.3 is a GUESS for DJ to tune.
export function projectWater(measuredF, hourly, nDays = 7, damp = 0.3) {
  if (measuredF == null) return null;
  const dayMean = (d) => {
    const xs = hourly.slice(d * 24, d * 24 + 24).map((x) => x.airF).filter((v) => v != null);
    return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
  };
  const base = dayMean(0);
  const out = [];
  for (let d = 0; d < nDays; d++) {
    const m = dayMean(d);
    out.push(d === 0 || base == null || m == null ? measuredF : round1(Math.min(90, Math.max(40, measuredF + damp * (m - base)))));
  }
  return out;
}

export const round1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
export const round2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

/* ---------- Boat ramps (ArcGIS query, f=json, outSR=4326) ---------- */
export function parseRamps(features) {
  const pick = (a, keys) => { for (const k of keys) { const v = a[k] ?? a[k.toLowerCase()] ?? a[k.toUpperCase()]; if (v != null && String(v).trim()) return String(v).trim(); } return null; };
  return (features || [])
    .filter((f) => f.geometry && Number.isFinite(f.geometry.x) && Number.isFinite(f.geometry.y))
    .map((f) => {
      const a = f.attributes || {};
      return {
        name: pick(a, ['AccessTypeDescription', 'name', 'RampName', 'Site_Name']) || 'Public ramp',
        note: pick(a, ['AccessType', 'descriptio', 'description', 'services']),
        address: pick(a, ['address']),
        lat: Math.round(f.geometry.y * 1e5) / 1e5,
        lng: Math.round(f.geometry.x * 1e5) / 1e5
      };
    });
}

/* ---------- Live water level vs prediction (CO-OPS, same gauge, MLLW) ---------- */
// obs: [{t, v}], pred: [{t, v}] (6-minute, same time zone). Offset = mean(obs - pred) over the last `n` matched points.
export function waterLevelOffset(obs, pred, n = 10) {
  const P = new Map((pred || []).map((p) => [p.t, Number(p.v)]));
  const pairs = (obs || []).filter((o) => o.v !== '' && Number.isFinite(Number(o.v)) && P.has(o.t)).map((o) => ({ t: o.t, o: Number(o.v), p: P.get(o.t) }));
  if (!pairs.length) return null;
  const last = pairs.slice(-n);
  const off = last.reduce((s, x) => s + (x.o - x.p), 0) / last.length;
  const end = last[last.length - 1];
  return { t: end.t, observedFt: round2(end.o), predictedFt: round2(end.p), offsetFt: round2(off), points: last.length };
}

/* Tide table + measured offset (DJ, Dec 7 2026). The live gap between measured water and the table (wind setup or
 * blow-out) is added to each high/low, full strength up to the time it was measured, then fading linearly to zero over
 * fadeHours (a front or wind shift usually resets it). Keeps the table value as ftTable. tides: [{h, type, ft, t}]. */
export function applyTideOffset(tides, offsetFt, atH, fadeHours = 48) {
  if (!Array.isArray(tides) || !Number.isFinite(offsetFt) || !Number.isFinite(atH) || !(fadeHours > 0)) return tides;
  return tides.map((e) => {
    const w = Math.max(0, Math.min(1, 1 - Math.max(0, e.h - atH) / fadeHours));
    const add = round2(offsetFt * w);
    return { ...e, ftTable: e.ft, offsetFt: add, ft: round2(e.ft + add) };
  });
}

/* ---------- Open-Meteo hourly pressure (hPa) onto the engine's hour grid ---------- */
// om: one location's response with hourly.time (unix s) and hourly.pressure_msl.
export function pressureToHourly(om, startMs, nHours) {
  const out = new Array(nHours).fill(null);
  if (!om || !om.hourly || !om.hourly.time) return out;
  om.hourly.time.forEach((ts, i) => {
    const h = Math.round((ts * 1000 - startMs) / 3600000);
    const v = om.hourly.pressure_msl[i];
    if (h >= 0 && h < nHours && v != null) out[h] = round1(v);
  });
  return out;
}

/* ---------- Open-Meteo past hours (front detection) ----------
 * om: one location's response with hourly time (unix s), temperature_2m (F), wind_speed_10m (mph), wind_direction_10m,
 * cloud_cover (%), pressure_msl. Returns rows on the engine's hour grid, keyed by hour from startMs (negative = before
 * local midnight of day 0), for hours >= -hoursBack and < untilH. */
export function openMeteoRows(om, startMs, hoursBack, untilH) {
  const rows = new Map();
  const H = om && om.hourly;
  if (!H || !H.time) return rows;
  H.time.forEach((ts, i) => {
    const h = Math.round((ts * 1000 - startMs) / 3600000);
    if (h < -hoursBack || h >= untilH) return;
    const w = H.wind_speed_10m && H.wind_speed_10m[i], dir = H.wind_direction_10m && H.wind_direction_10m[i], t = H.temperature_2m && H.temperature_2m[i];
    if (w == null || dir == null || t == null) return;
    const c = H.cloud_cover && H.cloud_cover[i], p = H.pressure_msl && H.pressure_msl[i];
    rows.set(h, { h, windMph: round1(w), gustMph: null, windFrom: round1(dir), airF: round1(t), cloud: c == null ? 0.5 : round2(c / 100), pressure: p == null ? null : round1(p), known: true, past: true });
  });
  return rows;
}

/* ---------- NWS Area Forecast Discussion: lines about fronts ---------- */
export function frontLines(text, max = 4) {
  if (!text) return [];
  // Keep the forecast sections only: drop the product header (before the first ".SECTION..." line), the aviation
  // and watches/warnings sections, "&&"/"$$" separators and section titles, and split bullets as sentences.
  const sections = text.replace(/\r/g, '').split(/\n(?=\.[A-Z][A-Z /&]*\.\.\.)/).slice(1)
    .filter((sec) => !/^\.(AVIATION|[A-Z]{3} WATCHES)/.test(sec));
  const body = sections.map((sec) => sec.replace(/^\.[A-Z][A-Z /&]*\.\.\.(.*?\.\.\.)?/, '').replace(/^(&&|\$\$|Issued at .*|\(.*\))\s*$/gm, '')).join('\n\n');
  const flat = body.replace(/\n\s*-\s+/g, '\n\n').replace(/([^.!?\s])\s*\n\s*\n/g, '$1.\n\n').replace(/\n\s*\n/g, ' ').replace(/\n(?=\S)/g, ' ').replace(/\s+/g, ' ');
  const sentences = flat.split(/(?<=[.!?])\s+(?=[A-Z])/);
  return sentences.filter((s) => /\bfronts?\b|\bfrontal\b|\bnortherly winds?\b|\bnorther\b/i.test(s))
    .map((s) => s.replace(/^[.\s]+/, '').trim()).filter((s) => s.length > 20)
    .slice(0, max).map((s) => (s.length > 320 ? s.slice(0, 317) + '...' : s));
}

/* ---------- Shoreline (OSM natural=coastline via Overpass) ---------- */
// Douglas-Peucker on [lat, lng] pairs (degrees; fine at bay scale).
export function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const sq = (a, b, p) => {
    const dx = b[1] - a[1], dy = b[0] - a[0];
    if (!dx && !dy) return (p[1] - a[1]) ** 2 + (p[0] - a[0]) ** 2;
    const t = Math.max(0, Math.min(1, ((p[1] - a[1]) * dx + (p[0] - a[0]) * dy) / (dx * dx + dy * dy)));
    return (p[1] - (a[1] + t * dx)) ** 2 + (p[0] - (a[0] + t * dy)) ** 2;
  };
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop(); let md = 0, mi = -1;
    for (let k = i + 1; k < j; k++) { const d = sq(pts[i], pts[j], pts[k]); if (d > md) { md = d; mi = k; } }
    if (md > tol * tol) { keep[mi] = 1; stack.push([i, mi], [mi, j]); }
  }
  return pts.filter((_, k) => keep[k]);
}
export function overpassToLines(json, tol = 0.0003) {
  return (json.elements || []).filter((e) => e.type === 'way' && e.geometry && e.geometry.length > 1)
    .map((e) => simplify(e.geometry.map((g) => [round4(g.lat), round4(g.lon)]), tol))
    .filter((l) => l.length > 1);
}
const round4 = (v) => Math.round(v * 1e4) / 1e4;

/* ---------- Polygon helpers for the spot generator (rings are [[lat, lng], ...]) ---------- */
// Planar area in m^2 (equirectangular at the ring's latitude; fine for reef-size polygons).
// The ring wound clockwise (north up), so walking its points keeps the inside on the right. The map's glow uses this
// to tell which way each stretch of a reef or grass outline faces (shape.in = 'R').
export function clockwiseRing(ring) {
  if (!ring || ring.length < 3) return ring;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += ring[j][1] * ring[i][0] - ring[i][1] * ring[j][0];
  return a > 0 ? ring.slice().reverse() : ring;
}
export function ringArea(ring) {
  if (!ring || ring.length < 3) return 0;
  const lat0 = ring[0][0] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][1] * kx) * (ring[i][0] * ky) - (ring[i][1] * kx) * (ring[j][0] * ky);
  return Math.abs(a / 2);
}
export function ringCentroid(ring) {
  const n = ring.length;
  return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n];
}
export function pointInRing([lat, lng], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// Single-link clustering of polygons by centroid distance (miles).
export function clusterPolys(rings, mi) {
  const cs = rings.map(ringCentroid), parent = rings.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) {
    if (Math.abs(cs[i][0] - cs[j][0]) > mi / 60 || Math.abs(cs[i][1] - cs[j][1]) > mi / 50) continue;
    if (milesBetween(cs[i], cs[j]) <= mi) parent[find(i)] = find(j);
  }
  const g = {};
  rings.forEach((r, i) => { (g[find(i)] = g[find(i)] || []).push(r); });
  return Object.values(g);
}

// Keep a candidate only if it is at least `mi` from every kept one. Returns true when kept would accept it.
export function thinBySpacing(kept, c, mi) {
  return kept.every((k) => milesBetween([k.lat, k.lng], [c.lat, c.lng]) >= mi);
}
// 16-point compass direction from a to b.
export function bearingName(a, b) {
  const r = Math.PI / 180, y = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
  const x = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
  const deg = (Math.atan2(y, x) / r + 360) % 360;
  return ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(deg / 22.5) % 16];
}

// ---- Flounder structure helpers (drains, channels, passes) ----
// ENC Seabed NATSUR text ("mud", "clay,mud", "sand,shells") -> planner bottom class. First listed material wins.
export function seabedBottom(natsur) {
  const first = String(natsur || '').toLowerCase().split(/[,;]/).map((x) => x.trim()).filter(Boolean)[0] || '';
  if (/mud|clay|silt|ooze/.test(first)) return 'mud';
  if (/sand/.test(first)) return 'sand';
  if (/shell/.test(first)) return 'shell';
  if (/weed|grass/.test(first)) return 'grass';
  return first ? 'mixed' : null;
}
// Grid index of shoreline vertices (0.01 degree cells) for fast nearest-shore lookups.
export function shoreIndex(lines) {
  const g = new Map(), key = (a, b) => `${Math.floor(a * 100)},${Math.floor(b * 100)}`;
  for (const l of lines) for (const p of l) { const k = key(p[0], p[1]); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  return { g, key };
}
export function distToShoreMi(idx, lat, lng) {
  let best = Infinity; const cy = Math.floor(lat * 100), cx = Math.floor(lng * 100);
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    for (const p of idx.g.get(`${cy + dy},${cx + dx}`) || []) { const d = milesBetween([lat, lng], p); if (d < best) best = d; }
  }
  return best; // Infinity when no shoreline within ~0.6 mi
}
// Waterway ends that touch the bay shoreline: Overpass ways (out geom) -> [{lat,lng,name,kind}], one per way.
export function waterwayMouths(ways, idx, maxMi = 0.1) {
  const out = [];
  for (const w of ways || []) {
    const g = w.geometry || []; if (g.length < 2) continue;
    const ends = [g[0], g[g.length - 1]].map((p) => ({ lat: p.lat, lng: p.lon, d: distToShoreMi(idx, p.lat, p.lon) })).sort((a, b) => a.d - b.d);
    if (ends[0].d <= maxMi) out.push({ lat: ends[0].lat, lng: ends[0].lng, name: (w.tags && w.tags.name) || null, kind: (w.tags && w.tags.waterway) || 'stream', geom: g.map((p) => [p.lat, p.lon]) });
  }
  return out;
}

// ---- River flow ----
// Where today's discharge sits among the past year's daily means (0-100), and the change vs 7 days ago.
export function flowStats(dailyMeans, nowCfs, weekAgoCfs) {
  const v = (dailyMeans || []).filter((x) => isFinite(x));
  if (!isFinite(nowCfs)) return null;
  const pct = v.length >= 30 ? Math.round((100 * v.filter((x) => x <= nowCfs).length) / v.length) : null;
  const change = isFinite(weekAgoCfs) && weekAgoCfs > 0 ? nowCfs / weekAgoCfs : null;
  const trend = change == null ? null : change >= 1.5 ? 'rising fast' : change >= 1.15 ? 'rising' : change <= 0.67 ? 'falling fast' : change <= 0.87 ? 'falling' : 'steady';
  return { pct, change: change == null ? null : Math.round(change * 100) / 100, trend, days: v.length };
}

// ---- Pass currents ----
// CO-OPS currents_predictions (MAX_SLACK) -> [{h, type: 'flood'|'ebb'|'slack', kt}] on the planner's hour axis.
export function currentEvents(cp, startDate) {
  return (cp || []).map((e) => ({ h: Math.round(localStampToH(e.Time, startDate) * 100) / 100, type: String(e.Type).toLowerCase(), kt: Math.round(Number(e.Velocity_Major) * 10) / 10 }))
    .filter((e) => isFinite(e.h) && isFinite(e.kt) && /^(flood|ebb|slack)$/.test(e.type));
}

// ---- Flounder fall run trigger (research Q7, refining P1) ----
// Daily means from CO-OPS hourly water temperature [{t:'YYYY-MM-DD HH:MM', v}], then the first day on or after
// Oct 1 whose mean is 7 F or more below the warmest daily mean of the 4 days before it (a front's water drop).
export function dailyMeans(rows) {
  const by = {};
  for (const r of rows || []) { const v = Number(r.v); if (!isFinite(v)) continue; const d = String(r.t).slice(0, 10); (by[d] = by[d] || []).push(v); }
  return Object.keys(by).sort().map((d) => ({ d, f: Math.round((by[d].reduce((s, x) => s + x, 0) / by[d].length) * 10) / 10 }));
}
export function flounderRunStart(days, dropF = 7) {
  for (let i = 1; i < days.length; i++) {
    const [y, m] = days[i].d.split('-').map(Number);
    if (m < 10 && m > 1) continue; // Oct 1 onward (and January of the following year)
    const t = Date.parse(days[i].d + 'T00:00:00Z');
    const prev = days.slice(Math.max(0, i - 4), i).filter((x) => t - Date.parse(x.d + 'T00:00:00Z') <= 4 * 86400000).map((x) => x.f);
    if (!prev.length) continue;
    const drop = Math.max(...prev) - days[i].f;
    if (drop >= dropF) return { date: days[i].d, dropF: Math.round(drop * 10) / 10, toF: days[i].f, season: m >= 10 ? y : y - 1 };
  }
  return null;
}

// Hard structure (jetty, groyne, breakwater, pier) from an OSM way: the end farthest from the shoreline, which is
// usually the tip in open water. Returns null for a way with no geometry.
export function structureTip(el, idx) {
  const g = (el.geometry || []).filter((p) => p && p.lat != null);
  if (!g.length) return el.center ? { lat: el.center.lat, lng: el.center.lon, lengthMi: 0 } : (el.lat != null ? { lat: el.lat, lng: el.lon, lengthMi: 0 } : null);
  const a = g[0], b = g[g.length - 1];
  const da = idx ? distToShoreMi(idx, a.lat, a.lon) : 0, db = idx ? distToShoreMi(idx, b.lat, b.lon) : 0;
  let len = 0; for (let i = 1; i < g.length; i++) len += milesBetween([g[i - 1].lat, g[i - 1].lon], [g[i].lat, g[i].lon]);
  const t = db >= da ? b : a;
  return { lat: t.lat, lng: t.lon, lengthMi: Math.round(len * 100) / 100 };
}

// Square grid cell of about `mi` miles on a side (longitude scaled at 29 N, the middle of the region).
export function gridCell(lat, lng, mi) {
  return `${Math.floor(lat / (mi / 69))},${Math.floor(lng / (mi / (69 * Math.cos((29 * Math.PI) / 180))))}`;
}

// Tidal back lakes: OSM maps Clear Lake, Moses Lake and similar as natural=water areas, not coastline, so a coastline-only
// shoreline treats them as inland. Keep water areas of at least minAcres whose edge comes within nearMi of the coastline,
// then (second hop) of an already kept lake, so a bayou chain off a back lake comes along. Inland ponds stay out.
// elements: Overpass `out geom` ways and relations; coast: [[lat, lng], ...] lines. Returns { lines, names }.
// wholeRelations (Sabine, PR 63): a multipolygon's outer members join or stay out together. Without it each member
// is its own ring and needs its own hop, so a lake drawn in 21 pieces (Sabine Lake) only gets the pieces within two
// hops of the coastline, and the rivers and bayous past its far shore never connect.
export function tidalWaterLines(elements, coast, { minAcres = 10, nearMi = 0.15, hops = 2, wholeRelations = false } = {}) {
  const rings = [];
  for (const e of elements || []) {
    const name = (e.tags && e.tags.name) || null, wt = (e.tags && e.tags.water) || '';
    // Man-made fresh water next to the bay (industrial reservoirs, evaporation ponds, basins) is not fishable tidal water.
    // Judged by name for reservoirs: OSM tags tidal Moses Lake water=reservoir (it has a tide gate), so the tag alone can't decide.
    if (/^(basin|pond|wastewater|lagoon_treatment|reflecting_pool)$/.test(wt) || /reservoir|evaporation|treatment|detention/i.test(name || '') ) continue;
    if (e.type === 'way' && e.geometry && e.geometry.length > 3) rings.push({ name, pts: e.geometry.map((g) => [g.lat, g.lon]) });
    if (e.type === 'relation') for (const m of e.members || []) if (m.role !== 'inner' && m.geometry && m.geometry.length > 1) rings.push({ name, pts: m.geometry.map((g) => [g.lat, g.lon]), part: true, rel: e.id });
  }
  const big = rings.filter((r) => r.part || ringArea(r.pts) >= minAcres * 4046.86);
  let ref = shoreIndex(coast); const kept = new Set();
  for (let h = 0; h < hops; h++) {
    const add = [];
    big.forEach((r, i) => {
      if (kept.has(i)) return;
      const step = Math.max(1, Math.floor(r.pts.length / 60));
      for (let k = 0; k < r.pts.length; k += step) if (distToShoreMi(ref, r.pts[k][0], r.pts[k][1]) <= nearMi) { add.push(i); break; }
    });
    if (!add.length) break;
    if (wholeRelations) { const rels = new Set(add.map((i) => big[i].rel).filter((r) => r != null)); big.forEach((r, i) => { if (rels.has(r.rel) && !kept.has(i) && !add.includes(i)) add.push(i); }); }
    add.forEach((i) => kept.add(i));
    ref = shoreIndex(coast.concat([...kept].map((i) => big[i].pts)));
  }
  const keptRings = [...kept].map((i) => big[i]);
  return { rings: keptRings.map((r) => r.pts), lines: keptRings.map((r) => simplify(r.pts.map(([a, b]) => [round4(a), round4(b)]), 0.0003)).filter((l) => l.length > 1), names: [...new Set(keptRings.map((r) => r.name).filter(Boolean))] };
}

// Regions (coast expansion Phase 0, DJ Dec 7): the weekly shoreline + spot rebuild runs once per region, each in its
// own job, then merge-regions.mjs joins them. config.regions lists them; config.region.bounds stays the whole-coast box
// for the page and the hourly collector. A zone belongs to its "region" id, or to the first region when it names none.
export function regionsOf(cfg) {
  if (Array.isArray(cfg.regions) && cfg.regions.length) return cfg.regions;
  return [{ id: 'upper', name: 'Upper coast', bounds: cfg.region.bounds }];
}
export function regionConfig(cfg, id) {
  const regions = regionsOf(cfg), r = regions.find((x) => x.id === id);
  if (!r) throw new Error(`unknown region "${id}" (config.regions: ${regions.map((x) => x.id).join(', ')})`);
  const first = regions[0].id;
  return { ...cfg, region: { ...cfg.region, id: r.id, name: r.name, bounds: r.bounds, shoreline: r.shoreline || null }, areas: cfg.areas.filter((a) => (a.region || first) === r.id), allAreas: cfg.areas };
}
// Which region keeps a spot when region boxes overlap: the region of the nearest zone among the regions whose box holds
// the spot (all regions when none does). The same answer whichever region built it, so no spot is kept twice or lost.
export function spotRegion(cfg, lat, lng) {
  const regions = regionsOf(cfg), first = regions[0].id, areas = cfg.allAreas || cfg.areas;
  const inBox = (r) => { const [[s, w], [n, e]] = r.bounds; return lat >= s && lat <= n && lng >= w && lng <= e; };
  let ok = new Set(regions.filter(inBox).map((r) => r.id));
  if (!ok.size) ok = new Set(regions.map((r) => r.id));
  let best = null, bd = Infinity;
  for (const a of areas) {
    const rid = a.region || first; if (!ok.has(rid)) continue;
    const d = milesBetween([lat, lng], a.center); if (d < bd) { bd = d; best = rid; }
  }
  return best;
}
// Join per-region spot files into one. Order follows config.regions; a spot id seen twice (overlapping boxes) keeps
// the first. Sources sum their feature counts; problems get a region prefix only when there is more than one region.
export function mergeCandidateDocs(docs) {
  const multi = docs.length > 1, seen = new Set(), out = { ...docs[0].doc, candidates: [], problems: [], sources: {}, regions: {} };
  for (const { id, doc } of docs) {
    for (const c of doc.candidates || []) { if (seen.has(c.id)) continue; seen.add(c.id); out.candidates.push(c); }
    for (const p of doc.problems || []) out.problems.push(multi ? `${id}: ${p}` : p);
    for (const [k, s] of Object.entries(doc.sources || {})) {
      out.sources[k] = out.sources[k] ? { ...out.sources[k], features: (out.sources[k].features || 0) + (s.features || 0) } : { ...s };
    }
    out.regions[id] = { generated: doc.generated, partial: !!doc.partial, spots: (doc.candidates || []).length, demCheck: doc.demCheck || null };
  }
  out.partial = docs.some((d) => d.doc.partial);
  if (multi) out.demCheck = null;
  out.generated = docs.map((d) => d.doc.generated).filter(Boolean).sort()[0] || out.generated;
  return out;
}
export function mergeShorelineDocs(docs) {
  const out = { ...docs[0].doc, lines: [], tidalLakes: [] };
  let [[s, w], [n, e]] = docs[0].doc.bounds || [[90, 180], [-90, -180]];
  for (const { doc } of docs) {
    out.lines.push(...(doc.lines || []));
    for (const t of doc.tidalLakes || []) if (!out.tidalLakes.includes(t)) out.tidalLakes.push(t);
    if (doc.bounds) { s = Math.min(s, doc.bounds[0][0]); w = Math.min(w, doc.bounds[0][1]); n = Math.max(n, doc.bounds[1][0]); e = Math.max(e, doc.bounds[1][1]); }
    if (doc.fetched && (!out.fetched || doc.fetched < out.fetched)) out.fetched = doc.fetched;
  }
  out.bounds = [[s, w], [n, e]];
  return out;
}

// Drop guard (DJ, Dec 7): a rebuild that loses more than `maxDrop` of any spot type that had at least `minCount` in
// the last good list is treated as broken data (an outage, a half-empty answer), and the last good list is kept.
// Skipped when the finder itself changed (different finderVersion), since then a drop can be intended.
export const spotKind = (c) => (c.id && (c.id.match(/^cand-([a-z]+)-/) || [])[1]) || c.type || 'other';
export function dropGuard(prev, next, { finderVersion = null, maxDrop = 0.3, minCount = 8 } = {}) {
  if (!prev || !Array.isArray(prev.candidates)) return { tripped: false, reason: 'no last good list' };
  if (finderVersion && prev.finderVersion && prev.finderVersion !== finderVersion) return { tripped: false, reason: `finder changed (${prev.finderVersion} -> ${finderVersion})` };
  const count = (d) => d.candidates.reduce((m, c) => { const k = spotKind(c); m[k] = (m[k] || 0) + 1; return m; }, {});
  const a = count(prev), b = count(next), drops = [];
  for (const [k, n] of Object.entries(a)) if (n >= minCount && (b[k] || 0) < n * (1 - maxDrop)) drops.push(`${k} ${n} -> ${b[k] || 0}`);
  return { tripped: drops.length > 0, drops, reason: drops.length ? `lost over ${Math.round(maxDrop * 100)}%: ${drops.join(', ')}` : 'ok' };
}

// The piece of a habitat ring or channel edge that a spot sits on, for the map's heat zones (DJ, Dec 7: zones trace the
// structure we scored, not a bubble). The whole ring when it fits within `mi` of the pin (closed), else the run of
// vertices around the nearest one that stays within `mi` (open line). Simplified to at most maxPts, 5 decimals.
export function shapeNear(ring, lat, lng, mi = 0.6, maxPts = 60, open = false) {
  if (!ring || ring.length < 2) return null;
  const r = ring.slice();
  if (!open && r.length > 2 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1]) r.pop();
  const d = r.map((p) => milesBetween(p, [lat, lng])), n = r.length;
  let pts, closed = false;
  if (d.every((x) => x <= mi)) { pts = open ? r : r.concat([r[0]]); closed = !open && n > 2; }
  else {
    let k = 0; for (let i = 1; i < n; i++) if (d[i] < d[k]) k = i;
    const run = [k]; let a = k, b = k;
    for (let s = 0; s < n - 1; s++) { const j = (a - 1 + n) % n; if ((open && a === 0) || d[j] > mi || j === b) break; run.unshift(j); a = j; }
    for (let s = 0; s < n - 1; s++) { const j = (b + 1) % n; if ((open && b === n - 1) || d[j] > mi || j === a) break; run.push(j); b = j; }
    pts = run.map((i) => r[i]);
  }
  let tol = 0.0001, out = simplify(pts, tol);
  while (out.length > maxPts) { tol *= 2; out = simplify(pts, tol); }
  if (out.length < 2) return null;
  return { closed: closed && out.length > 3, pts: out.map(([y, x]) => [Math.round(y * 1e5) / 1e5, Math.round(x * 1e5) / 1e5]) };
}

// Several open pieces near a pin (the banks of a pass or narrows, a drain's mouth), for heat zones that trace the
// structure: every line with a vertex within `mi` of the pin gives its run of vertices within `mi`. Nearest first.
export function linesNear(lines, lat, lng, mi = 0.25, maxParts = 3, maxPts = 30) {
  const out = [];
  for (const l of lines || []) {
    if (!l || l.length < 2) continue;
    let best = Infinity; for (const p of l) { const dd = milesBetween(p, [lat, lng]); if (dd < best) best = dd; }
    if (best > mi) continue;
    const sh = shapeNear(l, lat, lng, mi, maxPts, true);
    if (sh) out.push({ d: best, pts: sh.pts });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, maxParts).map((x) => x.pts);
}

// DJ, Dec 8 (5b): a drain or cut only counts when bay water is within about 1 mi of it by water. "Bay" is a point that
// sees `fetchMi` (0.5 mi) or more of water in at least `dirs` (4) of 16 directions, or sits in a tidal back lake
// (`isBay`, optional). The search walks out from the pin through the water in ~100 ft steps (so it follows a bend in a
// narrow bayou), breadth first, up to `mi` of travel. Returns the travel in miles to the nearest bay point, or null.
// isWater (optional, DJ Dec 8): a point only counts as open bay when isWater says it is on mapped water; running out of
// search budget is a fail.
export function openBayWithin(lat, lng, lines, { mi = 1, fetchMi = 0.5, dirs = 4, step = 0.02, isBay = null, isWater = null, maxNodes = 12000 } = {}) {
  const kx = 69.17 * Math.cos((lat * Math.PI) / 180), ky = 69.05, R = mi + fetchMi + 0.1, segs = [];
  for (const l of lines || []) for (let i = 0; i < l.length - 1; i++) {
    const ax = (l[i][1] - lng) * kx, ay = (l[i][0] - lat) * ky, bx = (l[i + 1][1] - lng) * kx, by = (l[i + 1][0] - lat) * ky;
    if (Math.min(ax, bx) > R || Math.max(ax, bx) < -R || Math.min(ay, by) > R || Math.max(ay, by) < -R) continue;
    segs.push([ax, ay, bx, by]);
  }
  // Coarse grid over the segments so each ray only tests the ones near its path.
  const G = 0.25, cells = new Map(), ck = (i, j) => i * 100003 + j;
  segs.forEach((sg, n) => {
    const i0 = Math.floor(Math.min(sg[0], sg[2]) / G), i1 = Math.floor(Math.max(sg[0], sg[2]) / G), j0 = Math.floor(Math.min(sg[1], sg[3]) / G), j1 = Math.floor(Math.max(sg[1], sg[3]) / G);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = ck(i, j); let c = cells.get(k); if (!c) cells.set(k, (c = [])); c.push(n); }
  });
  const DIRS = []; for (let k = 0; k < 16; k++) { const r = (k * 22.5 * Math.PI) / 180; DIRS.push([Math.sin(r), Math.cos(r)]); }
  const ray = (x, y, dx, dy, cap) => {
    let best = cap; const seen = new Set();
    const i0 = Math.floor(Math.min(x, x + dx * cap) / G), i1 = Math.floor(Math.max(x, x + dx * cap) / G), j0 = Math.floor(Math.min(y, y + dy * cap) / G), j1 = Math.floor(Math.max(y, y + dy * cap) / G);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const c = cells.get(ck(i, j)); if (!c) continue;
      for (const n of c) {
        if (seen.has(n)) continue; seen.add(n);
        const sg = segs[n], ax = sg[0] - x, ay = sg[1] - y, ex = sg[2] - sg[0], ey = sg[3] - sg[1], den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  };
  const key = (x, y) => Math.round(x / (step * 0.75)) * 100003 + Math.round(y / (step * 0.75));
  const seen = new Set([key(0, 0)]);
  let frontier = [[0, 0, 0]], nodes = 0;
  while (frontier.length && nodes < maxNodes) {
    const next = [];
    for (const [x, y, d] of frontier) {
      nodes++;
      if (isBay && isBay(lat + y / ky, lng + x / kx)) return Math.round(d * 100) / 100;
      const f = DIRS.map(([dx, dy]) => ray(x, y, dx, dy, fetchMi));
      // DJ, Dec 8 (math fix 1): open fetch only counts as bay on mapped water (isWater, the coastline's water side).
      // Without it, a point far from any shoreline line saw open "fetch" over land and passed at once.
      if (f.filter((v) => v >= fetchMi - 1e-9).length >= dirs && (!isWater || isWater(lat + y / ky, lng + x / kx))) return Math.round(d * 100) / 100;
      for (let k = 0; k < 16; k++) {
        const st = Math.min(step, f[k] - 0.004);
        if (st < step * 0.5 || d + st > mi + 1e-9) continue;
        const nx = x + DIRS[k][0] * st, ny = y + DIRS[k][1] * st, kk = key(nx, ny);
        if (!seen.has(kk)) { seen.add(kk); next.push([nx, ny, d + st]); }
      }
    }
    frontier = next;
  }
  // Ran out of search budget (DJ, Dec 8, math fix 1): no bay was found, so the spot fails. It used to be kept.
  return null;
}

/* ---------- Tide gauge per spot (DJ, Dec 8) ----------
 * Each spot reads the tide at the nearest NOAA prediction gauge it can see over open water, so the pick follows which
 * side of a restriction the pin is on: pins inside Clear Lake get Clear Lake 8770933, a bay-shore pin at Seabrook does
 * not (the line to that gauge crosses land). Gulf-side gauges are never picked (config exclude list plus names that
 * say Gulf or Pleasure Pier). A spot that sees no gauge over water (a back lake or bayou with no gauge of its own) keeps
 * its zone's gauge (never one across land); if its water is enclosed (options.enclosed) it is flagged backWater: its times likely run early.
 * spots: [{id, area, lat, lng}]; zoneGauge: {area: stationId}; stations: CO-OPS tidepredictions [{id, name, lat, lng}];
 * lines: shoreline polylines [[lat, lng], ...]. Returns {spotId: {id, name, miles, zoneId, zoneMiles, backWater}} for
 * spots whose gauge differs from their zone's or that are backWater. */
export function crossesLand(a, b, lines, { skipAMi = 0.05, skipBMi = 0.5, detail = false } = {}) {
  const lat0 = (a[0] + b[0]) / 2, kx = 69.17 * Math.cos((lat0 * Math.PI) / 180), ky = 69.05;
  const P = (p) => [(p[1] - a[1]) * kx, (p[0] - a[0]) * ky];
  const [bx, by] = P(b), len = Math.hypot(bx, by);
  if (len === 0) return false;
  const minX = Math.min(0, bx), maxX = Math.max(0, bx), minY = Math.min(0, by), maxY = Math.max(0, by);
  for (const l of lines || []) {
    if (l._bb === undefined) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of l) { x0 = Math.min(x0, q[1]); x1 = Math.max(x1, q[1]); y0 = Math.min(y0, q[0]); y1 = Math.max(y1, q[0]); } Object.defineProperty(l, '_bb', { value: [x0, x1, y0, y1] }); }
    const [lx0, lx1, ly0, ly1] = l._bb;
    if (lx1 < Math.min(a[1], b[1]) || lx0 > Math.max(a[1], b[1]) || ly1 < Math.min(a[0], b[0]) || ly0 > Math.max(a[0], b[0])) continue;
    for (let i = 0; i < l.length - 1; i++) {
      const [cx, cy] = P(l[i]), [dx, dy] = P(l[i + 1]);
      if (Math.max(cx, dx) < minX || Math.min(cx, dx) > maxX || Math.max(cy, dy) < minY || Math.min(cy, dy) > maxY) continue;
      const den = bx * (dy - cy) - by * (dx - cx);
      if (den === 0) continue;
      const t = (cx * (dy - cy) - cy * (dx - cx)) / den, u = (cx * by - cy * bx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const along = t * len;
      // pin sits just off the bank; gauges sit on piers, in marinas or up short canals off the water they measure
      if (along < skipAMi || along > len - skipBMi) continue;
      return detail ? { atMi: Math.round(along * 100) / 100, ofMi: Math.round(len * 100) / 100, lat: a[0] + (b[0] - a[0]) * t, lng: a[1] + (b[1] - a[1]) * t } : true;
    }
  }
  return false;
}
export function pickSpotGauges(spots, zoneGauge, stations, { maxMi = 8, backNearMi = 3, exclude = [], excludeNames = /gulf|pleasure pier/i, lines = null, enclosed = null } = {}) {
  const ex = new Set(exclude.map(String));
  const ok = stations.filter((s) => !ex.has(String(s.id)) && !excludeNames.test(s.name || ''));
  const byId = new Map(stations.map((s) => [String(s.id), s]));
  const out = {};
  for (const sp of spots) {
    if (sp.lat == null || sp.lng == null) continue;
    const zid = zoneGauge[sp.area];
    if (!zid) continue;
    const near = ok.map((s) => ({ s, mi: milesBetween([sp.lat, sp.lng], [s.lat, s.lng]) })).filter((x) => x.mi <= maxMi).sort((x, y) => x.mi - y.mi);
    const best = lines ? near.find((x) => !crossesLand([sp.lat, sp.lng], [x.s.lat, x.s.lng], lines)) : near[0];
    const z = byId.get(String(zid)), zoneMiles = z ? round1(milesBetween([sp.lat, sp.lng], [z.lat, z.lng])) : null;
    if (!best) {
      // No gauge seen over water: always the zone's gauge (never one across land; review, Dec 8). Flag "likely runs
      // early" only for truly enclosed water (back lake or bayou: open water under 1.5 mi in every direction), not
      // for open-bay pins that merely sit behind a reef, spoil island or point.
      // An enclosed back lake or bayou reads the nearest gauge within backNearMi (3 mi): the water it drains into,
      // e.g. Taylor Lake and Robinson Bayou pins read Clear Lake 8770933 (the only case where a gauge across a shoreline
      // is used). Else its zone's gauge. Either way it carries the "likely runs early" flag.
      if (lines && enclosed && enclosed(sp)) {
        const nb = near.find((x) => x.mi <= backNearMi);
        out[sp.id] = nb ? { id: String(nb.s.id), name: nb.s.name, miles: round1(nb.mi), zoneId: String(zid), zoneMiles, backWater: true }
          : { id: String(zid), name: z ? z.name : null, miles: zoneMiles, zoneId: String(zid), zoneMiles, backWater: true };
      }
      continue;
    }
    if (String(best.s.id) === String(zid)) continue;
    out[sp.id] = { id: String(best.s.id), name: best.s.name, miles: round1(best.mi), zoneId: String(zid), zoneMiles, backWater: false };
  }
  return out;
}

/* ---------- Live salinity (DJ, Dec 8, option 2) ----------
 * CO-OPS salinity rows [{t: "2026-12-08 11:06", s: "24.94"}] (UTC, time_zone=gmt) -> 24 h mean ending at the latest
 * reading. Readings outside [min, max] are dropped. null when the latest reading is older than maxAgeH or fewer than
 * minN readings fall in the 24 h. nowMs = Date.now(). */
export function salinity24h(rows, nowMs, { maxAgeH = 12, minN = 6, min = 0, max = 40 } = {}) {
  const pts = (rows || []).map((r) => ({ ms: Date.parse(String(r.t).replace(' ', 'T') + ':00Z'), v: Number(r.s) }))
    .filter((p) => Number.isFinite(p.ms) && r1ok(p.v, min, max)).sort((a, b) => a.ms - b.ms);
  if (!pts.length) return null;
  const last = pts[pts.length - 1], ageH = (nowMs - last.ms) / 3600000;
  if (ageH > maxAgeH) return null;
  const win = pts.filter((p) => p.ms > last.ms - 24 * 3600000);
  if (win.length < minN) return null;
  return { ppt: round1(win.reduce((t, p) => t + p.v, 0) / win.length), n: win.length, min: round1(Math.min(...win.map((p) => p.v))), max: round1(Math.max(...win.map((p) => p.v))), latestT: rows.find((r) => Date.parse(String(r.t).replace(' ', 'T') + ':00Z') === last.ms).t, ageH: round1(ageH) };
}
function r1ok(v, min, max) { return Number.isFinite(v) && v >= min && v <= max; }

/* ---------- Safety checks (DJ, Dec 8) ----------
 * flowGuard: passes and narrows must carry flowOutDeg (the tide side on the map). Twice on Dec 8 a rebuild reused an
 * older spot list and the direction fell off the live page with nothing flagging it. ok is false when there are at
 * least minCount passes/narrows and fewer than minShare of them have a direction. */
export function flowGuard(candidates, { minShare = 0.5, minCount = 5 } = {}) {
  const pn = (candidates || []).filter((c) => /-(pass|narrows)-/.test(String(c.id)));
  const withFlow = pn.filter((c) => Number.isFinite(c.flowOutDeg)).length;
  const ok = pn.length < minCount || withFlow >= pn.length * minShare;
  return { ok, n: pn.length, withFlow, reason: `${withFlow} of ${pn.length} passes and narrows carry a flow direction` + (ok ? '' : ` (needs ${Math.round(minShare * 100)}%+)`) };
}
/* Age in hours of a gauge stamp given in the gauge's local clock ("2026-12-08 13:12", CO-OPS time_zone=lst_ldt).
 * null when the stamp cannot be read. Both sides are read as wall-clock time in timeZone, so no offset table is needed. */
export function localStampAgeH(stamp, nowMs, timeZone = 'America/Chicago') {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(stamp || ''));
  if (!m) return null;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(nowMs)).map((x) => [x.type, x.value]));
  const nowWall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute), at = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return (nowWall - at) / 3600000;
}

/** Hand drops after a photo check (config.spotDrops, DJ Dec 8: false narrows). Removes a spot whose id is listed, or a
 * spot of the same kind (cand-<kind>- prefix) within nearFt of a listed point, so a rebuild that nudges the pin does
 * not bring it back. Returns the ids dropped; edits doc.candidates in place.
 * Moved twins (DJ Dec 9: a rebuild moved a dropped pond drain 0.3 mi, past nearFt, and it came back): with
 * opts.knownIds (the ids of the last published list), a spot is held out when (1) its id is NOT on that list, (2) a
 * listed drop of the same kind lies within twinFt (default 2000 ft), and (3) that listed id is absent from this run
 * (its pin moved). A pin that was already live is never touched (Fable). Held ids go to opts.twins as
 * 'id (N ft from <listed id>)'; the caller fails the PR check and turns the deploy red so a person decides.
 * drops.keep lists ids released after a photo check (each with a why and DJ's OK): the moved-twin rule skips them. */
export function applySpotDrops(doc, drops, opts = {}) {
  const list = (drops && drops.spots) || [], nearFt = (drops && drops.nearFt) || 300, out = [];
  const twinFt = (drops && drops.twinFt) || 2000, known = opts.knownIds || null;
  const keep = new Set(((drops && drops.keep) || []).map((k) => k.id)); // released after a photo check (DJ's OK)
  if (!doc || !Array.isArray(doc.candidates) || !list.length) return out;
  const kind = (id) => (String(id).match(/^cand-([a-z]+)-/) || [])[1] || null;
  const ft = (a, b) => { const dy = (a.lat - b.lat) * 364000, dx = (a.lng - b.lng) * 364000 * Math.cos((a.lat * Math.PI) / 180); return Math.hypot(dx, dy); };
  const present = new Set(doc.candidates.map((c) => c.id));
  doc.candidates = doc.candidates.filter((c) => {
    const same = (d) => kind(d.id) && kind(d.id) === kind(c.id) && isFinite(c.lat) && isFinite(d.lat);
    const hit = list.find((d) => d.id === c.id || (same(d) && ft(c, d) <= nearFt));
    if (hit) { out.push(c.id); return false; }
    if (known && !known.has(c.id) && !keep.has(c.id)) {
      const twin = list.find((d) => same(d) && !present.has(d.id) && ft(c, d) <= twinFt);
      if (twin) { out.push(c.id); if (opts.twins) opts.twins.push(`${c.id} (${Math.round(ft(c, twin))} ft from ${twin.id})`); return false; }
    }
    return true;
  });
  return out;
}

// The "last published list" for the moved-twin rule (Fable, Dec 9): the live copy when it could be read, else the repo
// snapshot (which lags: a partial run skips its commit, so a pin already live can be missing from it). null = rule off.
export function lastListIds(liveDoc, snapDoc) {
  const ids = (d) => (d && Array.isArray(d.candidates) && d.candidates.length ? new Set(d.candidates.map((c) => c.id)) : null);
  const live = ids(liveDoc);
  if (live) return { ids: live, from: 'live list' };
  const snap = ids(snapDoc);
  return snap ? { ids: snap, from: 'repo snapshot' } : null;
}

// Spot id from its kind and the finder's own pin (4 decimals). A pin moved by hand keeps the id of its pre-move point.
export function spotId(kind, [lat, lng]) { return `cand-${kind}-${lat.toFixed(4)}-${lng.toFixed(4)}`.replace(/\./g, '_'); }

// Hand pin moves after a photo check (config.spotPins, DJ Dec 8): the spot of `kind` nearest to `near` (or already at
// `to`) within nearFt gets its pin set to `to`. Applied at the region merge after spotDrops, so no rebuild is needed and a
// rebuild that nudges the finder's pin still matches. Both paths keep the id of the pre-move pin (spotId), so thumbs and logs stay attached.
// The finder already places these pins (handPin in candidates.mjs) so depth and flow come from the new point; this is the
// fallback for a spot list built before the entry. Returns 'id (moved N ft)' or 'id (already in place)' per entry matched.
export function applySpotPins(doc, pins) {
  const list = (pins && pins.spots) || [], nearFt = (pins && pins.nearFt) || 600, out = [];
  if (!doc || !Array.isArray(doc.candidates) || !list.length) return out;
  const kind = (id) => (String(id).match(/^cand-([a-z]+)-/) || [])[1] || null;
  const ft = (a, b) => { const dy = (a[0] - b[0]) * 364000, dx = (a[1] - b[1]) * 364000 * Math.cos((a[0] * Math.PI) / 180); return Math.hypot(dx, dy); };
  for (const p of list) {
    let best = null, bd = Infinity;
    for (const c of doc.candidates) {
      if (kind(c.id) !== p.kind || !isFinite(c.lat)) continue;
      const d = Math.min(ft([c.lat, c.lng], p.near), ft([c.lat, c.lng], p.to));
      if (d <= nearFt && d < bd) { bd = d; best = c; }
    }
    if (!best) continue;
    let movedFt = 0;
    if (best.lat !== p.to[0] || best.lng !== p.to[1]) {
      // Fallback only: the finder places hand pins itself (before depth and flow). A spot moved here still carries depth,
      // chart band and flow direction from its old point, so those are cleared rather than shown for water the pin is
      // no longer in (DJ: measured over estimated; Fable, Dec 8).
      movedFt = Math.round(ft([best.lat, best.lng], p.to));
      best.lat = p.to[0]; best.lng = p.to[1];
      for (const k of ['depthMeasured', 'depthSurvey', 'depthNote', 'depthMeasuredShare', 'demFt', 'chartFt', 'flowOutDeg']) delete best[k];
      best.depthKnown = false; best.depthQuality = 'none'; best.depthShallowFt = 3; best.depthDeepFt = 8; // pass placeholder
      if (best.basis && !/pin moved by hand/.test(best.basis)) best.basis += `; pin moved by hand after a photo check (${p.why}); depth not measured at this pin`;
    }
    out.push(best.id + (movedFt ? ` (moved ${movedFt} ft)` : ' (already in place)'));
  }
  return out;
}

// Good-pin gate (DJ, Dec 11, cleanup A): photo-checked good pins (collector/good-pins.json) that are missing from a spot
// list. A good pin is present when the list has a pin of the same kind within nearFt (rebuilds nudge pins). It is
// released, so never reported, when its id is in good.released or it is on config.spotDrops (by id, or within the drop
// list's nearFt of a dropped point of the same kind): a hand drop is DJ's OK. Returns the missing good pins.
export function goodPinsMissing(candidates, good, drops) {
  const pins = (good && good.pins) || [], nearFt = (good && good.nearFt) || 300;
  const released = new Set(((good && good.released) || []).map((r) => r.id));
  const dl = (drops && drops.spots) || [], dropFt = (drops && drops.nearFt) || 300;
  const kind = (id) => (String(id).match(/^cand-([a-z]+)-/) || [])[1] || null;
  const ft = (a, b) => { const dy = (a.lat - b.lat) * 364000, dx = (a.lng - b.lng) * 364000 * Math.cos((a.lat * Math.PI) / 180); return Math.hypot(dx, dy); };
  const byKind = {};
  for (const c of candidates || []) { const k = kind(c.id); if (k && isFinite(c.lat) && isFinite(c.lng)) (byKind[k] = byKind[k] || []).push(c); }
  return pins.filter((p) => {
    if (released.has(p.id)) return false;
    const k = kind(p.id);
    if (dl.some((d) => d.id === p.id || (kind(d.id) === k && isFinite(d.lat) && ft(p, d) <= dropFt))) return false;
    return !(byKind[k] || []).some((c) => c.id === p.id || ft(p, c) <= nearFt);
  });
}
