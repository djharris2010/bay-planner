// Water check for suggested-spot pins (DJ, Dec 7): every pin has to sit in bay water and at least 35 ft off the bank.
// Uses the full-detail OpenStreetMap shoreline (not the simplified copy the page uses for wind fetch, whose ~100 ft
// tolerance is coarser than the 35 ft rule):
//   - coast: natural=coastline ways in OSM order. OSM's rule: land on the left, water on the right of the way.
//   - lakes: outer rings of the tidal back lakes (natural=water connected to the coastline). Inside a ring is water.
// A point counts as water when the nearest coastline segment has it on the water side, or it's inside a back-lake ring.
// Its bank distance is to the nearest coastline segment, or for a lake point the nearest lake edge or coastline.
// A pin that fails is slid to the nearest passing point within MAX_MOVE_FT (rings every 15 ft, 32 directions);
// if none passes, the pin is dropped. Judgment calls, not sourced: 35 ft (DJ), 600 ft max slide.
export const BANK_FT = 35, MAX_MOVE_FT = 600;
const FT_PER_M = 3.28084, CELL = 0.01; // grid cell, degrees (~0.6 mi)

const proj = (lat0) => { const kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540; return (p) => [p[1] * kx, p[0] * ky]; };

// Multipolygon lakes arrive as pieces of their outer ring: chain pieces whose ends meet into closed rings.
// Pieces that never close stay as bank lines only (they don't decide inside/outside).
export function joinRings(parts) {
  const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
  const closed = (r) => r.length > 3 && same(r[0], r[r.length - 1]);
  const rings = [], open = [];
  const pool = parts.filter((r) => r && r.length > 1).map((r) => r.slice());
  while (pool.length) {
    let cur = pool.shift();
    let grew = true;
    while (!closed(cur) && grew) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const q = pool[i], end = cur[cur.length - 1];
        if (same(end, q[0])) cur = cur.concat(q.slice(1));
        else if (same(end, q[q.length - 1])) cur = cur.concat(q.slice(0, -1).reverse());
        else continue;
        pool.splice(i, 1); grew = true; break;
      }
    }
    (closed(cur) ? rings : open).push(cur);
  }
  return { rings, open };
}

export function buildWaterIndex({ coast = [], lakes = [] } = {}) {
  const segs = [], grid = new Map();
  const joined = joinRings(lakes); lakes = joined.rings;
  const add = (a, b, kind, ring) => {
    const i = segs.length; segs.push({ a, b, kind, ring });
    const y0 = Math.floor(Math.min(a[0], b[0]) / CELL), y1 = Math.floor(Math.max(a[0], b[0]) / CELL);
    const x0 = Math.floor(Math.min(a[1], b[1]) / CELL), x1 = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y + ',' + x; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  };
  for (const l of coast) for (let i = 1; i < l.length; i++) add(l[i - 1], l[i], 'coast', -1);
  lakes.forEach((r, ri) => { for (let i = 1; i < r.length; i++) add(r[i - 1], r[i], 'lake', ri); });
  for (const l of joined.open) for (let i = 1; i < l.length; i++) add(l[i - 1], l[i], 'lake', -1);
  const boxes = lakes.map((r) => r.reduce((b, [y, x]) => [Math.min(b[0], y), Math.min(b[1], x), Math.max(b[2], y), Math.max(b[3], x)], [90, 180, -90, -180]));
  return { segs, grid, lakes, boxes, n: segs.length };
}

