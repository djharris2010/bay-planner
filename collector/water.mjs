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

// DJ, Dec 8 (finder math fix 1): the open-bay walk only counts open water that is mapped water. Coastline water side is
// one kind; the other is a bay-sized OSM water area that is not on the coastline (Burnett and Scott Bay, Moses Lake,
// the San Jacinto mouth). "Bay-sized" = at least OPEN_WATER.minAcres and roughly round (compactness 4*pi*A/P^2 at least
// OPEN_WATER.minRound), so river and bayou polygons (long and thin, compactness under 0.01) don't count: those are
// exactly the far-up-the-creek pins the photo check failed. Judgment calls, measured on the Dec 8 photo set.
export const OPEN_WATER = { minAcres: 1000, minRound: 0.04 };
export function openWaterRings(elements, { minAcres = OPEN_WATER.minAcres, minRound = OPEN_WATER.minRound } = {}) {
  const parts = [], rels = new Map();
  for (const e of elements || []) {
    const name = (e.tags && e.tags.name) || '', wt = (e.tags && e.tags.water) || '';
    if (/^(basin|pond|wastewater|lagoon_treatment|reflecting_pool)$/.test(wt) || /reservoir|evaporation|treatment|detention/i.test(name)) continue;
    if (e.type === 'way' && e.geometry && e.geometry.length > 3) parts.push([e.geometry.map((g) => [g.lat, g.lon])]);
    if (e.type === 'relation') rels.set(e.id, (e.members || []).filter((m) => m.role !== 'inner' && m.geometry && m.geometry.length > 1).map((m) => m.geometry.map((g) => [g.lat, g.lon])));
  }
  const rings = [];
  for (const [p] of parts) rings.push(p);
  for (const ms of rels.values()) rings.push(...joinRings(ms).rings);
  return rings.filter((r) => {
    const k = Math.cos((r[0][0] * Math.PI) / 180);
    let a = 0, per = 0;
    for (let i = 1; i < r.length; i++) {
      const x1 = r[i - 1][1] * k * 69, y1 = r[i - 1][0] * 69, x2 = r[i][1] * k * 69, y2 = r[i][0] * 69;
      a += x1 * y2 - x2 * y1; per += Math.hypot(x2 - x1, y2 - y1);
    }
    a = Math.abs(a) / 2; // square miles
    return a * 640 >= minAcres && per > 0 && (4 * Math.PI * a) / (per * per) >= minRound;
  });
}

export function buildWaterIndex({ coast = [], lakes = [], bays = null } = {}) {
  const segs = [], grid = new Map();
  const joined = joinRings(lakes); lakes = joined.rings;
  const add = (a, b, kind, ring) => {
    const i = segs.length; segs.push({ a, b, kind, ring });
    const y0 = Math.floor(Math.min(a[0], b[0]) / CELL), y1 = Math.floor(Math.max(a[0], b[0]) / CELL);
    const x0 = Math.floor(Math.min(a[1], b[1]) / CELL), x1 = Math.floor(Math.max(a[1], b[1]) / CELL);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y + ',' + x; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  };
  coast.forEach((l, li) => { for (let i = 1; i < l.length; i++) { add(l[i - 1], l[i], 'coast', -1); segs[segs.length - 1].line = li; segs[segs.length - 1].k = i; } });
  lakes.forEach((r, ri) => { for (let i = 1; i < r.length; i++) add(r[i - 1], r[i], 'lake', ri); });
  for (const l of joined.open) for (let i = 1; i < l.length; i++) add(l[i - 1], l[i], 'lake', -1);
  const boxes = lakes.map((r) => r.reduce((b, [y, x]) => [Math.min(b[0], y), Math.min(b[1], x), Math.max(b[2], y), Math.max(b[3], x)], [90, 180, -90, -180]));
  const bayRings = Array.isArray(bays) ? bays : null;
  const bayBoxes = bayRings ? bayRings.map((r) => r.reduce((b, [y, x]) => [Math.min(b[0], y), Math.min(b[1], x), Math.max(b[2], y), Math.max(b[3], x)], [90, 180, -90, -180])) : null;
  return { segs, grid, lakes, boxes, coast, bays: bayRings, bayBoxes, n: segs.length };
}

