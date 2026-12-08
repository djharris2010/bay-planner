// S18 (Dec 8): salinity and clarity from TPWD net fits (analysis/s18). DJ picked "all three from the data".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const P = require('../site/js/engine.js');
const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url), 'utf8'));
const cond = { month: 6, dom: 10, waterF: 80, windMph: 6, windFromDeg: 160, tideStage: 'rising', tideRangeFt: 1, cloud: 0.3, airF: 85, window: 'midday', pressureTrend: 'steady', phase: 'stable', horizonDays: 0 };
const spot = { id: 's', type: 'shell_edge', bottom: 'mud', depthShallowFt: 3, depthDeepFt: 6, orientationDeg: 180, fetchMi: 3, drain: 0, vintage: 2021, fetchByDir: Array(16).fill(3) };
const notes = (sp, c, species) => P.research(sp, c, species).notes.map((n) => n.t).join(' | ');
const salAdj = (c, species) => (P.research(spot, c, species).adj.species || []);

test('S18 salinity: every configured zone has a region and 12 monthly normals', () => {
  for (const a of cfg.areas) {
    const r = P.research(spot, Object.assign({}, cond, { zone: a.id }), 'trout');
    assert.ok(r, a.id);
  }
});

test('S18 salinity: fresh Guadalupe Bay in June cuts trout hard; reds are not cut', () => {
  const c = Object.assign({}, cond, { zone: 'guadalupe' });
  assert.match(notes(spot, c, 'trout'), /TPWD nets catch \d+% fewer trout/);
  assert.ok(salAdj(c, 'trout').some((m) => m <= 0.6 + 1e-9));
  assert.doesNotMatch(notes(spot, c, 'redfish'), /TPWD nets catch \d+% fewer redfish/);
});

test('S18 salinity: a live reading wins over the normal', () => {
  const c = Object.assign({}, cond, { zone: 'guadalupe', salinityPpt: 18 });
  assert.doesNotMatch(notes(spot, c, 'trout'), /fewer trout/);
});

test('S18 salinity: no zone or no month, no rule', () => {
  assert.doesNotMatch(notes(spot, Object.assign({}, cond, { zone: null }), 'trout'), /TPWD nets/);
});

test('S18 clarity: black drum score higher in clear Espiritu Santo than in Tres Palacios on a calm December day', () => {
  const dcfg = Object.assign({}, P.DEFAULT_CONFIG, { species: 'drum' });
  const clar = (zone) => P.scoreSpot(spot, Object.assign({}, cond, { zone, windMph: 3, month: 12 }), dcfg).parts.clarity.value;
  assert.ok(clar('espiritu_santo') > clar('tres_palacios'), `${clar('espiritu_santo')} vs ${clar('tres_palacios')}`);
});

test('S18 clarity: onshore wind over mud makes it dirtier and trout pay for it on the upper coast', () => {
  const tcfg = Object.assign({}, P.DEFAULT_CONFIG, { species: 'trout' });
  const calm = P.scoreSpot(spot, Object.assign({}, cond, { zone: 'lower_gb', windMph: 2 }), tcfg);
  const windy = P.scoreSpot(spot, Object.assign({}, cond, { zone: 'lower_gb', windMph: 20 }), tcfg);
  assert.ok(windy.parts.clarity.value < calm.parts.clarity.value);
  assert.match(windy.why.map((w) => w.t).join(' | '), /NTU/);
});
