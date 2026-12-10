// Headless browser smoke check of the page, for CI before merge (local build) and after deploy (live site).
// Usage: node test/smoke.mjs <url> [--sw]
// Fails (exit 1) on: any page error or console error (other than third-party tile loads), no map tiles drawn,
// no ranked spots, no flounder suggestions, or (with --sw) no active service worker.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], wantSw = process.argv.includes('--sw');
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); // PW_CHANNEL=chrome: the runner's own Chrome, no download
const p = await b.newPage({ viewport: { width: 1300, height: 850 } });
const errors = [], tileFails = [];
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
p.on('requestfailed', (r) => { const u = r.url(); if (!/^https?:\/\/[^/]*github\.io|localhost|127\.0\.0\.1/.test(u)) tileFails.push(u.slice(0, 120)); else errors.push('requestfailed: ' + u); });
p.on('response', (r) => { const u = r.url(); if (/localhost|127\.0\.0\.1|github\.io/.test(u) && r.status() >= 400 && !/favicon/.test(u)) errors.push(`HTTP ${r.status()} ${u}`); });
const out = { url };
try {
  await p.goto(url, { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length >= 4, null, { timeout: 30000 }).catch(() => {});
  out.tiles = await p.locator('.leaflet-tile-loaded').count();
  out.base = await p.evaluate(() => { const a = document.querySelector('.leaflet-control-attribution'); return a ? a.textContent.slice(0, 80) : null; });
  out.baseMenu = await p.$$eval('.leaflet-control-layers-base label', (ls) => ls.map((l) => l.textContent.trim()));
  out.riverLine = await p.evaluate(() => /River flow/.test(document.getElementById('summary').textContent));
  out.alerts = await p.evaluate(() => document.getElementById('alerts').textContent.trim());
  out.currentLine = await p.evaluate(() => /Current, /.test(document.getElementById('summary').textContent));
  await p.waitForTimeout(1500);
  await p.click('[data-cv="detail"]').catch(() => {}); // bite bars are drawn in the Detail view
  for (const sp of ['trout', 'redfish', 'flounder']) {
    await p.click(`[data-sp="${sp}"]`); await p.waitForTimeout(500);
    out[sp] = { cards: await p.locator('#spots .spot').count(), pins: await p.locator('.spotpin').count(), curveBars: await p.locator('#curve .cb').count(), curve: (await p.locator('#curve .tl-best').textContent().catch(() => '')) || '', bait: (await p.locator('#curve .tl-bait').textContent().catch(() => '')) || '', water: /Water \d+ F/.test((await p.locator('#curve .tl-foot').textContent().catch(() => '')) || ''), dayScores: await p.locator('#days .dscore').count(), curveScores: await p.evaluate(() => [...document.querySelectorAll('#curve .cb')].map((e) => ((e.querySelector('title') || {}).textContent || '').match(/score (\d+)/)?.[1] || null).join(' ')) };
  }
  // Heat zones (DJ, Dec 7): pins hide below zoom 11 while zones are on, so count the zone shapes, then zoom in for pins.
  await p.click('[data-sp="trout"]'); await p.waitForTimeout(400);
  out.heat = { shapes: await p.locator('.leaflet-heat-pane path').count(), legend: await p.locator('#maplegend').count() };
  await p.evaluate(() => { const m = window.__bpMap; if (m) m.setZoom(Math.max(11, m.getZoom())); }); await p.waitForTimeout(800);
  out.heat.pinsZoom11 = await p.locator('.spotpin').count(); out.heat.fish = await p.locator('.fishmark').count(); out.heat.windbox = await p.locator('#windbox:not([hidden])').count();
  // Night 20-06 tab (DJ, Dec 8): trout ranked and the night card drawn.
  const nightBtn = p.locator('#win [data-w="night"]');
  if (await nightBtn.isVisible().catch(() => false)) {
    await p.click('[data-sp="trout"]'); await nightBtn.click(); await p.waitForTimeout(500);
    out.night = { cards: await p.locator('#spots .spot').count(), curveBars: await p.locator('#curve .cb').count(), conf: await p.locator('#curve .tl-conf').count() };
  }
  // Zoom out to the whole region so every zone's suggestions are in view.
  await p.evaluate(() => { const m = window.__bpMap; if (m) m.setZoom(8); });
  await p.waitForTimeout(800);
  await p.click('[data-sp="flounder"]'); await p.waitForTimeout(500);
  out.flounderRegion = await p.locator('#spots .spot').count();
  // Habitat layers (oyster reef, seagrass): offered when data/habitat.json lists them; off and not loaded at page load.
  out.habitat = await p.evaluate(() => { const h = window.__bpHabitat; if (!h) return null; const o = {}; for (const k of Object.keys(h)) o[k] = { polygons: h[k].polygons, kb: h[k].kb, loaded: h[k].loaded }; return o; });
  // Charted hazards and spoil areas: offered when data/hazards-index.json exists; off and not loaded at page load.
  out.hazards = await p.evaluate(() => { const h = window.__bpHaz; if (!h) return null; const o = {}; for (const k of Object.keys(h)) o[k] = { n: h[k].n, kb: h[k].kb, loaded: h[k].loaded }; return o; });
  // Latest satellite overlay (display only): offered when data/satellite.json has a pass; turn it on and count tiles.
  out.satellite = await p.evaluate(() => window.__bpSat ? { label: window.__bpSat.label, ids: window.__bpSat.pass.ids.length } : null);
  if (out.satellite) {
    await p.evaluate(() => { const m = window.__bpMap; m.addLayer(window.__bpSat.layer); m.setView([29.25, -94.9], 11); });
    await p.waitForFunction(() => { let n = 0; document.querySelectorAll('.leaflet-tile-loaded').forEach((t) => { if (/Sentinel2\/ImageServer/.test(t.src)) n++; }); return n >= 2; }, null, { timeout: 30000 }).catch(() => {});
    out.satellite.tiles = await p.evaluate(() => [...document.querySelectorAll('.leaflet-tile-loaded')].filter((t) => /Sentinel2\/ImageServer/.test(t.src)).length);
    await p.evaluate(() => window.__bpMap.removeLayer(window.__bpSat.layer));
  }
  // Bottom depth overlay (NOAA BlueTopo via nowCOAST WMS, display only): turn it on over West Bay and count tiles.
  out.bottom = await p.evaluate(() => !!window.__bpBottom);
  if (out.bottom) {
    await p.evaluate(() => { const m = window.__bpMap; m.addLayer(window.__bpBottom.shaded); m.setView([29.2, -95.0], 12); });
    await p.waitForFunction(() => { let n = 0; document.querySelectorAll('.leaflet-tile-loaded').forEach((t) => { if (/nowcoast\.noaa\.gov/.test(t.src) && /bathymetry/.test(t.src)) n++; }); return n >= 2; }, null, { timeout: 30000 }).catch(() => {});
    out.bottom = { tiles: await p.evaluate(() => [...document.querySelectorAll('.leaflet-tile-loaded')].filter((t) => /nowcoast\.noaa\.gov/.test(t.src) && /bathymetry/.test(t.src)).length) };
    await p.evaluate(() => window.__bpMap.removeLayer(window.__bpBottom.shaded));
  }
  if (wantSw) out.sw = await p.evaluate(() => Promise.race([navigator.serviceWorker.ready.then((r) => !!r.active), new Promise((res) => setTimeout(() => res(false), 15000))]));
} catch (e) { errors.push('smoke: ' + e.message); }
out.errors = errors; out.thirdPartyTileFails = tileFails.length;
const fails = [];
if (errors.length) fails.push('errors');
if (!(out.tiles >= 4)) fails.push('no map tiles');
if (!out.trout || !(out.trout.cards + out.redfish.cards > 0)) fails.push('no ranked spots');
// Today's chart starts 4 h before now (DJ, Dec 8), so late in the day it can hold as few as 5 hourly bars.
if (out.trout && out.trout.cards > 0 && !(out.trout.curveBars >= 5)) fails.push('no bite curve');
if (out.night && out.night.cards > 0 && !(out.night.curveBars >= 5 && out.night.conf === 1)) fails.push('night card not drawn');
if (out.trout && out.trout.cards > 0 && !(out.trout.dayScores >= 3)) fails.push('no day scores');
// Throw line needs a water temp; a down or stale gauge shows "Water n/a" and no line, which is not a failure.
if (out.trout && out.trout.cards > 0 && out.trout.water && !/^Throw: /.test(out.trout.bait)) fails.push('no Throw line on the spot card');
if (!(out.flounderRegion > 0) && !(out.flounder && out.flounder.cards > 0)) fails.push('no flounder spots');
if (wantSw && !out.sw) fails.push('no service worker');
if (/Old data/.test(out.alerts || '')) fails.push('stale data banner');
if (/Esri imagery did not load/.test(out.alerts || '') && /github\.io/.test(url)) fails.push('Esri fell back on the live site');
if ((out.baseMenu || []).some((x) => /USGS/.test(x))) fails.push('USGS in layer menu');
if (out.satellite && !(out.satellite.tiles >= 2)) fails.push('satellite layer drew no tiles');
if (!out.bottom || !(out.bottom.tiles >= 2)) fails.push('bottom depth layer drew no tiles');
out.result = fails.length ? 'FAIL: ' + fails.join(', ') : 'PASS';
console.log(JSON.stringify(out, null, 1));
await b.close();
process.exit(fails.length ? 1 : 0);
