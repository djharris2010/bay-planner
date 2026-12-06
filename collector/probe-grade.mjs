// Temporary: grade live suggested spots against current conditions.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const base = 'https://djharris2010.github.io/bay-planner/';
const J = async (p) => (await fetch(base + p + '?x=' + Date.now())).json();
const [cfg, cand, data, sat] = await Promise.all([J('config.json'), J('data/candidates.json'), J('data/latest.json'), J('data/satellite.json').catch(() => null)]);
const C = cand.candidates;
console.log('GEN', cand.generated, 'n', C.length, 'demCheck', JSON.stringify(cand.demCheck), 'data', data.generatedAt, data.startDate);
const by = (f) => C.reduce((m, c) => (m[f(c)] = (m[f(c)] || 0) + 1, m), {});
console.log('TYPE', JSON.stringify(by((c) => c.type)), 'ZONE', JSON.stringify(by((c) => c.area || '?')));
console.log('DEPTHQ', JSON.stringify(by((c) => c.depthQuality)), 'KNOWN', C.filter((c) => c.depthKnown).length);
const dd = C.map((c) => c.depthDeepFt), ds = C.map((c) => c.depthShallowFt);
console.log('DEPTH deep min/med/max', Math.min(...dd), dd.sort((a, b) => a - b)[dd.length >> 1], Math.max(...dd), 'shallow<=0:', ds.filter((x) => x <= 0).length);
console.log('BOTTOM', JSON.stringify(by((c) => c.bottom)));
// conditions per area per day
const miles = (a, b) => { const R = 3958.8, r = Math.PI / 180, dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r; const h = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const zoneOf = (lat, lng) => cfg.areas.reduce((b, a) => (miles([lat, lng], a.center) < miles([lat, lng], b.center) ? a : b)).id;
const passes = [];
for (const g of cfg.gulfPasses.list) { if (g.current) { const s = cfg.currents.stations.find((x) => x.id === g.current); if (s) passes.push([s.lat, s.lng]); } else for (const a of Object.values(data.areas)) { const s = (a.nearbyStations || []).find((x) => x.id === g.station); if (s) { passes.push([s.lat, s.lng]); break; } } }
const built = {};
for (const a of cfg.areas) { const d = data.areas[a.id]; if (d && d.hourly) built[a.id] = P.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] }, { startDate: data.startDate, center: a.center, utcOffsetH: -6, zone: a.id, flounderRun: d.flounderRun || null }); }
for (const a of cfg.areas) { const d = data.areas[a.id] || {}; const b = built[a.id]; if (!b) continue; const w = b.days[0].windows.dawn; console.log('COND', a.id, 'water', d.waterF && d.waterF[0], 'wind', Math.round(w.windMph), Math.round(w.windFromDeg), 'phase', w.phase, 'tide', w.tideStage, b.days[0].summary.tide && b.days[0].summary.tide.changes, 'run', w.flounderRun, JSON.stringify(d.flounderRun || null)); }
for (const day of [0, 1]) for (const sp of ['trout', 'redfish', 'flounder']) for (const win of ['dawn', 'afternoon']) {
  const rows = [];
  for (const s0 of C) {
    const area = s0.area || zoneOf(s0.lat, s0.lng); const b = built[area]; if (!b) continue; const c = b.days[day].windows[win];
    if (!P.fitsSpecies(s0, sp, c.waterF)) continue;
    let best = null;
    for (const st of (s0.stations && s0.stations.length ? s0.stations : [s0])) {
      const v = Object.assign({}, s0, st); v.passMi = Math.min(...passes.map((p) => miles([v.lat, v.lng], p)));
      const r = P.scoreSpot(v, c, Object.assign({}, P.DEFAULT_CONFIG, { species: sp }), null);
      if (!best || r.score > best.score) best = r;
    }
    rows.push(best);
  }
  rows.sort((x, y) => y.score - x.score);
  console.log(`TOP day${day} ${sp} ${win}: fit ${rows.length}`);
  rows.slice(0, 6).forEach((r) => console.log(`  ${Math.round(r.score)} | ${r.spot.name} | ${r.spot.type}/${r.spot.bottom} ${r.spot.depthShallowFt}-${r.spot.depthDeepFt}ft ${r.spot.depthQuality} | ${r.spot.lat.toFixed(4)},${r.spot.lng.toFixed(4)} | rm ${r.researchMult.toFixed(2)} | ${r.why.slice(0, 3).map((w) => w.t).join(' / ').slice(0, 260)}`));
}
console.log('SAMPLE basis:'); C.filter((_, i) => i % 22 === 0).forEach((c) => console.log('  ', c.type, c.name, '|', (c.basis || '').slice(0, 300)));