function pointInRing(lat, lng, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [yi, xi] = ring[i], [yj, xj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Nearest segment of the given kinds within 2 grid cells (~1 mi): { dM, side }, side > 0 = point is right of the segment.
function nearest(idx, lat, lng, kinds) {
  const P = proj(lat), p = P([lat, lng]), cy = Math.floor(lat / CELL), cx = Math.floor(lng / CELL), seen = new Set();
  let best = null;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    for (const i of idx.grid.get(cy + dy + ',' + (cx + dx)) || []) {
      if (seen.has(i)) continue; seen.add(i);
      const s = idx.segs[i]; if (kinds.indexOf(s.kind) < 0) continue;
      const a = P(s.a), b = P(s.b), vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy;
      const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
      const d = Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
      // x = east, y = north: a negative cross product puts the point to the right of the way's direction.
      if (!best || d < best.dM) best = { dM: d, side: vx * (p[1] - a[1]) - vy * (p[0] - a[0]) < 0 ? 1 : -1 };
    }
  }
  return best;
}

// { water, bankFt } for a point. bankFt is Infinity when no shoreline is within ~1 mi (open bay).
export function checkPoint(idx, lat, lng) {
  const c = nearest(idx, lat, lng, ['coast']);
  const inLake = idx.lakes.some((r, i) => { const b = idx.boxes[i]; return lat >= b[0] && lat <= b[2] && lng >= b[1] && lng <= b[3] && pointInRing(lat, lng, r); });
  const coastWater = c ? c.side > 0 : !inLake; // nothing near: open water, unless only a lake is around
  if (inLake) {
    const l = nearest(idx, lat, lng, ['lake', 'coast']);
    return { water: true, bankFt: l ? l.dM * FT_PER_M : Infinity };
  }
  return { water: coastWater, bankFt: c ? c.dM * FT_PER_M : Infinity };
}

const ok = (r, minFt) => r.water && r.bankFt >= minFt;

// Returns { lat, lng, movedFt } (movedFt 0 when the pin already passes) or null when nothing within maxFt passes.
export function fixPin(idx, lat, lng, minFt = BANK_FT, maxFt = MAX_MOVE_FT) {
  if (ok(checkPoint(idx, lat, lng), minFt)) return { lat, lng, movedFt: 0 };
  const kLat = 1 / 364000, kLng = 1 / (364000 * Math.cos((lat * Math.PI) / 180)); // degrees per foot
  for (let r = 15; r <= maxFt; r += 15) {
    for (let k = 0; k < 32; k++) {
      const a = (k * Math.PI) / 16, la = lat + r * Math.cos(a) * kLat, ln = lng + r * Math.sin(a) * kLng;
      if (ok(checkPoint(idx, la, ln), minFt)) return { lat: Math.round(la * 1e5) / 1e5, lng: Math.round(ln * 1e5) / 1e5, movedFt: r };
    }
  }
  return null;
}

// ---- Channel lip (option 2, Dec 7) ----
// ring: polygon [[lat, lng], ...] of a dredged channel; i: vertex index. Returns the point offsetFt outside the cut,
// square to the edge (the lip of the drop), and the cut's width there (inward ray to the far side), or null.
export function channelLip(ring, i, offsetFt = 30) {
  const n = ring.length; if (n < 4) return null;
  const lat0 = ring[i][0], P = proj(lat0), kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  const a = P(ring[(i - 1 + n) % n]), b = P(ring[(i + 1) % n]), p = P(ring[i]);
  let tx = b[0] - a[0], ty = b[1] - a[1]; const L = Math.hypot(tx, ty); if (!L) return null; tx /= L; ty /= L;
  const toLL = (x, y) => [y / ky, x / kx];
  let nx = -ty, ny = tx; // one of the two normals; flip it so it points out of the polygon
  const probe = toLL(p[0] + nx * 3, p[1] + ny * 3);
  if (pointInRing(probe[0], probe[1], ring)) { nx = -nx; ny = -ny; }
  // Width: nearest crossing of the inward ray with any edge not touching this vertex.
  let width = Infinity;
  for (let k = 0; k < n; k++) {
    const k2 = (k + 1) % n; if (k === i || k2 === i) continue;
    const c = P(ring[k]), d = P(ring[k2]), ex = d[0] - c[0], ey = d[1] - c[1];
    const den = -nx * ey + ny * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((c[0] - p[0]) * -ey + (c[1] - p[1]) * ex) / -den, u = (-nx * (c[1] - p[1]) + ny * (c[0] - p[0])) / -den;
    if (t > 0.5 && u >= 0 && u <= 1 && t < width) width = t;
  }
  const off = offsetFt / FT_PER_M, q = toLL(p[0] + nx * off, p[1] + ny * off);
  return { lat: Math.round(q[0] * 1e5) / 1e5, lng: Math.round(q[1] * 1e5) / 1e5, widthFt: width * FT_PER_M };
}

// ---- Bank-side pass pin (option 4, Dec 7) ----
// From a pass center, the point offsetFt off the nearer bank toward the center (where the bank slope drops into the
// pass). Narrow passes get the midpoint. Returns { lat, lng, bankFt } or null when no bank is within ~1 mi.
export function passEdge(idx, lat, lng, offsetFt = 150) {
  const P = proj(lat), p = P([lat, lng]), cy = Math.floor(lat / CELL), cx = Math.floor(lng / CELL), seen = new Set();
  let best = null;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) for (const i of idx.grid.get(cy + dy + ',' + (cx + dx)) || []) {
    if (seen.has(i)) continue; seen.add(i);
    const s = idx.segs[i], a = P(s.a), b = P(s.b), vx = b[0] - a[0], vy = b[1] - a[1], L = vx * vx + vy * vy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0;
    const q = [a[0] + t * vx, a[1] + t * vy], d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (!best || d < best.d) best = { d, q };
  }
  if (!best || !best.d) return null;
  const want = Math.min(offsetFt / FT_PER_M, best.d / 2), f = want / best.d;
  const x = best.q[0] + (p[0] - best.q[0]) * f, y = best.q[1] + (p[1] - best.q[1]) * f;
  const kx = 111320 * Math.cos((lat * Math.PI) / 180), ky = 110540;
  return { lat: Math.round((y / ky) * 1e5) / 1e5, lng: Math.round((x / kx) * 1e5) / 1e5, bankFt: want * FT_PER_M };
}

