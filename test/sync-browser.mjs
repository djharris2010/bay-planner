// Browser test for account sync against a mock Supabase (auth + REST), no real project needed.
// Usage: node test/sync-browser.mjs [siteDir]. Serves the site on :8123 with config.supabase pointed at a mock on :8124.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SITE = resolve(process.argv[2] || 'site'), SP = 8123, MP = 8124;
const db = { spots: [], feedback: [], results: [] }, calls = [];
const tok = (sub) => 'h.' + Buffer.from(JSON.stringify({ sub })).toString('base64url') + '.s';
const subOf = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization || '').split(' ')[1].split('.')[1], 'base64url')).sub; } catch { return null; } };
db.spots.push({ user_id: 'u1', id: 'srv1', data: { id: 'srv1', name: 'From phone', lat: 29.25, lng: -94.9, type: 'point', species: ['redfish'] }, deleted: false });
db.spots.push({ user_id: 'u2', id: 'other', data: { id: 'other', name: 'Someone else', lat: 29.2, lng: -94.9, type: 'cut' }, deleted: false });

const mock = http.createServer(async (req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'apikey, authorization, content-type, prefer', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let body = ''; for await (const c of req) body += c;
  const u = new URL(req.url, 'http://x'); calls.push(req.method + ' ' + u.pathname);
  const send = (code, j) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(j == null ? '' : JSON.stringify(j)); };
  if (req.headers.apikey !== 'anon-test') return send(401, { message: 'no apikey' });
  if (u.pathname === '/auth/v1/otp') return send(200, {});
  if (u.pathname === '/auth/v1/verify') { const j = JSON.parse(body || '{}'); if (j.type !== 'email' || j.token !== '123456') return send(403, { msg: 'Token has expired or is invalid' });
    const sub = j.email.split('@')[0]; return send(200, { access_token: tok(sub), refresh_token: 'r-' + sub, expires_in: 3600, user: { email: j.email } }); }
  if (u.pathname === '/auth/v1/user') return send(200, { email: subOf(req) + '@example.com' });
  if (u.pathname === '/auth/v1/logout') return send(204);
  const m = u.pathname.match(/^\/rest\/v1\/(\w+)$/); if (!m || !db[m[1]]) return send(404, {});
  const sub = subOf(req); if (!sub) return send(401, {});
  if (req.method === 'GET') return send(200, db[m[1]].filter((r) => r.user_id === sub).map((r) => ({ id: r.id, data: r.data, deleted: r.deleted })));
  for (const r of JSON.parse(body)) {
    if (r.user_id !== sub) return send(403, { message: 'RLS' });
    const i = db[m[1]].findIndex((x) => x.user_id === sub && x.id === r.id);
    if (i >= 0) db[m[1]][i] = { ...db[m[1]][i], ...r }; else db[m[1]].push(r);
  }
  return send(201);
});
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const site = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname, f = join(SITE, p.endsWith('/') ? p + 'index.html' : p);
  try {
    let b = await readFile(f);
    if (p === '/config.json') { const c = JSON.parse(b); c.supabase = { url: `http://localhost:${MP}`, anonKey: 'anon-test', google: true }; b = JSON.stringify(c); }
    res.writeHead(200, { 'Content-Type': TYPES[extname(f)] || 'application/octet-stream' }); res.end(b);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => mock.listen(MP, r)); await new Promise((r) => site.listen(SP, r));

const fail = []; const check = (ok, msg) => { if (!ok) fail.push(msg); };
const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); // same browser as the smoke check
const errs = [];
async function page(seed, hash) {
  const ctx = await b.newContext({ timezoneId: 'America/Chicago' }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|tile|net::/i.test(m.text())) errs.push(m.text()); });
  await ctx.route(/^https?:\/\/(?!localhost)/, (r) => r.abort()); // no third-party calls in this test
  if (seed) await ctx.addInitScript((s) => { if (!localStorage.getItem('bp.seeded')) { Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, JSON.stringify(v))); localStorage.setItem('bp.seeded', '1'); } }, seed);
  await p.goto(`http://localhost:${SP}/${hash || ''}`, { waitUntil: 'load' });
  return { ctx, p };
}
const wait = (p) => p.waitForFunction(() => /Synced|Not synced/.test((document.getElementById('acctmsg') || {}).textContent || ''), null, { timeout: 15000 });
const ls = (p, k) => p.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k);