// Mapped water for the open-bay walk (math fix 1): inside a tidal back lake, inside a bay-sized water area, or on the
// water side of the coastline (or no coastline within 25 mi, e.g. Sabine, which is mapped as lakes only). null when the
// index has no bay-sized water list (a shoreline cached before Dec 8): then the walk keeps its old rule.
export function mappedWater(idx) {
  if (!idx || !idx.bays) return null;
  return (lat, lng) => inLake(idx, lat, lng)
    || idx.bays.some((r, i) => { const b = idx.bayBoxes[i]; return lat >= b[0] && lat <= b[2] && lng >= b[1] && lng <= b[3] && pointInRing(lat, lng, r); })
    || coastWaterSide(idx, lat, lng) !== false;
}

// DJ, Dec 8 (finder math fix 1): is this point on the water side of the OSM coastline, however far the nearest
// coastline is? checkPoint() only looks ~1 mi out and calls "no coastline nearby" open water, which is how pins on land
// miles inland passed as bay. Here the search widens ring by ring (up to maxMi) and the side is taken at the nearest
// point, with a corner handled by both segments meeting there (the bisector of their water-side normals), so a point
// off a vertex is not misread. Returns true (water side), false (land side) or null (no coastline within maxMi).
export function coastWaterSide(idx, lat, lng, maxMi = 25) {
  if (!idx || !idx.coast || !idx.coast.length) return null;
  const k = Math.cos((lat * Math.PI) / 180), X = (q) => [(q[1] - lng) * k, q[0] - lat];
  const cy = Math.floor(lat / CELL), cx = Math.floor(lng / CELL), maxR = Math.ceil(maxMi / 69 / CELL);
  let best = null;
  const seen = new Set();
  for (let r = 0; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dy), Math.abs(dx)) !== r) continue; // ring r only
      for (const i of idx.grid.get(cy + dy + ',' + (cx + dx)) || []) {
        if (seen.has(i)) continue; seen.add(i);
        const sg = idx.segs[i]; if (sg.kind !== 'coast') continue;
        const [ax, ay] = X(sg.a), [bx, by] = X(sg.b), vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy;
        const t = L ? Math.max(0, Math.min(1, (-ax * vx - ay * vy) / L)) : 0, d = Math.hypot(ax + t * vx, ay + t * vy);
        if (!best || d < best.d - 1e-12) best = { d, sg, t };
      }
    }
    // Anything in a ring further out is at least r cells away, so stop once the best is closer than that.
    if (best && best.d <= r * CELL) break;
  }
  if (!best) return null;
  const { sg, t } = best, line = idx.coast[sg.line], [ax, ay] = X(sg.a), [bx, by] = X(sg.b);
  let nx = by - ay, ny = -(bx - ax), px, py; // right-hand normal: OSM coastline has water on the right
  if (t <= 0 && sg.k >= 2) { const [cx2, cy2] = X(line[sg.k - 2]); nx += ay - cy2; ny += -(ax - cx2); px = -ax; py = -ay; }
  else if (t >= 1 && sg.k < line.length - 1) { const [cx2, cy2] = X(line[sg.k + 1]); nx += cy2 - by; ny += -(cx2 - bx); px = -bx; py = -by; }
  else { px = -(ax + t * (bx - ax)); py = -(ay + t * (by - ay)); }
  return px * nx + py * ny > 0;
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
export const NARROWS = { minBankAcres: 2, minWFt: 100, maxWFt: 1200, openRatio: 3, openMinFt: 1000, maxLenFt: 2600, sampleFt: 400, spacingMi: 0.25, capFt: 3300 };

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
  // DJ, Dec 8 (finder math fix 4): a bank must be real land. OSM draws spoil berms, sand slivers, platforms and small
  // islets as closed coastline rings; a gap between two of them, or between one and a shore, read as a pinch (12 of
  // the 15 false narrows). A closed coastline ring under o.minBankAcres is not a bank. Open coastline ways (the
  // mainland and big islands, split into many ways) always count.
  const isletMemo = new Map();
  function isletAcres(li) {
    if (isletMemo.has(li)) return isletMemo.get(li);
    const l = idx.coast && idx.coast[li];
    let ac = Infinity;
    if (l && l.length > 3 && Math.abs(l[0][0] - l[l.length - 1][0]) < 1e-9 && Math.abs(l[0][1] - l[l.length - 1][1]) < 1e-9) ac = Math.abs(signedArea(l.map(toXY).map(([x, y]) => [y, x]))) / 4046.86;
    isletMemo.set(li, ac);
    return ac;
  }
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
    segs.push({ a, b, waterLeft, islet: s.kind === 'coast' && s.line != null && isletAcres(s.line) < o.minBankAcres });
  }
  // Fine grid for ray casting.
  const G = 150, grid = new Map();
  segs.forEach((s, i) => {
    const x0 = Math.floor(Math.min(s.a[0], s.b[0]) / G), x1 = Math.floor(Math.max(s.a[0], s.b[0]) / G);
    const y0 = Math.floor(Math.min(s.a[1], s.b[1]) / G), y1 = Math.floor(Math.max(s.a[1], s.b[1]) / G);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x + ',' + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
  });
  // Distance from p along unit d to the first bank, or cap when none. Walks grid cells in order (DDA).
  let lastHit = -1; // segment index the last cast() stopped on (-1 = none within cap)
  const cast = (p, d, cap) => {
    lastHit = -1;
    let cx = Math.floor(p[0] / G), cy = Math.floor(p[1] / G);
    const sx = d[0] > 0 ? 1 : -1, sy = d[1] > 0 ? 1 : -1;
    const tdx = d[0] ? Math.abs(G / d[0]) : Infinity, tdy = d[1] ? Math.abs(G / d[1]) : Infinity;
    let tmx = d[0] ? ((d[0] > 0 ? (cx + 1) * G - p[0] : p[0] - cx * G) / Math.abs(d[0])) : Infinity;
    let tmy = d[1] ? ((d[1] > 0 ? (cy + 1) * G - p[1] : p[1] - cy * G) / Math.abs(d[1])) : Infinity;
    let tCell = 0;
    while (tCell <= cap) {
      let best = Infinity, bi = -1;
      for (const i of grid.get(cx + ',' + cy) || []) {
        const s = segs[i], ex = s.b[0] - s.a[0], ey = s.b[1] - s.a[1], den = d[0] * ey - d[1] * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = s.a[0] - p[0], wy = s.a[1] - p[1];
        const t = (wx * ey - wy * ex) / den, u = (wx * d[1] - wy * d[0]) / den;
        if (t > 1e-6 && u >= 0 && u <= 1 && t < best) { best = t; bi = i; }
      }
      const tExit = Math.min(tmx, tmy);
      if (best <= tExit + 1e-9) { if (best <= cap) lastHit = bi; return Math.min(best, cap); }
      tCell = tExit;
      if (tmx < tmy) { tmx += tdx; cx += sx; } else { tmy += tdy; cy += sy; }
    }
    return cap;
  };
  const DIRS = Array.from({ length: 8 }, (_, k) => { const a = (k * Math.PI) / 8; return [Math.cos(a), Math.sin(a)]; });
  const widthAt = (p) => {
    let best = null;
    for (const d of DIRS) {
      const d1 = cast(p, d, CAP), h1 = lastHit, d2 = cast(p, [-d[0], -d[1]], CAP), h2 = lastHit, w = d1 + d2;
      if (!best || w < best.w) best = { w, d, d1, d2, h1, h2 };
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
      if ((W.h1 >= 0 && segs[W.h1].islet) || (W.h2 >= 0 && segs[W.h2].islet)) { stats.islet = (stats.islet || 0) + 1; continue; }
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

// ---- Flow direction at passes and narrows (DJ, Dec 8) ----
// Which way the falling tide runs out through a pass or narrows, so the map can light a tide side there the way it
// does at drain mouths. orientationDeg can't say: it is only the most open water (the bay side at Brown Cedar Cut,
// Matagorda Ship Channel and Sabine Pass). The falling tide runs toward the Gulf, so the out end is the end from which
// the Gulf is nearer BY WATER. From the full-detail water outline:
//   1. Gulf field, once per region: 1 km blocks whose center sees 15 mi of open water to the SE, S and SW (the finder's
//      open-Gulf test) are Gulf. From their edge, a flood through the water on a 50 m grid (8 neighbors, a step only
//      counts when no bank lies between the two cell centers) gives every bay cell its distance to the Gulf by water.
//   2. At the pin: a fine flood (12 m grid, 0.5 mi by water) finds the way toward lower Gulf distance; the bearing
//      from the pin to the point 0.25 mi down that way is the out direction. The inside end is the opposite way.
//   3. No direction (null, and the map claims no side) when the water never reaches the Gulf on the outline, the pin
//      already sits at the Gulf end, or no way out gains on the Gulf.
// Returns { deg, why, gulfMi }. Judgment calls, not sourced: block and grid sizes, 0.5 and 0.25 mi.
function rayIndex(idx) {
  if (idx._ray) return idx._ray;
  const lat0 = idx.segs.length ? idx.segs[0].a[0] : 29, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110540;
  // Banks shared by two touching water polygons (a lake's mouth on the coastline) are not banks: drop them.
  const key = (a, b) => { const f = (q) => q[0].toFixed(6) + ',' + q[1].toFixed(6), A = f(a), B = f(b); return A < B ? A + '|' + B : B + '|' + A; };
  const count = new Map(); for (const s of idx.segs) { const k = key(s.a, s.b); count.set(k, (count.get(k) || 0) + 1); }
  const G = 150, grid = new Map(), segs = [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  // A lake ring's edge with water on both sides is not a bank either: OSM closes a tidal lake's polygon with a line
  // across its mouth, which would wall the lake off from the bay (The Narrows on West Bay read 19 mi from the Gulf).
  // Water on the far side = inside another lake ring, or on the water side of a coastline within ~1 mi.
  const wet = (la, ln) => { if (inLake(idx, la, ln)) return true; const c = nearest(idx, la, ln, ['coast']); return !!c && c.side > 0; };
  let mouths = 0;
  for (const s of idx.segs) {
    if (count.get(key(s.a, s.b)) > 1) continue;
    if (s.kind === 'lake' && s.ring >= 0) {
      const ex = (s.b[1] - s.a[1]) * kx, ey = (s.b[0] - s.a[0]) * ky, L = Math.hypot(ex, ey);
      if (L > 0) {
        const my = (s.a[0] + s.b[0]) / 2, mx = (s.a[1] + s.b[1]) / 2, ox = (-ey / L) * 8, oy = (ex / L) * 8; // 8 m to each side
        if (wet(my + oy / ky, mx + ox / kx) && wet(my - oy / ky, mx - ox / kx)) { mouths++; continue; }
      }
    }
    const g = [s.a[1] * kx, s.a[0] * ky, s.b[1] * kx, s.b[0] * ky]; segs.push(g);
    x0 = Math.min(x0, g[0], g[2]); x1 = Math.max(x1, g[0], g[2]); y0 = Math.min(y0, g[1], g[3]); y1 = Math.max(y1, g[1], g[3]);
  }
  segs.forEach((s, i) => {
    const a0 = Math.floor(Math.min(s[0], s[2]) / G), a1 = Math.floor(Math.max(s[0], s[2]) / G), b0 = Math.floor(Math.min(s[1], s[3]) / G), b1 = Math.floor(Math.max(s[1], s[3]) / G);
    for (let x = a0; x <= a1; x++) for (let y = b0; y <= b1; y++) { const k = x * 1000003 + y; let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(i); }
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
      for (const i of grid.get(cx * 1000003 + cy) || []) {
        const s = segs[i], ex = s[2] - s[0], ey = s[3] - s[1], den = d[0] * ey - d[1] * ex;
        if (Math.abs(den) < 1e-12) continue;
        const wx = s[0] - p[0], wy = s[1] - p[1], t = (wx * ey - wy * ex) / den, u = (wx * d[1] - wy * d[0]) / den;
        if (t > 1e-6 && u >= 0 && u <= 1 && t < best) best = t;
      }
      const tExit = Math.min(tmx, tmy);
      if (best <= tExit + 1e-9) return Math.min(best, cap);
      tCell = tExit;
      if (tmx < tmy) { tmx += tdx; cx += sx; } else { tmy += tdy; cy += sy; }
    }
    return cap;
  };
  return (idx._ray = { kx, ky, cast, box: [x0, y0, x1, y1], mouths });
}

const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]
  .map(([x, y, l]) => ({ x, y, l, d: [x / l, y / l] }));
// Smallest-first queue of [dist, ...] entries.
function heap() {
  const h = [];
  return {
    get size() { return h.length; },
    push(e) { let i = h.length; h.push(e); while (i > 0) { const j = (i - 1) >> 1; if (h[j][0] <= e[0]) break; h[i] = h[j]; i = j; } h[i] = e; },
    pop() {
      const top = h[0], e = h.pop(), n = h.length;
      if (n) { let i = 0; for (;;) { let j = 2 * i + 1; if (j >= n) break; if (j + 1 < n && h[j + 1][0] < h[j][0]) j++; if (h[j][0] >= e[0]) break; h[i] = h[j]; i = j; } h[i] = e; }
      return top;
    }
  };
}

// Distance to the Gulf by water, meters, on a 50 m grid: { C, at(x, y) } (at -> meters or undefined), plus stats.
export function gulfField(idx, opts = {}) {
  if (idx._gulf) return idx._gulf;
  const o = { blockM: 1000, cellM: 50, gulfM: 24000, maxCells: 6e6, ...opts };
  const { cast, box } = rayIndex(idx), B = o.blockM, C = o.cellM, t0 = Date.now();
  const dir = (deg) => [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)];
  const SEA = [135, 180, 225].map(dir), LAND = [315, 0, 45].map(dir);
  const bx0 = Math.floor(box[0] / B), bx1 = Math.floor(box[2] / B), by0 = Math.floor(box[1] / B), by1 = Math.floor(box[3] / B);
  const gulfBlock = new Map(), bk = (i, j) => i * 100003 + j;
  const isGulfBlock = (i, j) => {
    if (i < bx0 || i > bx1 || j < by0 || j > by1) return false;
    const k = bk(i, j); let v = gulfBlock.get(k);
    if (v === undefined) {
      const p = [(i + 0.5) * B, (j + 0.5) * B];
      // Open Gulf: 15 mi clear to the SE, S and SW, and a shore somewhere to the north (not a hole in the data).
      const sea = SEA.every((d) => cast(p, d, o.gulfM) >= o.gulfM - 1);
      v = !sea ? 0 : LAND.some((d) => cast(p, d, 120000) < 119999) ? 1 : 2; // 2 = open water with no shore in the data: never walked
      gulfBlock.set(k, v);
    }
    return v;
  };
  const dist = new Map(), ck = (i, j) => i * 1000003 + j, q = heap();
  let seeds = 0; const edgeBlock = new Set();
  for (let i = bx0; i <= bx1; i++) for (let j = by0; j <= by1; j++) {
    if (isGulfBlock(i, j) !== 1) continue;
    let edge = false; for (const n of N8) if (isGulfBlock(i + n.x, j + n.y) === 0 && i + n.x >= bx0 && i + n.x <= bx1 && j + n.y >= by0 && j + n.y <= by1) edge = true;
    if (!edge) continue;
    edgeBlock.add(bk(i, j));
    const ci = Math.floor(((i + 0.5) * B) / C), cj = Math.floor(((j + 0.5) * B) / C);
    dist.set(ck(ci, cj), 0); q.push([0, ci, cj]); seeds++;
  }
  const cx0 = Math.floor(box[0] / C), cx1 = Math.floor(box[2] / C), cy0 = Math.floor(box[1] / C), cy1 = Math.floor(box[3] / C);
  let done = 0;
  while (q.size && done < o.maxCells) {
    const [d, i, j] = q.pop(); if (d > dist.get(ck(i, j))) continue; done++;
    const p = [(i + 0.5) * C, (j + 0.5) * C];
    for (const n of N8) {
      const ni = i + n.x, nj = j + n.y; if (ni < cx0 || ni > cx1 || nj < cy0 || nj > cy1) continue;
      const bi = Math.floor(((ni + 0.5) * C) / B), bj = Math.floor(((nj + 0.5) * C) / B), gb = isGulfBlock(bi, bj), inGulf = gb !== 0;
      // Only the Gulf's edge blocks are walked (from their centers), never the open Gulf behind them.
      if (gb === 2 || (inGulf && !edgeBlock.has(bk(bi, bj)))) continue;
      const nd = d + n.l * C, k = ck(ni, nj), old = dist.get(k);
      if (old !== undefined && old <= nd) continue;
      if (cast(p, n.d, n.l * C + 0.01) < n.l * C) continue;
      dist.set(k, nd); q.push([nd, ni, nj]);
    }
  }
  const at = (x, y) => dist.get(ck(Math.floor(x / C), Math.floor(y / C)));
  return (idx._gulf = { C, at, stats: { seeds, cells: dist.size, ms: Date.now() - t0, full: !q.size } });
}

export function flowOut(idx, lat, lng, opts = {}) {
  const o = { localMi: 0.5, aimMi: 0.25, minRunM: 100, gulfEndM: 500, fineM: 12, maxFine: 60000, ...opts };
  const { kx, ky, cast } = rayIndex(idx), F = gulfField(idx, o.field), MI = 1609.34, C = o.fineM;
  const p0 = [lng * kx, lat * ky], ck = (i, j) => i * 1000003 + j;
  // Fine flood from the pin through the water, remembering each cell's way back.
  const seen = new Map([[ck(0, 0), { d: 0, x: p0[0], y: p0[1], from: null }]]), q = heap(); q.push([0, 0, 0]);
  let n = 0, best = null, here = Infinity;
  while (q.size && n < o.maxFine) {
    const [d, i, j] = q.pop(), c = seen.get(ck(i, j)); if (d > c.d) continue; n++;
    // The 50 m cell's value counts only when no bank lies between here and that cell's center.
    let g = F.at(c.x, c.y);
    if (g !== undefined) {
      const mx = (Math.floor(c.x / F.C) + 0.5) * F.C - c.x, my = (Math.floor(c.y / F.C) + 0.5) * F.C - c.y, L = Math.hypot(mx, my);
      if (L > 0.5 && cast([c.x, c.y], [mx / L, my / L], L + 0.01) < L) g = undefined; else g += L;
    }
    if (g !== undefined) {
      if (d <= 60) here = Math.min(here, g + d);
      const v = g + 0.9 * d; if (!best || v < best.v) best = { v, g, c };
    }
    if (d >= o.localMi * MI) continue;
    for (const nb of N8) {
      const k = ck(i + nb.x, j + nb.y), nd = d + nb.l * C, old = seen.get(k);
      if ((old && old.d <= nd) || cast([c.x, c.y], nb.d, nb.l * C + 0.01) < nb.l * C) continue;
      seen.set(k, { d: nd, x: c.x + nb.x * C, y: c.y + nb.y * C, from: c }); q.push([nd, i + nb.x, j + nb.y]);
    }
  }
  const mi = (m) => Math.round((m / MI) * 100) / 100;
  if (!best) return { deg: null, why: 'the water here does not reach the Gulf on the outline' };
  const gulfM = isFinite(here) ? here : best.g + best.c.d;
  // Within gulfEndM of the Gulf's edge the field only measures to a 1 km block's center, not a direction: no side.
  if (gulfM < o.gulfEndM) return { deg: null, why: 'the pin is at the Gulf end already', gulfMi: mi(gulfM) };
  // The way out has to gain on the Gulf: at least half of what was walked, over minRunM or more.
  if (best.c.d < o.minRunM || gulfM - best.g < 0.5 * best.c.d) return { deg: null, why: 'no clear way out from the pin', gulfMi: mi(gulfM) };
  let c = best.c; while (c.from && c.from.d >= o.aimMi * MI) c = c.from;
  const deg = Math.round(((Math.atan2(c.x - p0[0], c.y - p0[1]) * 180) / Math.PI + 360) % 360);
  return { deg, why: `the Gulf is ${mi(gulfM)} mi by water, this way`, gulfMi: mi(gulfM) };
}