export function inLake(idx, lat, lng) {
  return idx.lakes.some((r, i) => { const b = idx.boxes[i]; return lat >= b[0] && lat <= b[2] && lng >= b[1] && lng <= b[3] && pointInRing(lat, lng, r); });
}

// ---- Narrows (DJ, Dec 7: Taylor Lake inlet at NASA Pkwy was missed) ----
// A narrows is water that pinches down between two wider waters: a lake inlet under a bridge, a cut between marsh
// islands, a gap behind a spit. Found from the water outline alone (no OSM tag needed):
//   1. From each bank point, cast a ray across the water to the far bank; a crossing minW-maxW wide is a candidate.
//   2. At its midpoint, the width is the shortest of 8 crossings (every 22.5 deg); that axis is "across",
//      the perpendicular is "along".
//   3. Walk along it both ways, re-centering each step and following bends. Both ends have to open onto water at least
//      openRatio x as wide and openMinFt across, within maxLenFt. Dead-end canals and slips never open on both ends.
// Banks shared by two touching water polygons (lake meets lake or coastline) are dropped, so they don't read as land.
// Judgment calls, not sourced: 100 ft (DJ's cut rule) to 1200 ft wide, ends 3x wider and 1000 ft+, 2600 ft walk each way.
// contrast = the narrower end's width / the pinch width; the finder keeps 5x and up and scores current by it.
export const NARROWS = { minWFt: 100, maxWFt: 1200, openRatio: 3, openMinFt: 1000, maxLenFt: 2600, sampleFt: 400, spacingMi: 0.25, capFt: 3300 };

function signedArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][1] - ring[i][1]) * (ring[j][0] + ring[i][0]);
  return a / 2; // x = lng, y = lat; > 0 means counter-clockwise
}

