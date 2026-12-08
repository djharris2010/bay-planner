import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toCsv, toSummary } from '../collector/snapshot.mjs';

const doc = {
  generated: '2026-12-07T00:00:00Z', problems: ['Dropped grass at 1, 2: edge charted as drying'],
  candidates: [
    { id: 'cand-reef-29_5_-94_8', type: 'shell_edge', area: 'lower_gb', name: 'Reef edge, "Lower" GB', lat: 29.5, lng: -94.8, depthShallowFt: 5, depthDeepFt: 8, depthKnown: true, basis: 'Mapped reef, 12 acres' },
    { id: 'cand-pass-29_0_-95_1', type: 'cut', area: 'san_luis', name: 'Cold Pass', lat: 29.07, lng: -95.14, depthKnown: false, stations: [{}, {}] }
  ]
};

test('snapshot CSV has a header plus one row per spot and quotes commas and quotes', () => {
  const lines = toCsv(doc).trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^id,kind,type,area,name,lat,lng/);
  assert.match(lines[1], /"Reef edge, ""Lower"" GB"/);
  assert.match(lines[2], /^cand-pass-29_0_-95_1,pass,cut,san_luis,Cold Pass,/);
});

test('snapshot summary counts spots by zone and kind and lists problems', () => {
  const s = toSummary(doc);
  assert.match(s, /2 spots, 1 with known depth/);
  assert.match(s, /\| lower_gb \| 1 \| 0 \| 0 \| 0 \| 0 \| 0 \| 1 \|/);
  assert.match(s, /\| san_luis \| 0 \| 0 \| 0 \| 0 \| 1 \| 0 \| 1 \|/);
  assert.match(s, /- Dropped grass/);
});

test('named passes in config are inside the coverage area, named and sourced', () => {
  const cfg = JSON.parse(readFileSync(new URL('../site/config.json', import.meta.url)));
  const list = cfg.namedPasses.list;
  assert.ok(list.length >= 5);
  for (const p of list) {
    assert.ok(p.name && p.src, `name and source for ${JSON.stringify(p)}`);
    const [[s, w], [n, e]] = cfg.region.bounds;
    assert.ok(p.lat > s && p.lat < n && p.lng > w && p.lng < e, `${p.name} inside the coverage box`);
    const r = (cfg.regions || []).find((x) => { const [[rs, rw], [rn, re]] = x.bounds; return p.lat > rs && p.lat < rn && p.lng > rw && p.lng < re; });
    assert.ok(r, `${p.name} inside a region box`);
  }
  assert.ok(!list.some((p) => /rollover/i.test(p.name)), 'Rollover Pass is closed (GLO, 2020)');
});
