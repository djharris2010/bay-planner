// Phone-size merge gate (DJ, Dec 8): the page at DJ's phone size (iPhone Pro Max, 440 x 956 CSS px at 3x), on real data, with screenshots, before any
// map or scoring merge. Usage: node test/phone-gate.mjs <url> [outDir]
// Checks: no page errors; the map draws tiles; numbered pins show from zoom 11; every numbered pin has its fish marker
// by it (GLOW_MI); zooming in on the #1 fish keeps that zone on the visible part of the map (above the bottom panel).
// GATE_STRICT=1 makes the fish checks fail the run; without it they are reported as warnings.
// Screenshots go to outDir as PNG (CI uploads them) and are also printed as base64 JPEG between GATE_SHOT markers,
// because cloud sessions can read the job log but cannot download artifacts.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2], outDir = process.argv[3] || 'gate-shots', strict = process.env.GATE_STRICT === '1', GLOW_MI = 0.3;
mkdirSync(outDir, { recursive: true });
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ctx = await b.newContext({ viewport: { width: 440, height: 956 }, deviceScaleFactor: 3,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1', isMobile: true, hasTouch: true });
const p = await ctx.newPage();
const errors = [], warns = [], fails = [], out = { url, viewport: '440x956 @3x (iPhone Pro Max)', strict };
p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
const settle = (ms = 1200) => p.waitForTimeout(ms);
async function shot(name) {
  await p.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length >= 4, null, { timeout: 15000 }).catch(() => {});
  await settle(1500);
  writeFileSync(`${outDir}/${name}.png`, await p.screenshot());
  const jpg = (await p.screenshot({ type: 'jpeg', quality: 40 })).toString('base64');
  console.log(`GATE_SHOT_BEGIN ${name}`); for (let i = 0; i < jpg.length; i += 4000) console.log(jpg.slice(i, i + 4000)); console.log(`GATE_SHOT_END ${name}`);
}
// What is on the visible part of the map (not under the bottom panel): pins and fish with their map positions.
const scene = () => p.evaluate(() => {
  const m = window.__bpMap, box = m.getContainer().getBoundingClientRect(), side = document.getElementById('side');
  let bottom = box.bottom; if (side && side.offsetParent !== null) { const r = side.getBoundingClientRect(); if (r.top > box.top + 60 && r.top < box.bottom) bottom = r.top; }
  const grab = (sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, ll = m.containerPointToLatLng([x - box.x, y - box.y]);
    const sc = e.querySelector('[data-score]'); return { t: e.textContent.trim(), score: sc ? +sc.dataset.score : null, lat: ll.lat, lng: ll.lng, seen: x > box.x && x < box.right && y > box.y && y < bottom }; });
  const c = m.getCenter(), pxPerMi = Math.abs(m.latLngToContainerPoint([c.lat + 1 / 69.05, c.lng]).y - m.latLngToContainerPoint(c).y);
  return { pxPerMi, zoom: m.getZoom(), pins: grab('.spotpin'), fish: grab('.fishmark'), windbox: !!document.querySelector('#windbox:not([hidden])') };
});
const miles = (a, b2) => Math.hypot((a.lat - b2.lat) * 69.05, (a.lng - b2.lng) * 69.17 * Math.cos(a.lat * Math.PI / 180));
// Put a point in the middle of the part of the map the bottom panel does not cover, as a pinch on it would
// (the map's own center sits at the panel's top edge on a phone).
const centerOn = async (la, ln, z) => { await p.evaluate(([la2, ln2, z2]) => { const m = window.__bpMap, box = m.getContainer().getBoundingClientRect(), side = document.getElementById('side'); let bottom = box.bottom;
  if (side && side.offsetParent !== null) { const r = side.getBoundingClientRect(); if (r.top > box.top + 60 && r.top < box.bottom) bottom = r.top; }
  m.setView([la2, ln2], z2, { animate: false }); m.panBy([0, (box.height - (bottom - box.top)) / 2], { animate: false }); }, [la, ln, z]); await settle(); };