export function findNarrows(idx, opts = {}) {
  const o = { ...NARROWS, ...opts }, M = 1 / FT_PER_M;
  const minW = o.minWFt * M, maxW = o.maxWFt * M, openMin = o.openMinFt * M, maxLen = o.maxLenFt * M, sample = o.sampleFt * M;
  const CAP = o.capFt * M; // longest ray: widths up to ~6600 ft can be measured, so contrast reads true for wider narrows
  const lat0 = 29, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  const toXY = (p) => [p[1] * kx, p[0] * ky], toLL = (x, y) => [y / ky, x / kx];
  // Segments in meters, minus banks that two water polygons share.
  const key = (a, b) => { const s = (p) => p[0].toFixed(6) + ',' + p[1].toFixed(6), A = s(a), B = s(b); return A < B ? A + '|' + B : B + '|' + A; };
  const count = new Map();
  for (const s of idx.segs) { const k = key(s.a, s.b); count.set(k, (count.get(k) || 0) + 1); }
  const ccw = idx.lakes.map((r) => signedArea(r) > 0);
  const segs = [];
  for (const s of idx.segs) {
    if (count.get(key(s.a, s.b)) > 1) continue;
    const a = toXY(s.a), b = toXY(s.b);
    // Water side: coastline has water on the right; a lake ring has it inside (left when counter-clockwise).
    const waterLeft = s.kind === 'lake' ? (s.ring >= 0 ? ccw[s.ring] : null) : false;
    segs.push({ a, b, waterLeft });
  }
  // Fine grid for ray casting.
  const G = 150, grid = new Map();
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a[0], s.b[0]) / G), x1 = Math.floor(Math.max(s.a[0], s.b[0]) / G);
    const y0 = Math.floor(Math.min(s.a[1], s.b[1]) / G), y1 = Math.floor(Math.max(s.a[1], s.b[1]) / G);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  });
  // Distance from p along unit d to the first bank, or cap when none. Walks grid cells in order (DDA).
  const cast = (p, d, cap) => {
    let cx = Math.floor(p[0] / G), cy = Math.floor(p[1] / G);
    const sx = d[0] > 0 ? 1 : -1, sy = d[1] > 0 ? 1 : -1;
    const tdx = d[0] ? Math.abs(G / d[0]) : Infinity, tdy = d[1] ? Math.abs(G / d[1]) : Infinity;
    let tmx = d[0] ? ((d[0] > 0 ? (cx + 1) * G - p[0] : p[0] - cx * G) / Math.abs(d[0])) : Infinity;
    let tmy = d[1] ? ((d[1] > 0 ? (cy + 1) * G - p[1] : p[1] - cy * G) / Math.abs(d[1])) : Infinity;
    let tCell = 0;
    while (tCell <= cap) {
      let best = Infinity;
      for (const i of grid.get(cx + ',' + cy) || []) {
        const s = segs[i], ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], den = d[0] * ey - d[1] * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = s.a[0] - p[0], wy = s.a[1] - p[1];
        const t = (wx * ey - wy * ex) / den, u = (wx * d[1] - wy * d[0]) / den;
        if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
      }
      const tExit = Math.min(tmx, tmy);
      if (best <= tExit + 1e-9) return Math.min(best, cap);
      tCell = tExit;
      if (tmx < tmy) { tmx += tdx; cx += sx; } else { tmy += tdy; cy += sy; }
    }
    return cap;
  };
  const DIRS = Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 8; return [Math.cos(a), Math.sin(a)]; });
  const widthAt = (p) => {
    let best = null;
    for (const d of DIRS) {
      const d1 = cast(p, d, CAP), d2 = cast(p, [-d[0], -d[1]], CAP), w = d1 + d2;
      if (!best || w < best.w) best = { w, d, d1, d2 };
    }
    return best;
  };
  // Stricter than checkPoint: with no coastline nearby, only a lake ring counts as water (not "open bay").
  const isWater = (p) => {
    const [la, ln] = toLL(p[0], p[1]);
    if (inLake(idx, la, ln)) return true;
    const c = nearest(idx, la, ln, ['coast']);
    return !!c && c.side > 0;
  };
  const seen = new Set(), found = [], stats = { samples: 0, tried: 0, found: 0 };
  for (const s of segs) {
    if (s.waterLeft == null) continue;
    const ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], L = Math.hypot(ex, ey); if (!L) continue;
    const n = s.waterLeft ? [-ey / L, ex / L] : [ey / L, -ex / L];
    for (let f = (L % sample) / 2 / L || 0.5; f < 1; f += sample / L) {
      stats.samples++;
      const p0 = [s.a[0] + ex * f + n[0], s.a[1] + ey * f + n[1]];
      const across = cast(p0, n, maxW + 1);
      if (across > maxW || across < minW) continue;
      let m = [p0[0] + (n[0] * across) / 2, p0[1] + (n[1] * across) / 2];
      const hk = Math.floor(m[0] / 60) + ',' + Math.floor(m[1] / 60);
      if (seen.has(hk)) continue; seen.add(hk);
      const W = widthAt(m); if (W.w > maxW || W.w < minW) continue;
      m = [m[0] + (W.d[0] * (W.d1 - W.d2)) / 2, m[1] + (W.d[1] * (W.d1 - W.d2)) / 2];
      if (!isWater(m)) continue;
      stats.tried++;
      const ends = [];
      for (const side of [1, -1]) {
        let p = m, t = [-W.d[1] * side, W.d[0] * side], walked = 0, open = 0;
        const step = Math.max(W.w / 2, 25);
        while (walked < maxLen) {
          p = [p[0] + t[0] * step, p[1] + t[1] * step]; walked += step;
          if (!isWater(p)) break;
          const Wp = widthAt(p);
          if (Wp.w >= Math.max(o.openRatio * W.w, openMin)) { open = Wp.w; break; }
          p = [p[0] + (Wp.d[0] * (Wp.d1 - Wp.d2)) / 2, p[1] + (Wp.d[1] * (Wp.d1 - Wp.d2)) / 2];
          const nt = [-Wp.d[1], Wp.d[0]], dot = nt[0] * t[0] + nt[1] * t[1];
          t = dot >= 0 ? nt : [-nt[0], -nt[1]];
        }
        if (!open) break;
        ends.push({ open, walked });
      }
      if (ends.length < 2) continue;
      const [lat, lng] = toLL(m[0], m[1]);
      found.push({ lat, lng, widthFt: Math.round(W.w * FT_PER_M), lenFt: Math.round((ends[0].walked + ends[1].walked) * FT_PER_M),
        openFt: Math.round(Math.min(ends[0].open, ends[1].open) * FT_PER_M), contrast: Math.min(ends[0].open, ends[1].open) / W.w });
    }
  }
  // Narrowest first, then one per spacingMi (a channel yields many hits along its length).
  found.sort((a, b) => a.widthFt - b.widthFt || b.contrast - a.contrast);
  const kept = [], sp = o.spacingMi * 1609.34;
  for (const c of found) {
    const p = toXY([c.lat, c.lng]);
    if (kept.some((k) => Math.hypot(k.p[0] - p[0], k.p[1] - p[1]) < sp)) continue;
    kept.push({ ...c, p });
  }
  stats.found = kept.length;
  return { narrows: kept.map(({ p, ...c }) => c), stats };
}
