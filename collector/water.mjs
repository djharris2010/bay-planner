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
