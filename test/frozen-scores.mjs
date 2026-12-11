/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
// Frozen scores (cleanup A, Dec 11): a fixed set of spots scored on a fixed grid of weather, for every species. A code
// cleanup must leave every number the same; test/frozen-scores.test.mjs fails if any score moves.
// Inputs are frozen copies, so hourly runs and config edits never move them: test/frozen/spots.json (the Dec 9 snapshot
// spots, score fields only, zone fixed at freeze time) and a pinned year (data age).
//
// A PR that MEANS to change scores (a rule change DJ picked) re-freezes in the same PR, and the PR says so:
//   node test/frozen-scores.mjs --update          rewrite test/frozen/scores.json from the current engine
//   node test/frozen-scores.mjs --freeze-spots    also re-copy spots from snapshots/candidates.json (spot list PRs)
// Scope: engine.js scoring (scoreSpot over each spot's stations, best station kept, as the page does). The page's
// per-spot shoreline fetch and learning bias are not in it; the phone gate and smoke check cover the page.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const DIR = new URL('./frozen/', import.meta.url);
export const YEAR = 2026;

const KEEP = ['id', 'lat', 'lng', 'type', 'bottom', 'depthShallowFt', 'depthDeepFt', 'depthKnown', 'depthQuality', 'chartFt', 'orientationDeg', 'fetchMi', 'drain', 'vintage', 'origin', 'status', 'confidence', 'stations', 'depthMeasured', 'depthSurvey', 'depthMeasuredShare', 'flowOutDeg', 'passMi', 'fetchByDir'];

function milesBetween(a, b) {
  const R = 3958.8, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function freezeSpots() {
  const snap = JSON.parse(readFileSync(new URL('../snapshots/candidates.json', import.meta.url), 'utf8'));
  const areas = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8')).areas;
  const spots = snap.candidates.map((s) => {
    const o = {}; for (const k of KEEP) if (s[k] !== undefined) o[k] = s[k];
    let best = null, bd = Infinity; for (const a of areas) { const d = milesBetween([s.lat, s.lng], a.center); if (d < bd) { bd = d; best = a.id; } }
    o.zone = best; return o;
  });
  writeFileSync(new URL('spots.json', DIR), JSON.stringify({ from: 'snapshots/candidates.json ' + snap.generated, spots }) + '\n');
}

// 576 weather cases: wind speed x direction x tide x front phase x water temp; window and month rotate through the grid.
export function cases() {
  const out = []; let i = 0;
  for (const windMph of [5, 12, 18, 24]) for (const windFromDeg of [0, 90, 180, 300]) for (const tideStage of ['rising', 'falling', 'slack'])
    for (const phase of ['pre', 'post', 'stable', 'warming']) for (const waterF of [52, 64, 80]) {
      out.push({ windMph, windFromDeg, tideStage, phase, waterF, window: ['dawn', 'midday', 'afternoon', 'evening'][i % 4], month: [12, 3, 6, 9][(i >> 2) % 4],
        cloud: 0.3, tideRangeFt: 1.1, tideChanges: i % 2 ? 4 : 2, hoursSinceFront: phase === 'post' ? 30 : null, hoursToFront: phase === 'pre' ? 18 : null,
        pressureTrend: phase === 'pre' ? 'falling' : phase === 'post' ? 'rising' : 'steady', sunnyWarmDays: phase === 'warming' ? 3 : 0, horizonDays: i % 5 });
      i++;
    }
  return out;
}

function scoreBest(s, c, conf) {
  if (!s.stations || s.stations.length < 2) return P.scoreSpot(s, c, conf, {});
  let best = null;
  s.stations.forEach((st, idx) => { const v = { ...s, ...st, stationIdx: idx }; const r = P.scoreSpot(v, c, conf, {}); if (!best || r.score > best.score) best = r; });
  return best;
}

// Per species and case: a hash of every spot's score (to 0.01) and the top 10 as id:score, for a readable diff.
export function compute() {
  const spots = JSON.parse(readFileSync(new URL('spots.json', DIR), 'utf8')).spots;
  const out = {};
  for (const sp of P.SPECIES_LIST) {
    const conf = { ...P.DEFAULT_CONFIG, species: sp, year: YEAR };
    out[sp] = cases().map((c0) => {
      const rows = spots.map((s) => { const c = { ...c0, zone: s.zone }; const r = scoreBest(s, c, conf); return [s.id, Math.round(r.score * 100) / 100]; });
      const hash = createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
      const top = rows.slice().sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 3).map((r) => r[0] + ':' + r[1]);
      return { hash, top };
    });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.argv.includes('--freeze-spots')) freezeSpots();
  if (process.argv.includes('--update') || process.argv.includes('--freeze-spots')) {
    writeFileSync(new URL('scores.json', DIR), JSON.stringify({ year: YEAR, cases: cases().length, species: compute() }) + '\n');
    console.log('frozen scores rewritten: test/frozen/scores.json');
  } else console.log('usage: node test/frozen-scores.mjs --update | --freeze-spots');
}