const flag = (msg) => (strict ? fails : warns).push(msg);
try {
  await p.goto(url, { waitUntil: 'load', timeout: 60000 });
  await p.waitForFunction(() => document.querySelectorAll('.leaflet-tile-loaded').length >= 4, null, { timeout: 30000 }).catch(() => {});
  out.tiles = await p.locator('.leaflet-tile-loaded').count();
  if (!(out.tiles >= 4)) fails.push('no map tiles at phone size');
  // The water temp box was removed (PR 106): no line in the page code may still point to it (review, Dec 9).
  if (await p.evaluate(() => fetch('js/app.js').then((r) => r.text()).then((t) => /Enter it under/.test(t)).catch(() => false))) fails.push('app.js still points to the removed water temp box');
  // All fish is the species at page load (DJ, Dec 9 20:37 CT: trout took an extra click on non-trout days).
  out.speciesAtLoad = await p.evaluate(() => [...document.querySelectorAll('[data-sp][aria-pressed="true"]')].map((b) => b.dataset.sp).join(','));
  if (out.speciesAtLoad !== 'both') fails.push('species at load is not All fish: ' + out.speciesAtLoad);
  await shot('0-open-all-fish');
  await p.click('[data-sp="trout"]').catch(() => {}); await settle(800);
  await shot('1-open');
  // Zoomed out to the bay: the numbered top 10 keep their glow and fish, and ranks 11-40 at the cutoff or better show
  // as small dim marks (at most 30). The marks are gone once the numbered pins show (zoom 11+).
  {
    await p.evaluate(() => window.__bpMap.setView([29.42, -94.82], 10, { animate: false })); await settle(1500);
    const u = await p.evaluate(() => ({ n: window.__bpUnder, drawn: document.querySelectorAll('.undermark').length, top: (window.__bpTop || []).length, fish: document.querySelectorAll('.fishmark').length }));
    out.bayZoom = u;
    if (u.n > 30 || u.drawn !== u.n) fails.push('bay zoom: ' + u.drawn + ' dim marks drawn for ' + u.n + ' spots (cap 30)');
    await shot('bay-zoom');
    await p.evaluate(() => window.__bpMap.setZoom(11, { animate: false })); await settle(1200);
    const u2 = await p.evaluate(() => ({ n: window.__bpUnder, drawn: document.querySelectorAll('.undermark').length }));
    if (u2.n !== 0 || u2.drawn !== 0) fails.push('dim marks still drawn at zoom 11');
  }
  // Overlays (DJ, Dec 9: on by default). At load every offered overlay is ticked. Seagrass draws at every zoom; reef
  // and channel edges from zoom 11; hazards and spoil from zoom 13, and those files are fetched only on reaching that
  // zoom. Unticking clears a layer; ticking brings it back. Frames on imagery for the review.
  {
    const st = () => p.evaluate(() => { const o = {}, m = window.__bpMap, h = window.__bpHabitat || {}, z = window.__bpHaz || {}, s = window.__bpStruct;
      for (const k of Object.keys(h)) o[k] = { loaded: h[k].loaded, drawn: h[k].drawn, n: h[k].polygons, kb: h[k].kb, ms: h[k].ms == null ? null : h[k].ms, on: m.hasLayer(h[k].group) };
      if (s) o.struct = { loaded: true, drawn: s.drawn, n: s.shapes, on: m.hasLayer(s.group) };
      for (const k of Object.keys(z)) o[k] = { loaded: h && z[k].loaded, drawn: z[k].drawn, n: z[k].n, kb: z[k].kb, ms: z[k].ms == null ? null : z[k].ms, on: m.hasLayer(z[k].group) };
      return o; });
    const tick = (on) => p.evaluate((on) => { document.querySelectorAll('.leaflet-control-layers-overlays label').forEach((l) => { if (/^\s*(Oyster reef \(TPWD|Seagrass \(TPWD|Channel edges, jetties|Charted hazards \(NOAA|Spoil areas \(NOAA)/.test(l.textContent)) { const i = l.querySelector('input'); if (i.checked !== on) i.click(); } }); }, on);
    const view = async (name, ll, z) => { await p.evaluate(([ll, z]) => { window.__bpMap.setView(ll, z, { animate: false }); }, [ll, z]); await settle(3000); const s = await st(); out.overlays[name] = s; await shot(name); return s; };
    const s0 = await st(), kinds = Object.keys(s0), ZOOM = { grass: 0, reef: 11, struct: 11, haz: 13, spoil: 13 };
    out.overlays = { offered: kinds, atLoad: s0 };
    for (const k of ['reef', 'grass', 'haz', 'spoil']) if (!s0[k]) warns.push('overlay not offered this run: ' + k);
    if (kinds.some((k) => !s0[k].on)) fails.push('an overlay is not ticked at page load: ' + JSON.stringify(s0));
    const check = (name, s, z) => { for (const k of kinds) { const want = z >= ZOOM[k]; if (want ? !(s[k].loaded && s[k].drawn > 0 && s[k].drawn === s[k].n) : s[k].drawn !== 0) fails.push('overlay ' + k + ' wrong at ' + name + ' (zoom ' + z + '): ' + JSON.stringify(s[k])); } };
    await p.evaluate(() => { document.querySelector('.leaflet-control-layers').classList.add('leaflet-control-layers-expanded'); }); await settle(300); await shot('ovl-menu-default');
    await p.evaluate(() => { document.querySelector('.leaflet-control-layers').classList.remove('leaflet-control-layers-expanded'); });
    check('ovl-bay-z10', await view('ovl-bay-z10', [29.35, -94.85], 10), 10);
    if (s0.haz && (await st()).haz.loaded) fails.push('hazard file fetched before zoom 13');
    check('ovl-galveston-z11', await view('ovl-galveston-z11', [29.45, -94.85], 11), 11);
    check('ovl-westbay-z12', await view('ovl-westbay-z12', [29.20, -95.03], 12), 12);
    check('ovl-galveston-z13', await view('ovl-galveston-z13', [29.50, -94.72], 13), 13);
    check('ovl-westbay-z13', await view('ovl-westbay-z13', [29.277, -94.973], 13), 13);
    check('ovl-westbay-z15', await view('ovl-westbay-z15', [29.277, -94.973], 15), 15);
    await tick(false); await settle(500);
    const s1 = await st(); if (kinds.some((k) => s1[k].drawn !== 0 || s1[k].on)) fails.push('overlays stayed after unticking: ' + JSON.stringify(s1));
    await shot('ovl-all-off-z15');
    // Unticks are remembered on this device (DJ, Dec 9 19:58 CT): a second load of the page comes up with the same
    // overlays off, nothing drawn for them and no overlay file fetched; ticking again clears the memory.
    {
      const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('bayplanner.overlaysoff.v1') || '[]'));
      const q = await ctx.newPage(), got = [];
      q.on('request', (r) => { if (/habitat-(reef|grass)\.json|hazards\.json/.test(r.url())) got.push(r.url().split('/').pop()); });
      await q.goto(url, { waitUntil: 'domcontentloaded' }); await q.waitForFunction(() => window.__bpT && window.__bpT.pins && window.__bpHaz && window.__bpStruct, null, { timeout: 30000 }).catch(() => {});
      await q.evaluate(() => { window.__bpMap.setView([29.277, -94.973], 15, { animate: false }); }); await q.waitForTimeout(2500);
      const s2 = await q.evaluate(() => { const o = {}, m = window.__bpMap, h = window.__bpHabitat || {}, z = window.__bpHaz || {}, s = window.__bpStruct;
        for (const k of Object.keys(h)) o[k] = { on: m.hasLayer(h[k].group), drawn: h[k].drawn }; if (s) o.struct = { on: m.hasLayer(s.group), drawn: s.drawn };
        for (const k of Object.keys(z)) o[k] = { on: m.hasLayer(z[k].group), drawn: z[k].drawn };
        o.ticked = [...document.querySelectorAll('.leaflet-control-layers-overlays input')].filter((i) => i.checked).length; return o; });
      await q.close();
      out.overlays.remembered = { saved, secondLoad: s2, fetched: got };
      if (kinds.some((k) => !saved.includes(k))) fails.push('unticks not saved: ' + JSON.stringify(saved));
      if (kinds.some((k) => !s2[k] || s2[k].on || s2[k].drawn !== 0)) fails.push('unticked overlays came back on the second load: ' + JSON.stringify(s2));
      if (got.length) fails.push('second load fetched overlay files while all were unticked: ' + got.join(', '));
    }
    await tick(true); await settle(1500);
    check('reticked', await st(), 15);
    { const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('bayplanner.overlaysoff.v1') || '[]')); out.overlays.remembered.afterRetick = saved; if (saved.length) fails.push('ticking the overlays back on left unticks saved: ' + JSON.stringify(saved)); }
  }
  // One-tap bottom depth button (DJ, Dec 9): sits above the location button, off at load, turns the shaded depth
  // layer on and off, and the layer-menu tick follows it.
  {
    const dst = () => p.evaluate(() => { const b = document.getElementById('depthbtn'), l = document.getElementById('locate'), bt = window.__bpBottom; if (!b || !bt) return null;
      const r = b.getBoundingClientRect(), lr = l ? l.getBoundingClientRect() : null; let menu = null;
      document.querySelectorAll('.leaflet-control-layers-overlays label').forEach((x) => { if (/^\s*Bottom depth, shaded/.test(x.textContent)) menu = x.querySelector('input').checked; });
      return { state: b.dataset.state, on: window.__bpMap.hasLayer(bt.shaded), menu, w: Math.round(r.width), h: Math.round(r.height), aboveLocate: lr ? r.bottom <= lr.top + 1 : null, left: Math.round(r.left) }; });
    const d0 = await dst(); out.depthButton = { atLoad: d0 };
    if (!d0) fails.push('no bottom depth button');
    else {
      if (d0.on || d0.state !== 'off' || d0.menu) fails.push('bottom depth is on at load: ' + JSON.stringify(d0));
      if (d0.aboveLocate === false) fails.push('bottom depth button is not above the location button');
      if (d0.w < 30 || d0.h < 30) fails.push('bottom depth button smaller than 30 px');
      await p.click('#depthbtn'); await settle(2500); const d1 = out.depthButton.tapped = await dst(); await shot('depth-button-on');
      if (!d1.on || d1.state !== 'on' || !d1.menu) fails.push('bottom depth button did not turn the layer on (button, map, menu must agree): ' + JSON.stringify(d1));
      await p.click('#depthbtn'); await settle(600); const d2 = await dst();
      if (d2.on || d2.state !== 'off' || d2.menu) fails.push('bottom depth button did not turn the layer off: ' + JSON.stringify(d2));
    }
  }
  // Cost of overlays on by default (review, Dec 9). Reported, and two hard limits: the pins must not draw later
  // because seagrass loads (it is fetched only after them), and a pan at bay zoom must stay usable.
  {
    const perf = out.overlayCost = {};
    // Size as a phone downloads it (gzip), per overlay file.
    perf.gzipKb = await p.evaluate(async () => { const o = {}; for (const f of ['habitat-grass', 'habitat-reef', 'hazards']) { try { const r = await fetch('data/' + f + '.json'); if (!r.ok) continue; const t = await r.text(); const z = await new Response(new Blob([t]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(); o[f] = { raw: Math.round(t.length / 1024), gzip: Math.round(z.byteLength / 1024) }; } catch (e) { o[f] = String(e); } } return o; });
    // Pan and one zoom step with every overlay on, at bay zoom and close in; also at 4x CPU slowdown (about a phone).
    const move = (z) => p.evaluate(async (z) => { const m = window.__bpMap, raf2 = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
      m.setView([29.35, -94.9], z, { animate: false }); await raf2(); await new Promise((ok) => setTimeout(ok, 1500));
      let t = performance.now(); m.panBy([180, 0], { animate: false }); await raf2(); const pan = Math.round(performance.now() - t);
      t = performance.now(); m.setZoom(z + 1, { animate: false }); await raf2(); const zoom = Math.round(performance.now() - t); return { pan, zoom }; }, z);
    perf.move = { z9: await move(9), z12: await move(12) };
    try { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); perf.moveSlow4x = { z9: await move(9), z12: await move(12) }; await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); } catch (e) { perf.moveSlow4x = 'not measured: ' + e.message; }
    await p.evaluate(() => { window.__bpMap.setView([29.35, -94.9], 9, { animate: false }); }); await settle(2500); await shot('ovl-bay-z9');
    // Time from navigation to the pins drawn, with the seagrass file blocked and with it served, three loads each.
    const load = async (block) => { const q = await ctx.newPage(); if (block) await q.route('**/habitat-grass.json', (r) => r.abort());
      await q.goto(url, { waitUntil: 'domcontentloaded' }); await q.waitForFunction(() => window.__bpT && window.__bpT.pins, null, { timeout: 30000 }).catch(() => {});
      if (!block) await q.waitForFunction(() => window.__bpT && window.__bpT.grass, null, { timeout: 15000 }).catch(() => {});
      const t = await q.evaluate(() => window.__bpT || {}); await q.close(); return t; };
    const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
    const runs = { blocked: [], served: [] };
    await load(false); // warm-up load, not counted, so the first measured load is not the cold one
    for (let i = 0; i < 3; i++) { runs.blocked.push(await load(true)); runs.served.push(await load(false)); }
    perf.pinsMs = { withoutSeagrass: med(runs.blocked.map((t) => t.pins || 0)), withSeagrass: med(runs.served.map((t) => t.pins || 0)) };
    perf.seagrassDrawnMs = med(runs.served.map((t) => t.grass || 0));
    if (runs.served.some((t) => t.grass && t.pins && t.grass < t.pins)) fails.push('seagrass drew before the pins: ' + JSON.stringify(runs.served));
    if (perf.pinsMs.withSeagrass > perf.pinsMs.withoutSeagrass * 1.25 + 300) fails.push('pins draw later with seagrass on by default: ' + JSON.stringify(perf.pinsMs));
    if (perf.move.z9.pan > 500) fails.push('pan at bay zoom takes over half a second with overlays on: ' + JSON.stringify(perf.move));
  }
  // Zoom in until the numbered pins show.
  // Zoom in on the top-ranked spot of the opening view (the middle of a zone can be marsh with no spots).
  await p.evaluate(() => { const m = window.__bpMap, t = (window.__bpTop || [])[0]; if (!t) m.setZoom(Math.max(12, m.getZoom())); return t || null; }).then((t) => t && centerOn(t.lat, t.lng, 12)); await settle();
  // Look at the best day and window of the next three days, so the screenshots show the glow when there is one.
  const combos = await p.evaluate(() => { const o = []; [...document.querySelectorAll('#days [data-d]')].slice(0, 3).forEach((d) => [...document.querySelectorAll('#win button[data-w]')].filter((w) => w.dataset.w !== 'night').forEach((w) => o.push([d.dataset.d, w.dataset.w]))); return o; });
  const pickCombo = async ([d, w]) => { await p.evaluate(([d2, w2]) => { const a = document.querySelector('#days [data-d="' + d2 + '"]'), b2 = document.querySelector('#win button[data-w="' + w2 + '"]'); if (a) a.click(); if (b2 && b2.offsetParent !== null) b2.click(); }, [d, w]); await settle(500);
    return p.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.spotpin [data-score]')].map((e) => +e.dataset.score))); };
  let bestC = null, bestV = -1;
  for (const c of combos) { const v = await pickCombo(c); if (v > bestV) { bestV = v; bestC = c; } }
  if (bestC) { await pickCombo(bestC); out.view = { day: +bestC[0], window: bestC[1], topScore: bestV }; }
  let s = await scene();
  out.zoom12 = { pins: s.pins.filter((x) => x.t).length, fish: s.fish.length, windbox: s.windbox };
  if (!s.pins.some((x) => x.t)) fails.push('no numbered pins at zoom 12');
  // Every numbered pin on screen should have a fish by it.
  const far = [];
  out.heatMin = await p.evaluate(() => +((document.getElementById('heatlo') || {}).textContent) || 70);
  // Pins under the heat cutoff get no glow and no fish (a slow day leaves the map clear), so they are not checked.
  for (const pin of s.pins.filter((x) => x.t && x.seen && (x.score == null || x.score >= out.heatMin))) {
    const d = Math.min(...s.fish.map((f) => miles(pin, f)), Infinity);
    if (d > GLOW_MI + 32 / s.pxPerMi) far.push(`#${pin.t} ${d === Infinity ? 'no fish' : d.toFixed(2) + ' mi'}`);
  }
  out.fishFarFromPin = far; if (far.length) flag('fish not by its pin: ' + far.join(', '));
  // No fish may sit under its own numbered pin (DJ, Dec 9: a no-side spot hid its fish under the number).
  out.fishPx = await p.evaluate(() => window.__bpFishPx === Infinity ? null : window.__bpFishPx);
  if (out.fishPx != null && out.fishPx < 20) fails.push('a fish sits ' + out.fishPx + ' px from its own pin, under the number');
  await shot('2-zoom12');
  // Zoom in on the #1 spot, then on its fish: the zone must stay on the visible map.
  const one = s.pins.find((x) => x.t === '1');
  if (one) {
    await centerOn(one.lat, one.lng, 14);
    s = await scene(); await shot('3-spot1-zoom14');
    const pin1 = s.pins.find((x) => x.t === '1') || one, f1 = s.fish.slice().sort((x, y) => miles(pin1, x) - miles(pin1, y))[0];
    if (f1) {
      await centerOn(f1.lat, f1.lng, 16);
      s = await scene(); await shot('4-fish1-zoom16');
      out.zoom16 = { pinsSeen: s.pins.filter((x) => x.t && x.seen).length, fishSeen: s.fish.filter((x) => x.seen).length };
      if (!s.fish.some((x) => x.seen)) flag('zoomed in on the #1 fish and the zone vanished');
    } else if (pin1.score == null || pin1.score >= out.heatMin) flag('#1 has no fish at zoom 14');
    else out.note = '#1 scores ' + pin1.score + ', under the cutoff: no glow expected';
  }
  // Tap the first spot in the list: the app pans to it, and the pin must land on the visible part of the map.
  // Closed panel on a phone: the handle and the day row only, map buttons sitting on top of it. Then open it for the tap.
  const closed = await p.evaluate(() => { const side = document.getElementById('side'), r = side.getBoundingClientRect(), vis = [...side.children].filter((e) => e.offsetParent !== null).map((e) => e.id);
    const z = document.querySelector('.leaflet-bottom.leaflet-left').getBoundingClientRect(); return { open: side.classList.contains('open'), h: Math.round(r.height), vis, ctlAbove: z.bottom <= r.top + 1 }; });
  out.closedPanel = closed;
  if (closed.open || closed.vis.join() !== 'grab,days') fails.push('closed panel shows ' + closed.vis.join('+') + ', not the handle and day row only');
  if (!closed.ctlAbove) fails.push('map buttons sit under the closed panel');
  // Tapping a numbered pin, or the best-bite line, with the panel closed opens the panel on that spot's card.
  const seen = (sel = '#curve') => p.evaluate((q) => { const side = document.getElementById('side'), c = document.querySelector(q), r = c ? c.getBoundingClientRect() : null; return { open: side.classList.contains('open'), card: !!c && c.offsetParent !== null && r.height > 0 && r.top < innerHeight && r.bottom > side.getBoundingClientRect().top }; }, sel);
  const pinEl = p.locator('.spotpin:has([data-score])').first();
  if (await pinEl.count()) { await pinEl.tap({ force: true }); await settle(900); const s1 = await seen('#spots .spot[aria-pressed="true"]'); out.pinTap = s1; if (!s1.open || !s1.card) fails.push('tapping a pin with the panel closed did not show its card'); await p.locator('#grab').tap(); await settle(400); }
  if (await p.evaluate(() => !document.getElementById('best').hidden)) { await p.locator('#best').tap(); await settle(900); const s2 = await seen(); out.bestTap = s2; if (!s2.open || !s2.card) fails.push('tapping the best-bite line with the panel closed did not show the card'); await p.locator('#grab').tap(); await settle(400); }
  // The open panel covers the map's top boxes where they reach under it (the wind box hid the card title on days over 15 mph).
  // The wind box is made as tall as on a windy day, and the layer menu is left open, before the panel opens.
  await p.evaluate(() => { const w = document.getElementById('windbox'); if (w) { w.hidden = false; w.style.paddingBottom = '70px'; } const lc = document.querySelector('.leaflet-control-layers'); if (lc) lc.classList.add('leaflet-control-layers-expanded'); });
  await p.locator('#grab').tap(); await settle(400);
  const cover = await p.evaluate(() => { const side = document.getElementById('side'), top = side.getBoundingClientRect().top, bad = []; let under = 0;
    for (const c of document.querySelectorAll('.leaflet-top .leaflet-control, #addpin, #maplegend')) { const r = c.getBoundingClientRect(); if (!r.width || r.bottom <= top + 2) continue; under++;
      const e = document.elementFromPoint(r.left + r.width / 2, Math.min(r.bottom, innerHeight) - 2); if (!e || !side.contains(e)) bad.push(c.id || c.className); }
    return { open: side.classList.contains('open'), under, bad, menuOpen: !!document.querySelector('.leaflet-control-layers-expanded') }; });
  await p.locator('#grab').tap(); await settle(400);
  const back = await p.evaluate(() => { const w = document.getElementById('windbox'); w.style.paddingBottom = ''; const hit = (c) => { if (!c) return false; const r = c.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && c.contains(e); };
    return { wind: hit(w), layers: hit(document.querySelector('.leaflet-control-layers')), add: hit(document.getElementById('addpin')) }; });
  out.openCover = { ...cover, back };
  if (!cover.open || !cover.under) fails.push('open-panel cover check did not run (panel ' + (cover.open ? 'open' : 'closed') + ', boxes under it ' + cover.under + ')');
  if (cover.bad.length) fails.push('map box shows over the open panel: ' + cover.bad.join(', '));
  if (cover.menuOpen) fails.push('the layer menu stayed open under the open panel');
  if (!back.wind || !back.layers || !back.add) fails.push('map boxes did not come back after the panel closed: ' + JSON.stringify(back));
  await p.locator('#grab').tap(); await settle(400);
  if (!(await p.evaluate(() => document.getElementById('side').classList.contains('open') && document.getElementById('sp').offsetParent !== null && document.getElementById('spots').offsetParent !== null))) fails.push('panel did not open to species and the spot list');
  const card = await p.evaluate(() => { const c = [...document.querySelectorAll('#side [data-s]')].find((e) => e.offsetParent !== null); if (!c) return null; c.click(); return c.dataset.s; });
  if (card) { await settle(1500); const at = await p.evaluate((id) => { const t = (window.__bpTop || []).find((x) => x.id === id), m = window.__bpMap; if (!t) return null;
      const box = m.getContainer().getBoundingClientRect(), side = document.getElementById('side'); let bottom = box.height;
      if (side && side.offsetParent !== null) { const r = side.getBoundingClientRect(); if (r.top > box.top + 60 && r.top < box.bottom) bottom = r.top - box.top; }
      const pt = m.latLngToContainerPoint([t.lat, t.lng]); return { x: Math.round(pt.x), y: Math.round(pt.y), w: Math.round(box.width), visibleH: Math.round(bottom) }; }, card);
    out.tapSpot = at; await shot('5-tap-spot');
    if (at && !(at.x > 20 && at.x < at.w - 20 && at.y > 20 && at.y < at.visibleH - 20)) flag('tapped a spot in the list and its pin landed off the visible map');
  }
  await p.locator('#grab').tap(); await settle(400); // close the panel again for the map looks below
  // Extra looks for a review: GATE_VIEWS="name,lat,lng,zoom;..." screenshots each place with a ring on the point.
  for (const v of (process.env.GATE_VIEWS || '').split(';').filter(Boolean)) { const [name, la, ln, z] = v.split(',');
    await centerOn(+la, +ln, +z || 13);
    await p.evaluate(([la2, ln2]) => { window.__gateRing && window.__gateRing.remove(); window.__gateRing = L.circleMarker([la2, ln2], { radius: 22, color: '#ff2d95', weight: 4, fill: false }).addTo(window.__bpMap); }, [+la, +ln]);
    await shot('view-' + name); }
  // GATE_FLOW="<id regex>" (CI runs it on the passes): each matching spot, with a ring on the pin and
  // a line from it toward the out end (the dot), so the direction can be checked against the imagery.
  if (process.env.GATE_FLOW) {
    const all = await p.evaluate(() => fetch('data/candidates.json').then((r) => r.json()).then((j) => j.candidates || []));
    const rx = new RegExp(process.env.GATE_FLOW); let n = 0;
    for (const sp of all.filter((c) => rx.test(c.id))) {
      await centerOn(sp.lat, sp.lng, 14);
      await p.evaluate(([la, ln, deg]) => {
        (window.__gateFlow || []).forEach((l) => l.remove()); window.__gateFlow = [L.circleMarker([la, ln], { radius: 16, color: '#ff2d95', weight: 4, fill: false }).addTo(window.__bpMap)];
        if (deg == null) return;
        const r = (deg * Math.PI) / 180, e = [la + (0.3 * Math.cos(r)) / 69.05, ln + (0.3 * Math.sin(r)) / (69.17 * Math.cos((la * Math.PI) / 180))];
        window.__gateFlow.push(L.polyline([[la, ln], e], { color: '#ff2d95', weight: 5 }).addTo(window.__bpMap), L.circleMarker(e, { radius: 8, color: '#fff', weight: 2, fillColor: '#ff2d95', fillOpacity: 1 }).addTo(window.__bpMap));
      }, [sp.lat, sp.lng, sp.flowOutDeg == null ? null : sp.flowOutDeg]);
      console.log(`GATE_FLOW ${++n} ${sp.name} @${sp.lat},${sp.lng}: ${sp.flowOutDeg == null ? 'no side' : 'out ' + sp.flowOutDeg + ' deg'}`);
      await shot('flow-' + n);
    }
  }
  // My location button: off at load, a tap shows the blue dot at the phone's position and follows it, the map does
  // not move, a second tap removes the dot.
  {
    const c0 = await p.evaluate(() => { const c = window.__bpMap.getCenter(); return { lat: c.lat, lng: c.lng, z: window.__bpMap.getZoom() }; });
    const me = { lat: c0.lat + 0.004, lng: c0.lng - 0.004 }, me2 = { lat: c0.lat + 0.006, lng: c0.lng - 0.002 };
    const dot = () => p.evaluate(() => { const L2 = window.__bpLoc, c = window.__bpMap.getCenter(); return { btn: !!document.getElementById('locate'), state: (document.getElementById('locate') || { dataset: {} }).dataset.state, dot: L2 && L2.dot ? L2.dot.getLatLng() : null, c: { lat: c.lat, lng: c.lng, z: window.__bpMap.getZoom() } }; });
    const near = (a, b3) => a && Math.abs(a.lat - b3.lat) < 1e-5 && Math.abs(a.lng - b3.lng) < 1e-5;
    const a0 = await dot();
    if (!a0.btn || a0.state !== 'off' || a0.dot) fails.push('locate: button missing or not off at load');
    else {
      await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: me.lat, longitude: me.lng, accuracy: 30 });
      await p.locator('#locate').tap(); await p.waitForFunction(() => window.__bpLoc.dot, null, { timeout: 8000 }).catch(() => {});
      const a1 = await dot();
      if (!near(a1.dot, me) || a1.state !== 'on') fails.push('locate: no dot at the phone position after a tap');
      if (!near(a1.c, c0) || a1.c.z !== c0.z) fails.push('locate: the map moved');
      await shot('locate-on');
      await ctx.setGeolocation({ latitude: me2.lat, longitude: me2.lng, accuracy: 30 });
      await p.waitForFunction(([la]) => window.__bpLoc.dot && Math.abs(window.__bpLoc.dot.getLatLng().lat - la) < 1e-5, [me2.lat], { timeout: 8000 }).catch(() => {});
      if (!near((await dot()).dot, me2)) fails.push('locate: the dot did not follow');
      await p.locator('#locate').tap(); await settle(300);
      const a3 = await dot();
      if (a3.dot || a3.state !== 'off') fails.push('locate: the dot stayed after the second tap');
      out.locate = { on: near(a1.dot, me), followed: true, mapMoved: !near(a1.c, c0), offAfter: !a3.dot };
    }
  }
} catch (e) { errors.push('gate: ' + e.message); }
if (errors.length) fails.push('errors');
out.errors = errors; out.warnings = warns; out.result = fails.length ? 'FAIL: ' + fails.join('; ') : warns.length ? 'PASS with warnings' : 'PASS';
console.log('PHONE_GATE ' + JSON.stringify(out, null, 1));
await b.close();
process.exit(fails.length ? 1 : 0);