// 1. Signed out: account box shows the sign-in form, the page works.
const A0 = await page(null, '');
await A0.p.waitForTimeout(800);
check((await A0.p.textContent('#acctbtn')).trim() === 'Sign in' && !(await A0.p.textContent('#acctmsg')).trim(), 'signed out: header says Sign in, no fixed sentence');
check(await A0.p.$eval('#acctgoogle', (e) => e.href.includes('/auth/v1/authorize?provider=google')), 'google link');
// 1b. Match the map (DJ, Dec 8): a catch at a glowing spot saves the side the glow shows for that time. Needs forecast
// data (CI has the run's latest.json); skipped with a note when the page has none.
{
  const ok = await A0.p.waitForFunction(() => window.__bpSides && window.__bpSides.at && Object.keys(window.__bpSides.sides).length, null, { timeout: 8000 }).then(() => true).catch(() => false);
  if (!ok) console.error('side match: no glowing spots / forecast here; skipped');
  else {
    const { id, want, local } = await A0.p.evaluate(() => {
      const S = window.__bpSides, id = Object.keys(S.sides)[0], d = new Date(S.at), z = (n) => String(n).padStart(2, '0');
      return { id, want: S.sides[id], local: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}` };
    });
    await A0.p.evaluate((id) => { const b = document.createElement('button'); b.dataset.logcatch = id; b.id = 'tside'; document.body.appendChild(b); }, id);
    await A0.p.click('#tside'); await A0.p.waitForSelector('.pinsheet .catchform');
    await A0.p.fill('.pinsheet [name="when"]', local); await A0.p.dispatchEvent('.pinsheet [name="when"]', 'change');
    await A0.p.click('.pinsheet button[type="submit"]');
    // Signed out, the catch is held until sign-in (DJ, Dec 9: saves need a sign-in), not written to the catch log.
    const e = (((await ls(A0.p, 'bayplanner.pending.v1')) || []).slice(-1)[0] || {}).entry || {};
    check(!((await ls(A0.p, 'bayplanner.log.v1')) || []).length, 'signed out: catch not written to the log before sign-in');
    check(!!(await A0.p.$('.pinsheet .signask')), 'signed out: catch save opens the sign-in sheet');
    await A0.p.click('.pinsheet [data-asklater]');
    console.error('side match:', JSON.stringify(want), e.sideRule, e.sideSuggested);
    check(e.sideRule === want.sideRule && e.sideSuggested === want.sideSuggested && e.sideBackup === want.sideBackup, 'catch side matches the glow: ' + JSON.stringify({ want, got: { sideRule: e.sideRule, sideSuggested: e.sideSuggested, sideBackup: e.sideBackup } }));
  }
}
// 1c. Saves need a sign-in (DJ, Dec 9 20:07 CT): a thumb made signed out is held, the sign-in sheet opens, the header
// counts it, and nothing reaches this browser's saved lists or the server. Signing in on this browser writes and syncs it.
{
  await A0.p.evaluate(() => { const w = document.createElement('div'); w.dataset.fbfor = 'cand-held'; w.innerHTML = '<button id="tthumb" data-fb="down">x</button>'; document.body.appendChild(w); });
  await A0.p.click('#tthumb');
  const pend = (await ls(A0.p, 'bayplanner.pending.v1')) || [];
  check(pend.some((x) => x.kind === 'thumb' && x.id === 'cand-held' && x.entry.verdict === 'down'), 'signed out: thumb held ' + JSON.stringify(pend));
  check(!!(await A0.p.$('.pinsheet .signask')), 'signed out: thumb opens the sign-in sheet');
  check(/waiting/.test(await A0.p.textContent('#acctbtn')), 'header counts held saves: ' + (await A0.p.textContent('#acctbtn')));
  check(!(await ls(A0.p, 'bayplanner.feedback.v1')), 'signed out: thumb not written to saved thumbs');
  check(!db.feedback.some((r) => r.spot_id === 'cand-held'), 'signed out: nothing sent');
  // Home-screen app path (DJ, Dec 9): the code from the email is typed into the sheet; no link, no page reload.
  await A0.p.fill('.pinsheet .signask input[type=email]', 'u3@example.com'); await A0.p.click('.pinsheet .signask form:not(.codeform) button[type=submit]');
  await A0.p.waitForSelector('.pinsheet .codeform:not([hidden])', { timeout: 5000 });
  await A0.p.fill('.pinsheet .codeform input', '999999'); await A0.p.click('.pinsheet .codeform button');
  await A0.p.waitForFunction(() => /did not work/.test(document.querySelector('.pinsheet [data-askmsg]').textContent), null, { timeout: 5000 }).catch(() => {});
  check(/did not work/.test(await A0.p.textContent('.pinsheet [data-askmsg]')), 'a wrong code says so and keeps the sheet');
  await A0.p.fill('.pinsheet .codeform input', '123 456'); await A0.p.click('.pinsheet .codeform button');
  await wait(A0.p); await A0.p.waitForTimeout(2500); await wait(A0.p);
  check(!(await A0.p.$('.pinsheet')), 'the right code signs in and closes the sheet');
  check(/u3/.test(await A0.p.textContent('#acctbtn')), 'header shows the account after the code: ' + (await A0.p.textContent('#acctbtn')));
  check(!((await ls(A0.p, 'bayplanner.pending.v1')) || []).length, 'after sign-in: nothing left held');
  check(((await ls(A0.p, 'bayplanner.feedback.v1')) || {})['cand-held'], 'after sign-in: thumb written to saved thumbs');
  check(db.feedback.some((r) => r.user_id === 'u3' && r.spot_id === 'cand-held'), 'after sign-in: held thumb synced to the account');
}
await A0.ctx.close();

// 2. Device A signs in with local spots, thumbs and a result: one-time import, then pull.
const seed = {
  'bayplanner.myspots.v1': [{ id: 'local1', name: 'Dropped pin', lat: 29.21, lng: -94.95, type: 'cut', species: ['redfish', 'flounder'] }],
  'bayplanner.feedback.v1': { cand1: [{ at: '2026-12-05T06:00:00.000Z', verdict: 'down' }] },
  'bayplanner.log.v1': [{ spotId: 'local1', spotType: 'cut', species: 'redfish', lure: 'paddle tail', result: 2, at: '2026-12-05T06:30:00.000Z' }]
};
const A = await page(seed, '#access_token=' + tok('u1') + '&refresh_token=r1&expires_in=3600&token_type=bearer');
await wait(A.p);
const msgA = await A.p.textContent('#acctmsg');
check(/Synced/.test(msgA) && /u1@example.com/.test(msgA), 'device A synced: ' + msgA);
check(!(await A.p.evaluate(() => location.hash)), 'token removed from the URL');
const mineA = (await ls(A.p, 'bayplanner.myspots.v1')).map((s) => s.id).sort();
check(JSON.stringify(mineA) === '["local1","srv1"]', 'device A has both spots: ' + mineA);
check(db.spots.some((r) => r.user_id === 'u1' && r.id === 'local1'), 'local spot uploaded');
check(db.feedback.some((r) => r.user_id === 'u1' && r.spot_id === 'cand1'), 'thumb uploaded');
check(db.results.some((r) => r.user_id === 'u1' && r.data.lure === 'paddle tail'), 'result uploaded');
check(!mineA.includes('other'), 'other user rows not visible');

// 2b. "+ Log a catch" (DJ, Dec 7): from a spot card button, and from a map tap; each syncs as a result row.
await A.p.evaluate(() => { const b = document.createElement('button'); b.dataset.logcatch = 'srv1'; b.id = 'tlog'; document.body.appendChild(b); });
await A.p.click('#tlog');
await A.p.waitForSelector('.pinsheet .catchform', { timeout: 5000 });
check(/From phone/.test(await A.p.textContent('.pinsheet .pinhead')), 'catch form names the spot');
await A.p.click('.pinsheet [data-step="1"]'); await A.p.click('.pinsheet [data-step="1"]'); await A.p.click('.pinsheet [data-step="1"]');
await A.p.fill('.pinsheet [name="kept"]', '1'); await A.p.fill('.pinsheet [name="biggestIn"]', '21'); await A.p.fill('.pinsheet [name="lure"]', 'gold spoon');
await A.p.click('.pinsheet button[type="submit"]');
await A.p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { if (/Catch log/.test(d.textContent)) d.open = true; }); });
await A.p.waitForFunction(() => /gold spoon/.test(document.getElementById('lcatches').textContent), null, { timeout: 5000 }).catch(() => {});
await A.p.waitForTimeout(2500); await wait(A.p);
const row = db.results.find((r) => r.user_id === 'u1' && r.data.lure === 'gold spoon');
check(row && row.data.spotId === 'srv1' && row.data.count === 3 && row.data.kept === 1 && row.data.biggestIn === 21 && row.data.result === 1 && row.data.spotType === 'point', 'catch synced: ' + JSON.stringify(row && row.data));
// Map tap: + Log a catch > Tap the map > tap > Log catch (0 fish = skunk).
await A.p.click('#addpin'); await A.p.click('.pinsheet [data-where="map"]');
check(!(await A.p.$eval('#pinhint', (e) => e.hidden)), 'tap-the-map hint shows');
const box = await A.p.$eval('#map', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.35 }; });
await A.p.mouse.click(box.x, box.y);
await A.p.waitForSelector('.pinsheet .catchform', { timeout: 5000 });
await A.p.check('.pinsheet [name="stopped"]');
check(await A.p.$eval('.pinsheet [data-fishrows]', (e) => e.hidden), 'stopped hides the fish rows');
await A.p.click('.pinsheet [data-sides] label:has-text("SE")');
await A.p.fill('.pinsheet [name="lure"]', 'map tap'); await A.p.click('.pinsheet button[type="submit"]');
await A.p.waitForTimeout(2500); await wait(A.p);
const tap = db.results.find((r) => r.user_id === 'u1' && r.data.lure === 'map tap');
check(tap && tap.data.result === 0 && tap.data.stoppedNoFish === true && tap.data.sideFished === 'SE' && tap.data.hoursFished === 0.25 && typeof tap.data.lat === 'number', 'map-tap catch synced: ' + JSON.stringify(tap && tap.data));
check(/Sign in|\u2713/.test(await A.p.textContent('#acctbtn')) && !(await A.p.$eval('#acctbtn', (e) => e.hidden)), 'header account button shows');
// Delete it (two taps) and the delete syncs.
const del = await A.p.$('#lcatches li:has-text("gold spoon") [data-del]');
await del.click(); await del.click();
await A.p.waitForTimeout(2500); await wait(A.p);
check(db.results.find((r) => r.user_id === 'u1' && r.data.lure === 'gold spoon').deleted === true, 'catch delete synced');

// 2c. Under All fish (the default since DJ's Dec 9 pick) a fished-it result is tagged with the species the card shows,
// so it teaches that species only (a row with no species counts for every species in typeBias). Review, Dec 9.
let tagged = 0;
{
  await A.p.evaluate(() => { document.getElementById('side').classList.add('open'); const r = document.querySelector('[data-s]'); if (r) r.click(); }); await A.p.waitForTimeout(600);
  const pick = await A.p.evaluate(() => { const w = [...document.querySelectorAll('[data-fbfor]')].find((x) => x.querySelector('[data-fbr]') && (window.__bpCardSp || {})[x.dataset.fbfor]); return w ? { id: w.dataset.fbfor, sp: window.__bpCardSp[w.dataset.fbfor], pressed: [...document.querySelectorAll('[data-sp][aria-pressed="true"]')].map((b) => b.dataset.sp).join() } : null; });
  if (!pick) console.error('card species tag: no ranked card with a result button here; skipped');
  else {
    check(pick.pressed === 'both', 'page opens on All fish: ' + pick.pressed);
    await A.p.evaluate((id) => { [...document.querySelectorAll('[data-fbfor]')].find((x) => x.dataset.fbfor === id).querySelector('[data-fbr]').click(); }, pick.id); tagged = 1;
    const row = ((await ls(A.p, 'bayplanner.log.v1')) || []).filter((e) => e.spotId === pick.id).slice(-1)[0] || {};
    console.error('card species tag:', pick.id, pick.sp, row.species);
    check(row.species === pick.sp && !!row.species, 'All fish result tagged with the card species: ' + JSON.stringify({ want: pick.sp, got: row.species }));
  }
}

// 3. Device A deletes its dropped pin through the app's storage path; the delete syncs.
await A.p.evaluate(() => { const m = JSON.parse(localStorage.getItem('bayplanner.myspots.v1')).filter((s) => s.id !== 'local1'); localStorage.setItem('bayplanner.myspots.v1', JSON.stringify(m)); });
await A.p.reload({ waitUntil: 'load' }); await wait(A.p);
check(db.spots.find((r) => r.user_id === 'u1' && r.id === 'local1').deleted === true, 'delete synced as a marker');

// 3b. The hourly run writes measured gauge readings onto a catch (collector/measured.mjs); devices pick them up.
{ const r = db.results.find((x) => x.user_id === 'u1' && x.data.lure === 'map tap'); r.data = { ...r.data, measured: { at: new Date().toISOString(), wind: { mph: 12.4, fromDeg: 135, gustMph: 17 }, tide: { stage: 'falling', changeFt: -0.21 }, water: { f: 61.5 }, missing: [] } }; }
// 4. Device B (fresh browser) signs in and gets the server state.
const B = await page(null, '#access_token=' + tok('u1') + '&refresh_token=r2&expires_in=3600');
await wait(B.p);
const mineB = (await ls(B.p, 'bayplanner.myspots.v1')).map((s) => s.id).sort();
check(JSON.stringify(mineB) === '["srv1"]', 'device B spots: ' + mineB);
const fbB = await ls(B.p, 'bayplanner.feedback.v1');
check(fbB && fbB.cand1 && fbB.cand1[0].verdict === 'down', 'device B has the thumb');
await B.p.evaluate(() => { document.querySelectorAll('details').forEach((d) => { if (/Catch log/.test(d.textContent)) d.open = true; }); });
check(/measured: 12 mph SE g17, falling tide -0\.21 ft, 61\.5 F/.test(await B.p.textContent('#lcatches')), 'measured conditions shown: ' + (await B.p.textContent('#lcatches')).slice(0, 300));
check((await ls(B.p, 'bayplanner.log.v1')).length === 2 + tagged, 'device B has the results (seeded one + map tap + the All fish result if one was made; gold spoon deleted)');

// 5. Sign out keeps the data here and shows the form again.
await B.p.evaluate(() => { document.getElementById('myspots').open = true; });
await B.p.click('#acctout');
check((await B.p.textContent('#acctbtn')).trim() === 'Sign in', 'signed out');
check((await ls(B.p, 'bayplanner.myspots.v1')).length === 1, 'data kept after sign out');
check(!(await ls(B.p, 'bayplanner.session.v1')), 'session cleared');
await A.ctx.close(); await B.ctx.close(); await b.close(); mock.close(); site.close();

check(!errs.length, 'console errors: ' + errs.join(' | '));
console.log(JSON.stringify({ result: fail.length ? 'FAIL' : 'PASS', fail, calls: calls.length }, null, 1));
process.exit(fail.length ? 1 : 0);
