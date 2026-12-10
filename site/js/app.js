/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
/* Bay Spot Planner page. Reads config.json, data/spots.json and data/latest.json (written by the hourly collector).
 * Map-first: conditions follow the zone nearest the map center; the list ranks spots inside the map view. */
(function () {
  'use strict';
  var P = window.Planner;
  // Missing element -> detached stand-in, so a stale cached page (old HTML + new JS) degrades instead of crashing.
  var $ = function (id) {
    var el = document.getElementById(id);
    if (!el) { if (window.console) console.warn('Bay Planner: no element #' + id + ' (page may be cached; reload)'); el = document.createElement('div'); }
    return el;
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var boatWord = { go: 'Good to run', caution: 'Rough, be careful', stay: 'Too windy, stay home' };
  var BORDERLINE_TIP = 'up to 3 mph over your wind limit; NWS wind ran about 3 mph high in our December check, so it may really be under';
  var PLAN_DAYS = 5; // DJ, Dec 7: 5-day plan (Thursday check covers the weekend); days 6-7 dimmed outlook
  var FIRM_FROM = 3; // days 4-5: full plan, tagged "firming up" (wind forecasts get shakier past ~3 days)
  var TOP_N = 10;    // suggestions drawn on the map (DJ, Dec 5: top 10 for the species, day and window)
  var LS = { fb: 'bayplanner.feedback.v1', log: 'bayplanner.log.v1', boat: 'bayplanner.boat.v2', mine: 'bayplanner.myspots.v1', base: 'bayplanner.base.v3', view: 'bayplanner.view.v1', off: 'bayplanner.overlaysoff.v1', pending: 'bayplanner.pending.v1' };
  var WIN_LABEL = { dawn: '06-09', midday: '10-13', afternoon: '14-17', evening: '17-20', night: '20-06' };
  var WIN_END = { dawn: 9, midday: 13, afternoon: 17, evening: 20, night: 30 }; // night ends 06:00 next morning

  var CONFIG, DATA, cfg, built = {}, zoneById = {}, SPOTS = [], RAMPS = [], SPOTS_FILE = { spots: [] }, CANDS_FILE = { candidates: [] };
  var ORDER = P.SPECIES_LIST;
  var state = { day: 0, win: 'dawn', zone: null, spot: null, placing: false };
  var log = readLS(LS.log, []);
  var mine = readLS(LS.mine, []);
  var feedback = readLS(LS.fb, {}); // { spotId: [{at, verdict: 'up'|'down', result: null|0|1|2, species, day, window}] }
  var MAP = null, LAY = {}, OPEN_SHEET = null;
  var SHORE = null, FETCH = {}; // shoreline polylines (OSM) and per-spot fetch cache

  function readLS(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function writeLS(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {}
    if ((k === LS.mine || k === LS.fb || k === LS.log) && window.BPSync) window.BPSync.changed();
  }
  // Overlays are on at load unless DJ unticked them on this device (DJ, Dec 9 19:58 CT: remember unticks across reloads).
  var OVL_OFF = readLS(LS.off, []); if (!Array.isArray(OVL_OFF)) OVL_OFF = [];
  function overlayOn(group, key) {
    if (OVL_OFF.indexOf(key) < 0) group.addTo(MAP);
    // Leaflet fires these on ANY add or remove of a layer the layer menu tracks, not only on a tap. Today nothing in code
    // toggles these groups after overlayOn, so every event is DJ's tap. Do not add a code toggle without bypassing this.
    MAP.on('overlayadd overlayremove', function (ev) {
      if (ev.layer !== group) return;
      var i = OVL_OFF.indexOf(key);
      if (ev.type === 'overlayremove') { if (i < 0) OVL_OFF.push(key); } else if (i >= 0) OVL_OFF.splice(i, 1);
      writeLS(LS.off, OVL_OFF);
    });
  }
  function getJSON(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return r.json(); }); }

  Promise.all([getJSON('config.json'), getJSON('data/spots.json').catch(function () { return { spots: [] }; }), getJSON('data/latest.json').catch(function (e) { return { _error: e.message, areas: {} }; }), getJSON('data/candidates.json').catch(function () { return { candidates: [] }; })])
    .then(function (r) { CANDS_FILE = r[3] || { candidates: [] }; init(r[0], r[1], r[2]); loadShoreline(); })
    .catch(function (e) { $('fatal').hidden = false; $('fatal').textContent = 'Could not load the planner: ' + e.message; });

  // Offline: cache the page, data and recently viewed chart tiles on the phone.
  // The first offline version cached map tiles and could fill browser storage, blanking the NOAA and USGS layers.
  // Clear that cache from the page too (works even while the old worker is still in charge), then update the worker.
  if (window.caches) caches.delete('bp-tiles').catch(function () {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').then(function (r) { r.update(); }).catch(function () {});

  // Shoreline loads after the page is up; once in, each spot's shelter uses measured open water upwind.
  function loadShoreline() {
    getJSON('data/shoreline.json').then(function (j) {
      if (!j || !j.lines || !j.lines.length) return;
      SHORE = j; loadSpots(); render();
    }).catch(function () { /* no shoreline this run: hand-entered orientation and fetch are used */ });
  }
  function fetchFor(s) {
    if (!SHORE) return null;
    var k = s.lat.toFixed(5) + ',' + s.lng.toFixed(5);
    return FETCH[k] || (FETCH[k] = P.fetchByDir(s.lat, s.lng, SHORE.lines, 15));
  }

  /* ---------- setup ---------- */
  function init(config, spotsFile, data) {
    CONFIG = config; DATA = data; SPOTS_FILE = spotsFile || { spots: [] };
    CONFIG.areas.forEach(function (a) { zoneById[a.id] = a; });
    ORDER = (config.scoring && config.scoring.speciesOrder) || P.SPECIES_LIST;
    cfg = JSON.parse(JSON.stringify(P.DEFAULT_CONFIG));
    cfg.species = (config.scoring && config.scoring.defaultSpecies) || 'both';
    cfg.boat = Object.assign({}, cfg.boat, { greenMph: config.boat.greenMph, amberMph: config.boat.amberMph }, readLS(LS.boat, {}));
    RAMPS = data.ramps || [];
    state.zone = CONFIG.areas[0].id;
    loadSpots();
    if (data._error) {
      $('fatal').hidden = false;
      $('fatal').innerHTML = 'No forecast file yet (' + esc(data._error) + '). The hourly GitHub job writes <code>data/latest.json</code>; locally, run <code>node collector/collect.mjs</code>.';
    }
    rebuild();
    $('zone').innerHTML = zoneOptions();
    $('g').value = cfg.boat.greenMph; $('a').value = cfg.boat.amberMph;
    bind();
    initMap();
    render();
    initSync(config.supabase);
  }

  /* ---------- Account sync (optional; see js/sync.js) ---------- */
  function initSync(sb) {
    var S = window.BPSync; if (!S) return;
    S.init(sb && sb.url && sb.anonKey ? sb : null, {
      get: function () { return { mine: mine, feedback: feedback, log: log }; },
      apply: function (st) {
        mine = st.mine; feedback = st.feedback; log = st.log;
        try { localStorage.setItem(LS.mine, JSON.stringify(mine)); localStorage.setItem(LS.fb, JSON.stringify(feedback)); localStorage.setItem(LS.log, JSON.stringify(log)); } catch (e) {}
        loadSpots(); render();
      },
      status: acctStatus
    });
    if (!S.enabled()) return;
    $('acct').hidden = false; $('acctbtn').hidden = false;
    // Header button (DJ, Dec 7): opens the list and jumps to the sign-in box under My spots.
    $('acctbtn').addEventListener('click', function () {
      $('side').classList.add('open'); $('myspots').open = true;
      setTimeout(function () { $('myspots').scrollIntoView({ behavior: 'smooth', block: 'start' }); if (!$('acctform').hidden) $('acctemail').focus(); }, 60);
    });
    if (sb.google) { $('acctgoogle').href = S.googleUrl(); $('acctgoogle').dataset.on = '1'; }
    wireEmailSignIn($('acctform'), $('acctemail'), $('acctmsg'));
    $('acctsync').addEventListener('click', function () { S.sync(); });
    $('acctout').addEventListener('click', function () { S.signOut(); });
  }
  // Email sign-in for a home-screen app (DJ, Dec 9): the email carries a code typed here, plus the link for a browser.
  // form = the email form; msg = where to say what happened. A code row appears under the form once the email is sent.
  function wireEmailSignIn(form, emailInput, msg, onIn) {
    var S = window.BPSync, row = document.createElement('form'); row.className = 'row codeform'; row.hidden = true;
    row.innerHTML = '<input type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,12}" placeholder="Code from the email" aria-label="Sign-in code from the email" required><button class="act" type="submit">Sign in</button>';
    form.parentNode.insertBefore(row, form.nextSibling);
    var em = '';
    form.addEventListener('submit', function (e) {
      e.preventDefault(); em = emailInput.value.trim(); if (!em) return;
      msg.textContent = 'Sending...';
      S.sendLink(em).then(function () { msg.textContent = 'Check ' + em + ' and type the code here. (The link in the email signs in only the browser it opens in.)'; row.hidden = false; row.querySelector('input').focus(); })
        .catch(function (er) { msg.textContent = 'Could not send the email: ' + er.message; });
    });
    row.addEventListener('submit', function (e) {
      e.preventDefault(); var code = row.querySelector('input').value; if (!code || !em) return;
      msg.textContent = 'Checking the code...';
      S.verifyCode(em, code).then(function () { row.hidden = true; row.querySelector('input').value = ''; if (onIn) onIn(); })
        .catch(function (er) { msg.textContent = 'That code did not work (' + er.message.slice(0, 80) + '). Check it, or send a new one.'; });
    });
  }
  function acctStatus(st) {
    if (!$('acct')) return;
    var on = st.state !== 'off' && st.state !== 'signedout';
    $('acctform').hidden = on; $('acctsync').hidden = !on; $('acctout').hidden = !on;
    $('acctgoogle').hidden = on || $('acctgoogle').dataset.on !== '1';
    var who = st.email ? esc(st.email) : 'your account';
    var hb = $('acctbtn'); hb.classList.toggle('on', on);
    hb.textContent = on ? (st.email ? st.email.split('@')[0] : 'Signed in') + ' \u2713' : 'Sign in';
    if (on) applyPending(); else markWaiting();
    $('acctmsg').innerHTML = st.state === 'signedout' ? (st.error ? esc(st.error) : '')
      : st.state === 'syncing' ? 'Signed in as ' + who + '. Syncing...'
      : st.state === 'synced' ? 'Signed in as ' + who + '. Synced ' + esc(hhmm(st.at)) + (st.pushed ? ' (' + st.pushed + ' sent)' : '') + '.'
      : st.state === 'error' ? 'Signed in as ' + who + '. Not synced: ' + esc(st.error || 'unknown error') + '. Changes stay in this browser until it works.' : '';
  }

  // Regions whose depth sources disagree (config regions[].depthConfidence, Sabine: Fable review Dec 8) get a
  // low-confidence note on every spot card's depth line. Zones that name no region belong to the first one.
  function depthLowNote(areaId) {
    var regs = CONFIG.regions || [], a = zoneById[areaId]; if (!a || !regs.length) return null;
    var r = regs.filter(function (x) { return x.id === (a.region || regs[0].id); })[0];
    return r && r.depthConfidence && r.depthConfidence.level === 'low' ? r.depthConfidence.note : null;
  }
  // Zone list, grouped by region once there is more than one (coast expansion Phase 1). Zones that name no region
  // belong to the first one, as in collector/lib.mjs regionConfig.
  function zoneOptions() {
    var opt = function (a) { return '<option value="' + a.id + '">' + esc(a.name) + '</option>'; };
    var regs = CONFIG.regions || [];
    if (regs.length < 2) return CONFIG.areas.map(opt).join('');
    return regs.map(function (r) {
      var zs = CONFIG.areas.filter(function (a) { return (a.region || regs[0].id) === r.id; });
      return zs.length ? '<optgroup label="' + esc(r.name) + '">' + zs.map(opt).join('') + '</optgroup>' : '';
    }).join('');
  }
  function miles(a, b) {
    var R = 3958.8, r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function zoneOf(lat, lng) {
    var best = null, bd = Infinity;
    CONFIG.areas.forEach(function (a) { var d = miles([lat, lng], a.center); if (d < bd) { bd = d; best = a.id; } });
    return best;
  }
  function hasLL(o) { return !!o && typeof o.lat === 'number' && typeof o.lng === 'number' && isFinite(o.lat) && isFinite(o.lng); }
  function nearestRamp(s) {
    var best = null, bd = Infinity;
    RAMPS.forEach(function (r) { var d = miles([s.lat, s.lng], [r.lat, r.lng]); if (d < bd) { bd = d; best = r; } });
    return best ? { ramp: best, miles: bd } : null;
  }

  function loadSpots() {
    var fileSpots = (SPOTS_FILE.spots || []).filter(hasLL).map(function (s) { return Object.assign({}, s, { source: 'file' }); });
    var ids = {}; fileSpots.forEach(function (s) { ids[s.id] = true; });
    var mineSpots = mine.filter(function (s) { return hasLL(s) && !ids[s.id]; }).map(function (s) { return Object.assign({}, s, { source: 'mine' }); });
    mineSpots.forEach(function (s) { ids[s.id] = true; });
    // Spots the finder generated; a thumbs-down hides one (thumbs never change a score).
    var cands = (CANDS_FILE.candidates || []).filter(function (s) { return hasLL(s) && !ids[s.id] && verdictOf(s.id) !== 'down'; })
      .map(function (s) { return Object.assign({ origin: 'candidate', status: 'unverified' }, s, { source: 'candidate' }); });
    SPOTS = fileSpots.concat(mineSpots, cands).map(function (s) { s.area = zoneOf(s.lat, s.lng); s.passMi = passMiOf(s); var fb = fetchFor(s); if (fb) s.fetchByDir = fb; return s; });
    $('mycount').textContent = mine.length + ' spot' + (mine.length === 1 ? '' : 's') + ' saved in this browser; ' + fileSpots.length + ' in the shared file.';
  }

  function verdictOf(id) { var f = feedback[id]; if (!f) return null; for (var i = f.length - 1; i >= 0; i--) if (f[i].verdict) return f[i].verdict; return null; }
  /* ---------- Saves need a sign-in (DJ, Dec 9 20:07 CT: "Force a sign-in", option 2) ----------
   * The map and scores stay open. A new spot, thumb or catch made while signed out is not written to this browser's
   * saved lists: it is held (LS.pending), the sign-in sheet opens, and the held saves are written and synced the moment
   * a session exists (same page with Google, or the page load the email link opens). With no account store configured
   * (config.supabase.url null) nothing is gated. */
  var PENDING = readLS(LS.pending, []); if (!Array.isArray(PENDING)) PENDING = [];
  function signedIn() { var S = window.BPSync; if (!S || !S.enabled()) return true; var st = S.status().state; return st !== 'signedout' && st !== 'off'; }
  function hold(item) { PENDING.push(item); writeLS(LS.pending, PENDING); markWaiting(); return item; }
  function markWaiting() { var hb = $('acctbtn'); if (hb && !signedIn()) hb.textContent = PENDING.length ? 'Sign in (' + PENDING.length + ' waiting)' : 'Sign in'; }
  function applyPending() {
    if (!PENDING.length || !signedIn()) return;
    var list = PENDING; PENDING = []; writeLS(LS.pending, PENDING);
    list.forEach(function (p) {
      if (p.kind === 'spot' && p.spot) mine = mine.filter(function (x) { return x.id !== p.spot.id; }).concat([p.spot]);
      else if (p.kind === 'catch' && p.entry) log.push(p.entry);
      else if (p.kind === 'thumb' && p.entry) { (feedback[p.id] = feedback[p.id] || []).push(p.entry); if (p.logRow) log.push(p.logRow); }
    });
    writeLS(LS.mine, mine); writeLS(LS.fb, feedback); writeLS(LS.log, log);
    try { if (DATA) { loadSpots(); render(); } } catch (e) {}
  }
  function askSignIn(what) {
    var S = window.BPSync, box = document.createElement('div'); box.className = 'signask';
    var n = PENDING.length;
    box.innerHTML = '<p>Your ' + esc(what) + ' is held on this phone and saves to your account the moment you sign in.' + (n > 1 ? ' ' + n + ' saves are waiting.' : '') + '</p>' +
      '<form class="row"><input type="email" autocomplete="email" placeholder="you@example.com" aria-label="Email for a sign-in code" required>' +
      '<button class="act" type="submit">Email me a sign-in code</button></form>' +
      '<p class="notice" data-askmsg></p><div class="row"><a class="act alt-act" data-askgoogle href="#" hidden>Sign in with Google</a>' +
      '<button class="act alt-act" type="button" data-asklater>Not now</button><button class="act alt-act" type="button" data-askdrop>' + (n > 1 ? 'Discard all ' + n : 'Discard') + '</button></div>';
    var pop = sheetOpen('Sign in to save', null, box);
    var g = $('acctgoogle'); if (g && g.dataset.on === '1') { var a = box.querySelector('[data-askgoogle]'); a.href = S.googleUrl(); a.hidden = false; }
    wireEmailSignIn(box.querySelector('form'), box.querySelector('input'), box.querySelector('[data-askmsg]'), function () { pop.close(); });
    box.querySelector('[data-asklater]').addEventListener('click', function () { pop.close(); });
    box.querySelector('[data-askdrop]').addEventListener('click', function () { PENDING = []; writeLS(LS.pending, PENDING); markWaiting(); pop.close(); });
    setTimeout(function () { var i = box.querySelector('input'); if (i) i.focus(); }, 50);
  }
  function addFeedback(id, entry) {
    entry.at = new Date().toISOString(); entry.species = cfg.species; entry.day = DATA.startDate ? dayDate(state.day).date : null; entry.window = state.win;
    var s = SPOTS.filter(function (x) { return x.id === id; })[0];
    var row = s && entry.result != null ? { spotId: id, spotType: s.type, species: shownSpecies(id), result: entry.result, at: entry.at } : null;
    if (!signedIn()) { hold({ kind: 'thumb', id: id, entry: entry, logRow: row }); askSignIn(entry.verdict ? 'thumbs ' + entry.verdict : 'result'); return false; }
    (feedback[id] = feedback[id] || []).push(entry); writeLS(LS.fb, feedback);
    if (row) { log.push(row); writeLS(LS.log, log); }
    return true;
  }

  // Local UTC offset (hours) on the forecast start date, e.g. -6 for CST.
  function utcOffsetH() {
    var p = (DATA.startDate || '2026-01-01').split('-').map(Number), t = Date.UTC(p[0], p[1] - 1, p[2], 12);
    var parts = {}; new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' })
      .formatToParts(new Date(t)).forEach(function (x) { parts[x.type] = Number(x.value); });
    return Math.round((Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour) - t) / 3600000);
  }
  function rebuild() {
    var off = DATA.startDate ? utcOffsetH() : -6;
    CONFIG.areas.forEach(function (a) {
      var d = DATA.areas && DATA.areas[a.id];
      built[a.id] = d && d.hourly ? P.buildDays({ hourly: d.hourly, past: d.past || [], tides: d.tides || [], waterF: d.waterF || [null] }, {
        boat: cfg.boat, fishingWindow: CONFIG.fishingWindow,
        startDate: DATA.startDate, center: a.center, utcOffsetH: off, zone: a.id, riverHigh: (DATA.rivers || []).some(function (r) { return (r.zones || []).indexOf(a.id) >= 0 && r.pct != null && r.pct >= 90; }), flounderRun: d.flounderRun || null, liveSalinity: d.salinity || null
      }) : null;
    });
    // Tide gauge per spot (DJ, Dec 8): the zone's weather with the tides of the gauge on the spot's own water.
    Object.keys(DATA.tideGauges || {}).forEach(function (k) {
      var g = DATA.tideGauges[k], z = zoneById[g.zone], d = DATA.areas && DATA.areas[g.zone];
      built[k] = z && d && d.hourly ? P.buildDays({ hourly: d.hourly, past: d.past || [], tides: g.tides || [], waterF: d.waterF || [null] }, {
        boat: cfg.boat, fishingWindow: CONFIG.fishingWindow,
        startDate: DATA.startDate, center: z.center, utcOffsetH: off, zone: g.zone, riverHigh: (DATA.rivers || []).some(function (r) { return (r.zones || []).indexOf(g.zone) >= 0 && r.pct != null && r.pct >= 90; }), flounderRun: d.flounderRun || null, liveSalinity: d.salinity || null
      }) : null;
    });
  }
  // A spot's own tide key: zone@gauge when it reads another gauge than its zone's, else the zone.
  function tkey(s) { var t = DATA.spotTide && s && DATA.spotTide[s.id]; return t && built[t.key] ? t.key : s.area; }
  function bfor(s) { return built[tkey(s)]; }
  // The zone's data with the spot's own gauge tides swapped in (spot card chart and notes).
  function areaFor(s) {
    var a = areaData(s.area), k = tkey(s), g = DATA.tideGauges && DATA.tideGauges[k];
    if (!a || !g || k === s.area) return a;
    var t = DATA.spotTide[s.id];
    return Object.assign({}, a, { tides: g.tides || [], sources: Object.assign({}, a.sources, { tides: { name: 'NOAA CO-OPS predictions (hilo, MLLW)', station: g.id, stationName: g.name, miles: t.miles, pinned: false, perSpot: true, subordinate: !!g.subordinate } }) });
  }
  function condOf(s) { var b = bfor(s); return b ? b.days[state.day].windows[state.win] : null; }
  // Gulf pass points (config gulfPasses): coordinates from the current or tide station named there.
  var PASSES = null;
  function passes() {
    if (PASSES) return PASSES;
    var list = (CONFIG.gulfPasses && CONFIG.gulfPasses.list) || [], out = [];
    list.forEach(function (g) {
      var pt = null;
      if (g.current) { var cs = ((CONFIG.currents && CONFIG.currents.stations) || []).filter(function (c) { return c.id === g.current; })[0]; if (cs) pt = [cs.lat, cs.lng]; }
      if (!pt && g.station && DATA.areas) Object.keys(DATA.areas).some(function (k) {
        var st = (DATA.areas[k].nearbyStations || []).filter(function (x) { return x.id === g.station && typeof x.lat === 'number'; })[0];
        if (st) pt = [st.lat, st.lng]; return !!pt;
      });
      if (!pt && typeof g.lat === 'number' && typeof g.lng === 'number') pt = [g.lat, g.lng];
      if (pt) out.push(pt);
    });
    return (PASSES = out);
  }
  function passMiOf(s) {
    var ps = passes(); if (!ps.length || !hasLL(s)) return null;
    return Math.min.apply(null, ps.map(function (p) { return miles([s.lat, s.lng], p); }));
  }

  /* ---------- helpers ---------- */
  function areaData(id) { return DATA.areas && DATA.areas[id]; }
  function cond(id) { var b = built[id]; return b ? b.days[state.day].windows[state.win] : null; }
  function dayDate(i) {
    var p = (DATA.startDate || '2026-01-01').split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + i));
    return { label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()], date: (d.getUTCMonth() + 1) + '/' + d.getUTCDate() };
  }
  function arrow(deg, size) { // points where the wind is going
    return '<svg width="' + size + '" height="' + size + '" viewBox="-10 -10 20 20" aria-hidden="true" style="flex:none"><g transform="rotate(' + ((deg + 180) % 360) + ')"><path d="M0 -8 L5 6 L0 3 L-5 6 Z" fill="currentColor"/></g></svg>';
  }
  function hhmm(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { timeZone: CONFIG.timeZone, weekday: 'short', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); }
  var inHg = function (hPa) { return (hPa * 0.02953).toFixed(2); };
  function hourAt(id, h) { var a = areaData(id); return a && a.hourly ? a.hourly[Math.min(h, a.hourly.length - 1)] : null; }
  function clock(ms) { return new Date(ms).toLocaleTimeString('en-US', { timeZone: CONFIG.timeZone, hour: '2-digit', minute: '2-digit', hour12: false }); }
  function dayMs(i) { var p = (DATA.startDate || '2026-01-01').split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2] + i); }
  /* Today follows the clock (DJ, Dec 8): today's spot card chart starts BACK_H hours before now, the best window is
   * picked from hours still ahead, and time-of-day tabs that are over hide. Other days show the full 06-20. */
  var BACK_H = 4;
  function liveH(d) { // hours since local midnight of plan day d when d is today, else null
    if (!DATA || !DATA.startDate) return null;
    var h = (Date.now() - (dayMs(d) - utcOffsetH() * 3600000)) / 3600000;
    return h >= 0 && h < 24 ? h : null;
  }
  function firstHour(d) {
    var n = liveH(d), lo = state.win === 'night' ? 20 : 6, hi = state.win === 'night' ? 24 : 16;
    return n == null ? lo : Math.max(lo, Math.min(hi, Math.floor(n) - BACK_H));
  }
  function hoursOf(day) { return (state.win === 'night' ? day.night : day.hours) || {}; } // chart hours for the picked tab
  function syncWin() {
    var n = liveH(state.day), btns = [].slice.call(document.querySelectorAll('#win button')), open = [];
    var bd = built[state.zone] && built[state.zone].days[state.day];
    btns.forEach(function (x) {
      var w = x.dataset.w, over = (n != null && WIN_END[w] != null && n >= WIN_END[w]) || (w === 'night' && bd && !bd.windows.night);
      x.hidden = !!over; if (!over) open.push(w);
    });
    if (!open.length && btns.length) { btns[btns.length - 1].hidden = false; open.push(btns[btns.length - 1].dataset.w); }
    if (open.length && open.indexOf(state.win) < 0) state.win = open[0];
    btns.forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.w === state.win); });
  }
  function fmtH(h) { h = ((h % 24) + 24) % 24; var hh = Math.floor(h), mm = Math.round((h % 1) * 60); if (mm === 60) { hh += 1; mm = 0; } return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm; }
  function tideTag(t, small) {
    if (!t) return '';
    var body = small ? t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft' : t.changes + ' tide changes &middot; ' + t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft range';
    return '<span class="tide-tag' + (t.fourTide ? ' four' : '') + '" title="Moving water = hours ' + CONFIG.fishingWindow[0] + ':00-' + CONFIG.fishingWindow[1] + ':59 more than 45 min from a turn. Range = largest high-to-low swing.">' +
      (t.fourTide ? '<b>4-tide day</b> ' : small ? t.changes + (t.changes === 1 ? ' change' : ' changes') + ' &middot; ' : '') + body + '</span>' +
      (t.northBlow ? '<span class="front-tag">North wind may drain the flats</span>' : '');
  }

  /* ---------- alerts: stale data, Esri fallback, Esri key expiry ---------- */
  var ESRI_FAILED = false, STALE_H = 2.5, STALE_NIGHT_H = 8, KEY_WARN_DAYS = 30; // no refresh 21:17-04:17
  function staleLimitH() { var h = Number(new Intl.DateTimeFormat('en-US', { timeZone: CONFIG.timeZone, hourCycle: 'h23', hour: 'numeric' }).format(new Date())); return h >= 21 || h < 6 ? STALE_NIGHT_H : STALE_H; }
  function renderAlerts() {
    var out = [], m = CONFIG.map || {};
    var age = DATA.generatedAt ? (Date.now() - Date.parse(DATA.generatedAt)) / 3600000 : null;
    if (age != null && age > staleLimitH()) out.push('<b>Old data:</b> conditions were pulled ' + esc(hhmm(DATA.generatedAt)) + ', ' + (age < 48 ? Math.round(age) + ' hours' : Math.round(age / 24) + ' days') + ' ago' + (navigator.onLine === false ? ' (you are offline; this is the saved copy)' : ' (the hourly update has not landed)') + '. Wind, tide and front calls may be off.');
    if (ESRI_FAILED) out.push('<b>Esri imagery did not load,</b> so the map switched layers. The Esri key may have expired or hit its limit; check it in the ArcGIS dashboard.');
    if (m.esriApiKey && m.esriKeyExpires) {
      var days = Math.floor((Date.parse(m.esriKeyExpires + 'T00:00:00') - Date.now()) / 86400000);
      if (days <= KEY_WARN_DAYS) out.push('<b>Esri key ' + (days < 0 ? 'expired' : 'expires in ' + days + ' day' + (days === 1 ? '' : 's')) + '</b> (' + esc(m.esriKeyExpires) + '). Make a new key in the ArcGIS dashboard and update map.esriApiKey and map.esriKeyExpires in config.json.');
    }
    var el = $('alerts'), html = out.map(function (t) { return '<div class="alert">' + t + '</div>'; }).join('');
    if (el && el.innerHTML !== html) { el.innerHTML = html; if (MAP) setTimeout(function () { MAP.invalidateSize(); }, 0); }
  }

  /* ---------- render ---------- */
  function renderTop() {
    var z = zoneById[state.zone], b = built[state.zone], c = cond(state.zone), a = areaData(state.zone) || { sources: {} };
    $('zone').value = state.zone;
    var age = DATA.generatedAt ? (Date.now() - Date.parse(DATA.generatedAt)) / 3600000 : null;
    $('asof').innerHTML = DATA.generatedAt ? 'Data ' + esc(hhmm(DATA.generatedAt)) + (age > 3 ? ' <b class="stale">(' + Math.round(age) + ' h old)</b>' : '') : '';
    if (!b) { $('cond').innerHTML = '<b class="zname">' + esc(z.name) + '</b><span class="notice">No forecast for this zone this run.</span>'; return; }
    var s = b.days[state.day].summary, dd = dayDate(state.day);
    var phase = { pre: 'Ahead of a front', post: 'Right after a front', warming: 'Warming after a front', stable: 'Stable pattern' }[c.phase];
    var gauge = a.sources && a.sources.waterTemp;
    var wt = c.waterF == null ? 'Water n/a' : 'Water ' + Math.round(c.waterF) + ' F' + (state.day === 0 && gauge ? ' <small>(gauge ' + esc(String(gauge.t).slice(-5)) + ')</small>' : ' <small>(estimate)</small>');
    var wa = WIN_LABEL[state.win].split('-').map(Number), hr = hourAt(state.zone, state.day * 24 + wa[0]);
    var pr = hr && hr.pressure != null ? '<span class="num" title="Forecast sea-level pressure at the start of the window, and its 6 h trend">' + inHg(hr.pressure) + ' inHg ' + c.pressureTrend + '</span>' : '';
    $('cond').innerHTML =
      '<b class="zname">' + esc(z.name) + '</b><span class="muted">' + dd.label + ' ' + dd.date + ' &middot; ' + WIN_LABEL[state.win] + '</span>' +
      '<span class="num">' + arrow(c.windFromDeg, 14) + ' ' + Math.round(c.windMph) + ' mph ' + P.dirName(c.windFromDeg) + '</span>' +
      '<span>Tide ' + (c.tideStage === 'unknown' ? 'n/a' : c.tideStage) + '</span>' +
      '<span>' + wt + '</span>' + pr + '<span>' + phase + '</span>' +
      '<span class="badge ' + s.boat + '"' + (s.boatBorderline ? ' title="' + BORDERLINE_TIP + '"' : '') + '>Boat: ' + boatWord[s.boat] + ' (avg ' + Math.round(s.windAvgMph) + ' mph' + (s.boatBorderline ? ', borderline' : '') + ')</span>';
  }

  /* Day score (DJ, Dec 7): how well the picked zone fishes each day, 0-10. Each suggested or saved spot in the zone is
   * scored for every hour 06-20 (same engine and species as the ranking); the day score is the average of the top 5
   * spots' best hours, divided by 10. Cached per zone, species and feedback count. */
  var DS_CACHE = {};
  function dayScores(zone) {
    var b = built[zone]; if (!b) return [];
    var key = zone + '|' + cfg.species + '|' + JSON.stringify(feedback).length + '|' + log.length + '|' + SPOTS.length + '|' + DATA.generatedAt;
    if (DS_CACHE[key]) return DS_CACHE[key];
    var L = learnLog(), spots = SPOTS.filter(function (s) { return s.area === zone && verdictOf(s.id) !== 'down'; });
    var res = b.days.map(function (day, di) {
      var hrs = Object.keys(day.hours || {}).map(Number); if (!hrs.length) return null;
      var w = day.hours[hrs[0]].waterF; if (w == null) return null;
      var bests = [];
      spots.forEach(function (s) {
        var sps = speciesFor(s, w); sps = cfg.species === 'both' ? sps : sps.indexOf(cfg.species) >= 0 ? [cfg.species] : [];
        var top = null, sd = (bfor(s) || b).days[di] || day;
        sps.forEach(function (k) { var conf = Object.assign({}, cfg, { species: k }), bias = P.typeBias(L, k);
          hrs.forEach(function (h) { var sc = scoreBest(s, (sd.hours || day.hours)[h] || day.hours[h], conf, bias).score; if (top == null || sc > top) top = sc; }); });
        if (top != null) bests.push(top);
      });
      if (!bests.length) return null;
      bests.sort(function (x, y) { return y - x; }); var t5 = bests.slice(0, 5);
      return Math.round(t5.reduce(function (x, y) { return x + y; }, 0) / t5.length) / 10;
    });
    DS_CACHE = {}; DS_CACHE[key] = res; return res;
  }
  function renderDays() {
    var b = built[state.zone];
    if (!b) { $('days').innerHTML = ''; return; }
    var rain = (areaData(state.zone) || {}).rain || [], ds = dayScores(state.zone);
    $('days').innerHTML = b.days.map(function (d, i) {
      var s = d.summary, m = dayDate(i), r = rain[i] || {};
      return '<button class="day' + (i >= PLAN_DAYS ? ' outlook' : '') + (s.tide && s.tide.fourTide ? ' fourtide' : '') + '" data-d="' + i + '" aria-pressed="' + (i === state.day) + '">' +
        '<span class="st ' + s.boat + (s.boatBorderline ? ' bl' : '') + '" title="Boat: ' + boatWord[s.boat] + (s.boatBorderline ? ' (borderline: ' + BORDERLINE_TIP + ')' : '') + '"></span>' +
        '<span class="d">' + m.label + ' <small>' + m.date + '</small></span>' +
        (ds[i] != null ? '<b class="dscore num" title="Day score: how well this zone fishes that day (best hour of its top 5 spots, 0-10)">' + ds[i].toFixed(1) + '</b>' : '') +
        '<span class="w num">' + arrow(s.windFromDeg, 13) + Math.round(s.windAvgMph) + '-' + Math.round(s.windMaxMph) + ' ' + P.dirName(s.windFromDeg) + '</span>' +
        '<small class="num">' + Math.round(s.loF) + '/' + Math.round(s.hiF) + ' F' + (r.pct != null ? ' &middot; ' + r.pct + '%' : '') + '</small>' +
        (i >= FIRM_FROM && i < PLAN_DAYS ? '<span class="firm-tag" title="Wind forecasts firm up over the next day or two; tides are exact.">Firming up</span>' : '') +
        (s.frontToday ? '<span class="front-tag">Front<span class="ft-rest"> passes</span></span>' : '') + tideTag(s.tide, true) + '</button>';
    }).join('');
  }

  function renderSummary() {
    var c = cond(state.zone), b = built[state.zone], a = areaData(state.zone) || {}, z = zoneById[state.zone];
    if (!b) { $('summary').innerHTML = ''; return; }
    var s = b.days[state.day].summary;
    var turns = (a.tides || []).filter(function (e) { return e.h >= state.day * 24 && e.h < state.day * 24 + 24; })
      .map(function (e) { return (e.type === 'H' ? 'H ' : 'L ') + fmtH(e.h) + ' ' + e.ft.toFixed(1); }).join(' &middot; ');
    var t = a.sources && a.sources.tides;
    var dayOff = (a.tides || []).filter(function (e) { return e.h >= state.day * 24 && e.h < state.day * 24 + 24 && e.offsetFt; })
      .map(function (e) { return e.offsetFt; });
    var offNote = dayOff.length ? ', incl. ' + (dayOff[0] > 0 ? '+' : '') + dayOff[0].toFixed(1) + (dayOff.length > 1 && Math.abs(dayOff[dayOff.length - 1] - dayOff[0]) >= 0.05 ? ' to ' + (dayOff[dayOff.length - 1] > 0 ? '+' : '') + dayOff[dayOff.length - 1].toFixed(1) : '') + ' ft measured offset' : '';
    $('summary').innerHTML =
      (s.tide ? tideTag(s.tide, false) : '') + waterLevelLine(a) + riverLine(state.zone) + currentLine(state.zone) +
      (turns ? '<span class="notice num">Tides (' + esc(t ? t.stationName : '') + ', ft MLLW' + offNote + '): ' + turns + '</span>' : '<span class="notice">Tide not loaded for this zone, so tide is left out of the score.</span>') +
      skyLine(z, c) + frontLine(a, b) + gigLine(a, z);
    // Bottom of the page (DJ, Dec 8): what the NWS forecasters wrote about fronts sits under a closed "Notes" line.
    // No fixed text on the page (DJ: "if it's stagnant text, it needs to go"): the bait, species and go/stay
    // paragraphs are no longer shown. Labels, units and live data stay.
    if ($('notesbody')) { var afdH = afdBlock(a); $('notesbody').innerHTML = afdH; $('notes').hidden = !afdH; }
  }

  // Measured water level vs the tide table at the nearest gauge. Shown for today only: the gap fades as the weather
  // that caused it changes (no fixed rule; treat anything past about 12-24 h as unknown).
  function waterLevelLine(a) {
    var w = a.waterLevel;
    if (!w) return state.day === 0 ? '<span class="notice">No live water-level gauge answered for this zone this run.</span>' : '';
    if (state.day !== 0) return '';
    var off = w.offsetFt, word = Math.abs(off) < 0.15 ? 'running close to the table' : 'running ' + Math.abs(off).toFixed(1) + ' ft ' + (off > 0 ? 'above' : 'below') + ' the table';
    return '<span class="wl ' + (off <= -0.3 ? 'low' : off >= 0.3 ? 'high' : '') + '"><b>Water level now:</b> ' + word + ' at ' + esc(w.stationName || w.station) + ' (' + w.observedFt.toFixed(1) + ' ft measured vs ' + w.predictedFt.toFixed(1) + ' ft predicted, ' + esc(String(w.t).slice(-5)) + ').' + (a.tideOffset ? ' Listed turns include this gap, fading to zero over ' + a.tideOffset.fadeHours + ' h.' : ' Today\'s turns may come in ' + (off < 0 ? 'lower' : 'higher') + ' than listed.') + '</span>';
  }
  // Pass currents for the selected day (NOAA predictions at the passes feeding this zone). Display only.
  function currentLine(zoneId) {
    var cs = (DATA.currents || []).filter(function (c) { return (c.zones || []).indexOf(zoneId) >= 0; });
    if (!cs.length) return '';
    var d0 = state.day * 24, d1 = d0 + 24;
    return cs.map(function (c) {
      var ev = c.events.filter(function (e) { return e.h >= d0 && e.h < d1; });
      if (!ev.length) return '';
      return '<span class="notice num"><b>Current, <a href="' + esc(c.source) + '" target="_blank" rel="noopener">' + esc(c.name) + '</a>:</b> ' + ev.map(function (e) {
        return e.type === 'slack' ? 'slack ' + fmtH(e.h - d0) : (e.type === 'flood' ? 'flood ' : 'ebb ') + Math.abs(e.kt).toFixed(1) + ' kt ' + fmtH(e.h - d0);
      }).join(' &middot; ') + '</span>';
    }).join('');
  }
  // River flow into this zone (USGS gauges). Display only, not in the score.
  function riverLine(zoneId) {
    var rs = (DATA.rivers || []).filter(function (r) { return (r.zones || []).indexOf(zoneId) >= 0; });
    if (!rs.length) return '';
    return '<span class="notice num"><b>River flow:</b> ' + rs.map(function (r) {
      var hi = r.pct != null && r.pct >= 90, lo = r.pct != null && r.pct <= 10;
      return '<a href="' + esc(r.source) + '" target="_blank" rel="noopener">' + esc(r.river) + '</a> ' + Math.round(r.cfs).toLocaleString('en-US') + ' cfs' +
        (r.pct != null ? ' (' + (hi ? '<b>high</b>, ' : lo ? 'low, ' : '') + r.pct + 'th percentile of the past year' + (r.trend ? ', ' + r.trend + ' over 7 days' : '') + ')' : r.trend ? ' (' + r.trend + ' over 7 days)' : '');
    }).join(' &middot; ') + '</span>';
  }
  function skyLine(z, c) {
    var st = P.sunTimes(dayMs(state.day), z.center[0], z.center[1]), m = P.moonPhase(dayMs(state.day) + 18 * 3600000);
    return '<span class="notice num">Sunrise ' + clock(st.riseMs) + ' &middot; sunset ' + clock(st.setMs) + ' &middot; moon ' + m.name.toLowerCase() + ', ' + Math.round(m.illum * 100) + '% lit' +
      (c && c.cloud != null ? ' &middot; sky ' + Math.round(c.cloud * 100) + '% cloud (' + WIN_LABEL[state.win] + ')' : '') + '</span>';
  }
  // Q8 flounder gigging night, 20:00-23:00: under 30% moon, wind under 10 mph, water not more than 0.5 ft over the table.
  function gigLine(a, z) {
    if (!(cfg.species === 'flounder' || cfg.species === 'both') || !a.hourly) return '';
    var h0 = state.day * 24 + 20, hrs = a.hourly.slice(h0, h0 + 4); if (hrs.length < 4) return '';
    var m = P.moonPhase(dayMs(state.day) + 26 * 3600000), off = state.day === 0 && a.waterLevel ? a.waterLevel.offsetFt : null;
    var g = P.gigNight(hrs, m.illum, off); if (!g) return '';
    var why = [(g.dark ? '' : 'moon ') + Math.round(g.illum * 100) + '% lit', (g.calm ? '' : 'wind ') + Math.round(g.windMph) + ' mph'];
    if (g.level != null) why.push(g.level ? 'water near the table' : 'water running high');
    return '<span class="notice"><b>Gig night 20-23:</b> ' + (g.ok ? 'good, dark and calm' : 'poor') + ' (' + why.join(', ') + ').' +
      (function () { var d = new Date(dayMs(state.day)); return P.seasonNote('flounder', d.getUTCMonth() + 1, d.getUTCDate(), state.zone) ? (/^sabine_/.test(state.zone || '') ? ' Closed season on at least one side of the state line (Louisiana Oct 15 to Nov 30, Texas Nov 1 to Dec 14).' : ' Closed season: none can be kept, so no gigging.') : ''; })() + '</span>';
  }
  // Front check: the computed front (wind shift + temperature drop) and the pressure jump behind it. What the NWS
  // forecasters wrote (afdBlock) goes in the Notes at the bottom of the page.
  function frontLine(a, b) {
    var day = state.day, out = '';
    var fs = b.fronts.filter(function (h) { return h >= day * 24 - 12 && h < day * 24 + 36; });
    var checks = P.frontChecks(a.hourly || [], fs, a.past || []);
    checks.forEach(function (k) {
      var d = Math.floor(k.h / 24), dd = dayDate(d);
      out += '<span class="front-tag">Front ~' + dd.label + ' ' + fmtH(k.h) + '</span><span class="notice">' +
        (k.confirmed == null ? 'No pressure data to check it.' : k.confirmed ? 'Pressure jumps ' + (k.riseHpa * 0.02953).toFixed(2) + ' inHg behind it, which backs it up.' : 'Pressure only moves ' + (k.riseHpa * 0.02953).toFixed(2) + ' inHg, so it may be weak.') + '</span>';
    });
    return out;
  }
  function afdBlock(a) {
    var out = '', off = a.sources && a.sources.forecast && a.sources.forecast.office, afd = DATA.afd && off && DATA.afd[off];
    if (afd) {
      out += '<details class="afd"><summary>NWS forecasters on fronts (' + esc(afd.office) + ', ' + esc(hhmm(afd.issued)) + ')</summary>' +
        (afd.lines.length ? '<ul>' + afd.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '<p class="notice">No mention of a front in the latest discussion.</p>') +
        '<a href="' + esc(afd.url) + '" target="_blank" rel="noopener">Full discussion</a></details>';
    }
    return out;
  }

  function renderSpecies() {
    $('sp').innerHTML = ORDER.map(function (k) {
      return '<button data-sp="' + k + '" aria-pressed="' + (cfg.species === k) + '"><span class="dot ' + k + '"></span>' + P.SPECIES[k].label + '</button>';
    }).join('') + '<button data-sp="both" aria-pressed="' + (cfg.species === 'both') + '">All</button>';
  }

  function inView() {
    if (!MAP) return SPOTS;
    // 0.3 mi wider than the map: a spot whose pin is just off screen still counts when its glow is on screen.
    var b0 = MAP.getBounds(), dLat = GLOW_MI / 69.05, dLng = GLOW_MI / (69.17 * Math.cos(b0.getCenter().lat * Math.PI / 180));
    var bb = L.latLngBounds([b0.getSouth() - dLat, b0.getWest() - dLng], [b0.getNorth() + dLat, b0.getEast() + dLng]);
    var showC = !LAY.cands || MAP.hasLayer(LAY.cands);
    // A patch can be drawn at any of its stations (the side that scores best), so it counts if any of them is on screen;
    // ranked() then keeps only results whose drawn pin is on screen (DJ, Dec 7: #1 was ranked but drawn off-screen).
    return SPOTS.filter(function (s) {
      if (!showC && s.source === 'candidate') return false;
      return bb.contains([s.lat, s.lng]) || (s.stations || []).some(function (t) { return bb.contains([t.lat, t.lng]); });
    });
  }

  // Learning: only fished-it results and logged catches teach the score (DJ, Dec 8). Thumbs only hide or keep a pin.
  // typeBias turns the log into a 0.85-1.15 multiplier per spot type and species.
  function learnLog() { return log; }
  // Species a spot ranks for: your picks on your spots (main species first), habitat fit on suggestions,
  // every species on an older spot of yours saved before species picks existed.
  function speciesFor(s, waterF) {
    if (s.species && s.species.length) return s.species.filter(function (k) { return P.SPECIES[k]; });
    if (s.source === 'candidate') return ORDER.filter(function (k) { return P.fitsSpecies(s, k, waterF); });
    return ORDER.slice();
  }
  // A suggested reef or flat carries up to 4 stations (sides). Every station is scored for this day and window and
  // the best one is shown, so the pin moves to the lee, windward, deep or shallow side as the engine's rules favor it.
  function scoreBest(s, c, conf, bias) {
    if (!s.stations || s.stations.length < 2) return P.scoreSpot(s, c, conf, bias);
    var best = null;
    s.stations.forEach(function (st, i) {
      var v = Object.assign({}, s, st, { stationIdx: i }); delete v.fetchByDir;
      v.passMi = passMiOf(v);
      var fb = fetchFor(v); if (fb) v.fetchByDir = fb;
      var r = P.scoreSpot(v, c, conf, bias);
      if (!best || r.score > best.score) best = r;
    });
    return best;
  }
  var SHOWN = {}; // spot id -> the station shown for the current selection (for map pins and panning)
  // spot id -> the species its card shows now. Under All fish a fished-it result or a catch is tagged with this, so it
  // teaches that species only (engine typeBias counts a row with no species for every species). Review, Dec 9.
  var CARD_SP = window.__bpCardSp = {};
  function shownSpecies(id) { return cfg.species === 'both' ? (CARD_SP[id] || null) : cfg.species; }
  function ranked() {
    var out = [], L = learnLog(); SHOWN = {};
    inView().forEach(function (s) {
      var c = condOf(s); if (!c || c.waterF == null) return;
      var sps = speciesFor(s, c.waterF);
      if (cfg.species === 'both') {
        if (!sps.length) return;
        var all = sps.map(function (k) { var r = scoreBest(s, c, Object.assign({}, cfg, { species: k }), P.typeBias(L, k)); r.species = k; return r; });
        // Your main species leads on your spots; on suggestions the best-scoring fit leads.
        if (!(s.species && s.species.length)) all.sort(function (x, y) { return y.score - x.score; });
        all[0].fits = sps; out.push(all[0]);
      } else {
        if (sps.indexOf(cfg.species) < 0) return;
        var r = scoreBest(s, c, cfg, P.typeBias(L, cfg.species)); r.species = cfg.species; out.push(r);
      }
    });
    // Rank only what you can see: the pin (at the chosen station) or the fish on its glow, inside the part of the map
    // the panel does not cover (DJ, Dec 8: zooming in on #1's glow pushed the pin off screen and the zone vanished).
    out.forEach(function (r) { SHOWN[r.spot.id] = r.spot; CARD_SP[r.spot.id] = r.species; });
    if (MAP) {
      var vb = visibleBounds(), vbFish = vb.pad(0.08);
      out = out.filter(function (r) {
        if (vb.contains([r.spot.lat, r.spot.lng])) return true;
        // The fish is drawn up to 24 px off its true point, and the glow can be on screen when the fish is just under
        // the panel: keep the spot while the fish (with a small margin) or any part of its bright glow is visible.
        r.zone = zoneOf2(r); return vbFish.contains(r.zone.fish) || (r.zone.bright || []).some(function (p) { return vb.contains(p); });
      });
    }
    return spread(out.sort(function (x, y) { return y.score - x.score; }));
  }
  // The part of the map you can see: the phone's bottom panel (or a side panel) covers some of the map box.
  // The map center that puts a point in the middle of the part of the map the panel does not cover. On a phone the
  // panel covers the bottom of the map, so the map's own center sits at the panel's top edge (half hidden).
  function centerFor(ll, zoom) {
    var m = MAP.getContainer().getBoundingClientRect(), vb = visibleBounds(), z = zoom == null ? MAP.getZoom() : zoom;
    var sw = MAP.latLngToContainerPoint(vb.getSouthWest()), ne = MAP.latLngToContainerPoint(vb.getNorthEast());
    var dx = m.width / 2 - (sw.x + ne.x) / 2, dy = m.height / 2 - (sw.y + ne.y) / 2;
    return MAP.unproject(MAP.project(L.latLng(ll), z).add([dx, dy]), z);
  }
  function visibleBounds() {
    var m = MAP.getContainer().getBoundingClientRect(), side = document.getElementById('side'), w = m.width, h = m.height;
    if (side && side.offsetParent !== null) {
      var r = side.getBoundingClientRect();
      if (r.top > m.top + 60 && r.top < m.bottom && r.left <= m.left + 20 && r.right >= m.right - 20) h = r.top - m.top;
      else if (r.left > m.left + 60 && r.left < m.right && r.top <= m.top + 20 && r.bottom >= m.bottom - 20) w = r.left - m.left;
    }
    return L.latLngBounds(MAP.containerPointToLatLng([0, Math.max(40, h)]), MAP.containerPointToLatLng([Math.max(40, w), 0]));
  }
  /* Spread the ranking (DJ, Dec 7): at most SPREAD_MAX suggested spots within any circle about a sixth of the map
   * width across, so one hotspot can't fill the top 10. Zoomed in, the circle shrinks and a single area can still
   * fill the list. Your own spots are never held back. Spots held back keep their score and follow in order. */
  var SPREAD_MAX = 2;
  function spread(sorted) {
    if (!MAP || sorted.length <= TOP_N) return sorted;
    var bb = MAP.getBounds(), rMi = Math.max(0.4, miles([bb.getCenter().lat, bb.getWest()], [bb.getCenter().lat, bb.getEast()]) / 6);
    var keep = [], held = [];
    sorted.forEach(function (r) {
      var at = SHOWN[r.spot.id] || r.spot;
      if (r.spot.source !== 'candidate' || keep.length >= TOP_N) { (keep.length >= TOP_N ? held : keep).push(r); return; }
      var near = keep.filter(function (k) { var b = SHOWN[k.spot.id] || k.spot; return k.spot.source === 'candidate' && miles([at.lat, at.lng], [b.lat, b.lng]) < rMi; }).length;
      (near >= SPREAD_MAX ? held : keep).push(r);
    });
    return keep.concat(held);
  }

  /* Hourly bite curve (DJ, Dec 6): the open spot (or the top-ranked one) re-scored for each hour 06:00-20:00 of the
   * picked day, with the same engine and rules as the ranking. Hours in the picked time-of-day window are outlined. */
  /* Spot card timeline (DJ, Dec 7): spot score + rank, best window and why, then one shared chart: tide curve, hourly
   * bite bars (fixed 50-100 scale, same on every spot and day), sunrise/sunset. Detail adds a slim wind/pressure/air strip.
   * A best window is named only when its 2 hours beat the rest of the day by BEST_DELTA+ points; otherwise "steady". */
  var BEST_DELTA = 5, BAR_MIN = 50, CARD_VIEW = 'bayplanner.cardview.v1';
  var cardView = readLS(CARD_VIEW, 'basic'), tapH = null;
  function bestWindow(pts, nowH) {
    var ok = pts.filter(function (p) { return p.s != null; }); if (ok.length < 4) return null;
    var best = null;
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1]; if (a.s == null || b.s == null || b.h !== a.h + 1) continue;
      if (nowH != null && b.h < Math.floor(nowH)) continue; // today: skip windows that are already over
      var m = (a.s + b.s) / 2; if (!best || m > best.s) best = { h0: a.h, h1: a.h + 2, s: m };
    }
    if (!best) return null;
    var rest = ok.filter(function (p) { return p.h < best.h0 || p.h >= best.h1; }).map(function (p) { return p.s; }).sort(function (x, y) { return x - y; });
    var med = rest[Math.floor(rest.length / 2)];
    best.typical = med; best.delta = best.s - med; best.clear = best.delta >= BEST_DELTA;
    var allMed = ok.map(function (p) { return p.s; }).sort(function (x, y) { return x - y; })[Math.floor(ok.length / 2)];
    best.dips = ok.filter(function (p) { return p.s <= allMed - BEST_DELTA; }).map(function (p) { return p.h; });
    var steady = ok.filter(function (p) { return best.dips.indexOf(p.h) < 0; }).map(function (p) { return p.s; });
    best.lo = Math.min.apply(null, steady); best.hi = Math.max.apply(null, steady);
    return best;
  }
  function hhs(h) { h = h % 24; return (h < 10 ? '0' : '') + h; }
  function spans(hours) { // [11,12,20] -> "11-13, 20"
    var out = [], i = 0;
    while (i < hours.length) { var j = i; while (j + 1 < hours.length && hours[j + 1] === hours[j] + 1) j++; out.push(j > i ? hhs(hours[i]) + '-' + hhs(hours[j] + 1) : hhs(hours[i])); i = j + 1; }
    return out.join(', ');
  }
  function tideNote(a, d, h0, h1) {
    var tides = (a && a.tides) || [], t0 = d * 24 + h0, t1 = d * 24 + h1;
    if (!tides.length) return '';
    var prev = tides.filter(function (e) { return e.h <= t0; }).pop(), next = tides.filter(function (e) { return e.h > t0; })[0];
    var word = function (e) { return (e.type === 'H' ? 'high' : 'low'); };
    if (next && next.h < t1 + 0.75 && next.h > t0 - 0.75) return 'Tide turns at the ' + fmtH(next.h - d * 24) + ' ' + word(next) + '.';
    if (prev && next) {
      var rising = prev.type === 'L';
      if (next.h - t1 <= 3) return (rising ? 'Rising' : 'Falling') + ' tide into the ' + fmtH(next.h - d * 24) + ' ' + word(next) + '.';
      return (rising ? 'Incoming' : 'Outgoing') + ' after the ' + fmtH(prev.h - d * 24) + ' ' + word(prev) + '.';
    }
    return '';
  }
  function windNote(a, d, h0) {
    var hr = a && a.hourly; if (!hr) return '';
    var now = hr[d * 24 + h0], before = hr[Math.max(0, d * 24 + h0 - 6)]; if (!now) return '';
    var dir = P.dirName(now.windFrom), w = Math.round(now.windMph), w0 = before ? Math.round(before.windMph) : w;
    return dir + ' wind ' + (w0 - w >= 4 ? 'easing ' + w0 + ' to ' + w + ' mph' : w - w0 >= 4 ? 'building ' + w0 + ' to ' + w + ' mph' : w + ' mph');
  }
  function whyFor(r, a, d, h0, h1, day) {
    var parts = [tideNote(a, d, h0, h1)];
    var wn = windNote(a, d, h0), c = hoursOf(day)[h0], sc = c ? scoreBest(SPOTS.filter(function (x) { return x.id === r.spot.id; })[0] || r.spot, c, Object.assign({}, cfg, { species: r.species || cfg.species })) : null;
    var why = sc ? sc.why : [];
    var shel = why.filter(function (w) { return w.k === 'shelter'; })[0];
    if (wn) parts.push(wn + (shel ? (shel.neg ? ', and it blows onto this spot.' : ', and this spot is in its lee.') : '.'));
    var z = zoneById[r.spot.area], st = z && P.sunTimes(dayMs(d), z.center[0], z.center[1]), off = utcOffsetH();
    if (st) { var set = (st.setMs - dayMs(d)) / 3600000 + off, rise = (st.riseMs - dayMs(d)) / 3600000 + off; if (h0 <= set + 0.5 && h1 >= set - 1) parts.push('Around sunset.'); else if (h0 <= rise + 1 && h1 >= rise - 0.5) parts.push('Around sunrise.'); }
    var other = why.filter(function (w) { return !w.neg && w.k !== 'shelter' && w.k !== 'tide'; })[0];
    if (other) parts.push(other.t);
    return parts.filter(Boolean).join(' ');
  }
  // Steady day: describe the whole day (wind over the day, lee or exposed), not one window.
  function steadyWhy(r, a, d, day) {
    var nt = state.win === 'night', e0 = nt ? 20 : 6, e1 = nt ? 29 : 20;
    var hr = a && a.hourly; if (!hr || !hr[d * 24 + e1]) return '';
    var w0 = hr[d * 24 + e0], w1 = hr[d * 24 + e1], mid = hoursOf(day)[nt ? 24 : 13];
    var base = SPOTS.filter(function (x) { return x.id === r.spot.id; })[0] || r.spot;
    var sc = mid ? scoreBest(base, mid, Object.assign({}, cfg, { species: r.species || cfg.species })) : null;
    var shel = sc && sc.why.filter(function (w) { return w.k === 'shelter'; })[0];
    var a0 = Math.round(w0.windMph), a1 = Math.round(w1.windMph);
    return P.dirName(w0.windFrom) + ' wind ' + (Math.abs(a0 - a1) >= 4 ? a0 + ' to ' + a1 + ' mph' : 'about ' + Math.round((a0 + a1) / 2) + ' mph') + ' over the ' + (nt ? 'night' : 'day') +
      (shel ? (shel.neg ? ', blowing onto this spot.' : ', and this spot is in its lee.') : '.');
  }
  // Name the cause only where we know it: slack-tide hours. Other dips point to the bars (Detail) for the score.
  function dipNote(dips, day) {
    if (!dips.length) return '';
    var hs = hoursOf(day), slack = dips.filter(function (h) { return hs[h] && hs[h].tideStage === 'slack'; });
    var other = dips.filter(function (h) { return slack.indexOf(h) < 0; });
    if (!other.length) return ' Dips are slack tide.';
    return (slack.length ? ' ' + spans(slack) + ' is slack tide.' : '') + ' Tap the bars in Detail to see ' + spans(other) + '.';
  }
  // Bait line (DJ, Dec 9): bait class from TPWD report mentions by water temp, weight from fish depth, wind and current.
  function baitHtml(r, day, bw, night) {
    var hs = hoursOf(day), h = bw && bw.clear ? bw.h0 : night ? 24 : 13, c = hs[h];
    if (!c) { var ks = Object.keys(hs); c = ks.length ? hs[ks[Math.floor(ks.length / 2)]] : null; }
    if (!c || c.waterF == null) return '';
    var ws = []; for (var k = 6; k <= 17; k++) if (day.hours && day.hours[k]) ws.push(day.hours[k].windMph);
    var base = SPOTS.filter(function (x) { return x.id === r.spot.id; })[0] || r.spot;
    var b = P.baitLine(base, c, Object.assign({}, cfg, { species: r.species || cfg.species }), { windAvgMph: ws.length ? ws.reduce(function (x, y) { return x + y; }, 0) / ws.length : null });
    return b ? '<p class="tl-bait"><b>Throw:</b> ' + esc(b.text) + '</p>' : '';
  }
  function renderCurve(list) {
    var el = $('curve'); if (!el) return;
    var idx = -1; list.some(function (x, i) { if (x.spot.id === state.spot) { idx = i; return true; } return false; });
    var r = idx >= 0 ? list[idx] : list[0]; if (idx < 0) idx = 0;
    var b = r && bfor(r.spot), day = b && b.days[state.day], a = r && areaFor(r.spot);
    if (!r || !day || !day.hours) { el.innerHTML = ''; return; }
    var cv = curvePoints(r, day, state.day); if (!cv) { el.innerHTML = ''; return; }
    var pts = cv.pts, sp = cv.sp, bw = bestWindow(pts, cv.now), d = state.day, s = r.spot;
    var night = state.win === 'night';
    X0 = night ? cv.from - 0.5 : cv.from === 6 ? 5 : cv.from; X1 = night ? 30 : 21; NOW = cv.now;
    var depth = s.depthShallowFt != null && s.depthDeepFt != null ? ', ' + Math.round(s.depthShallowFt) + '-' + Math.round(s.depthDeepFt) + ' ft' : '';
    var head = '<div class="tl-head"><div class="tl-id"><b class="tl-name">' + esc(s.name.split(',')[0]) + '</b>' +
      '<span class="tl-sub">' + esc((zoneById[s.area] || {}).name || '') + ' &middot; ' + esc((P.TYPE_LABEL[s.type] || s.type || '').toLowerCase()) + (s.bottom ? ' &middot; ' + esc(s.bottom) : '') + depth + ' &middot; ' + esc(P.SPECIES[sp].label.toLowerCase()) + '</span>' +
      '<span class="tl-rank">#' + (idx + 1) + ' of ' + list.length + ' spots in view for ' + WIN_LABEL[state.win] + ' (' + Math.round(r.score) + ')</span></div>' +
      '<div class="tl-ring" title="Spot score: its best 2 hours of the day"><b class="num">' + Math.round(bw ? bw.s : r.score) + '</b><small>spot</small></div></div>';
    var best = '';
    if (bw && bw.clear) best = '<div class="tl-best"><div class="bt"><b>Best ' + hhs(bw.h0) + ':00-' + hhs(bw.h1) + ':00</b><span class="chip go">' + Math.round(bw.s) + ', +' + Math.round(bw.delta) + ' over ' + (cv.now != null ? 'the rest' : night ? 'the night' : 'the day') + '</span></div><p>' + esc(whyFor(r, a, d, bw.h0, bw.h1, day)) + '</p></div>';
    else if (bw) best = '<div class="tl-best steady"><div class="bt"><b>Steady ' + (cv.now != null ? (night ? 'rest of tonight' : 'rest of today') : night ? 'all night' : 'all day') + ', ' + Math.round(bw.lo) + (bw.hi !== bw.lo ? '-' + Math.round(bw.hi) : '') + '</b>' + (bw.dips.length ? '<span class="chip dip">dips ' + spans(bw.dips) + '</span>' : '') + '</div>' +
      '<p>No 2 hours beat the rest of the ' + (night ? 'night' : 'day') + ' by ' + BEST_DELTA + '+ points (best ' + Math.round(bw.s) + ', typical ' + Math.round(bw.typical) + '). ' + esc(steadyWhy(r, a, d, day)) +
      dipNote(bw.dips, day) + '</p></div>';
    if (night) { var mn = P.moonPhase(dayMs(d) + 24 * 3600000), wc = day.windows.night;
      best += '<p class="tl-conf"><b>Night score is new, low confidence.</b> Day model plus night rules: moon, trout over bare bottom, flounder on dark calm shallows. Moon ' + Math.round(mn.illum * 100) + '% lit' + (wc && wc.moonUp != null ? ', up ' + Math.round(wc.moonUp * 10) + ' of 10 hours' : '') + '. Your catch log will tune it.</p>'; }
    best += baitHtml(r, day, bw, night);
    el.innerHTML = head + best + '<div class="tl-chart">' + timelineSvg(r, a, day, pts, bw) + '</div>' +
      '<p class="tl-tap num" id="tltap"></p>' +
      (cardView === 'detail' ? '<div class="tl-legend"><span><i class="lb"></i>bite by hour (' + BAR_MIN + '-100)</span><span><i class="lb best"></i>best</span><span><i class="lb dip"></i>dip</span><span><i class="ll"></i>tide, ft</span></div>' + stripSvg(a, d) : '') +
      footLine(s, d, a) + tideSourceLine(s, a) + salinityLine(s, a, day) +
      '<div class="tl-tog" role="group" aria-label="Card view"><button type="button" data-cv="basic" aria-pressed="' + (cardView !== 'detail') + '">Basic</button><button type="button" data-cv="detail" aria-pressed="' + (cardView === 'detail') + '">Detail</button></div>';
    el.onclick = function (e) {
      var t = e.target.closest('[data-cv]'); if (t) { cardView = t.getAttribute('data-cv'); writeLS(CARD_VIEW, cardView); renderCurve(list); return; }
      var bar = e.target.closest('[data-h]'); if (bar) showTap(Number(bar.getAttribute('data-h')), pts, day, a, d);
    };
    if (tapH != null) showTap(tapH, pts, day, a, d);
  }
  function showTap(h, pts, day, a, d) {
    var el = document.getElementById('tltap'), p = pts.filter(function (x) { return x.h === h; })[0]; if (!el || !p) return;
    tapH = h; var c = hoursOf(day)[h], hr = a && a.hourly && a.hourly[d * 24 + h];
    el.textContent = hhs(h) + ':00  score ' + (p.s == null ? 'n/a' : p.s) + (c ? '  tide ' + c.tideStage : '') + (hr ? '  ' + Math.round(hr.windMph) + ' mph ' + P.dirName(hr.windFrom) + (hr.gustMph != null && hr.gustMph > hr.windMph ? ' gust ' + Math.round(hr.gustMph) : '') : '');
  }
  var X0 = 5, X1 = 21, TLW = 360, NOW = null; // X1 is 30 (06:00 next day) on the night tab // X0/NOW set per card: today starts BACK_H hours before now
  function axisHours() { var f = Math.ceil(X0), step = X1 - f <= 9 ? 1 : 2, out = []; if (step === 2 && f % 2) f++; for (var h = f; h <= X1 - 1; h += step) out.push(h); return out; }
  function tx(h) { return ((h - X0) / (X1 - X0)) * TLW; }
  function timelineSvg(r, a, day, pts, bw) {
    var d = state.day, H = 176, top = 30, bot = H - 20, tides = (a && a.tides) || [], z = zoneById[r.spot.area];
    var lvl = []; for (var t = X0; t <= X1 + 0.001; t += 0.25) lvl.push({ t: t, ft: tides.length ? P.tideAt(d * 24 + t, tides).ft : null });
    var have = lvl.filter(function (q) { return q.ft != null; }), evs = tides.filter(function (e) { return e.h > d * 24 + X0 && e.h < d * 24 + X1; });
    var vals = have.map(function (q) { return q.ft; }).concat(evs.map(function (e) { return e.ft; }));
    var lo = vals.length ? Math.min.apply(null, vals) : 0, hi = vals.length ? Math.max.apply(null, vals) : 1; if (hi - lo < 0.5) { var mid = (hi + lo) / 2; lo = mid - 0.25; hi = mid + 0.25; }
    var fy = function (ft) { return top + 14 + (hi - ft) / (hi - lo) * (bot - top - 28); };
    var out = '<svg viewBox="0 0 ' + TLW + ' ' + H + '" class="tl-svg" role="img" aria-label="Tide, bite by hour, sunrise and sunset">';
    var st = z && P.sunTimes(dayMs(d), z.center[0], z.center[1]), off = utcOffsetH();
    var rise = st ? (st.riseMs - dayMs(d)) / 3600000 + off : null, set = st ? (st.setMs - dayMs(d)) / 3600000 + off : null;
    if (rise != null) {
      if (rise > X0) out += '<rect class="night" x="0" y="0" width="' + tx(rise).toFixed(1) + '" height="' + bot + '"/>';
      if (set < X1) out += '<rect class="night" x="' + Math.max(0, tx(set)).toFixed(1) + '" y="0" width="' + (TLW - Math.max(0, tx(set))).toFixed(1) + '" height="' + bot + '"/>';
    }
    if (bw && bw.clear) out += '<rect class="bestband" x="' + tx(bw.h0).toFixed(1) + '" y="' + (top - 6) + '" width="' + (tx(bw.h1) - tx(bw.h0)).toFixed(1) + '" height="' + (bot - top + 6) + '" rx="4"/>';
    if (cardView === 'detail') pts.forEach(function (p) {
      var f = p.s == null ? 0 : Math.max(0.03, Math.min(1, (p.s - BAR_MIN) / (100 - BAR_MIN))), bh = f * (bot - top) * 0.8;
      var cls = 'cb' + (bw && bw.clear && p.h >= bw.h0 && p.h < bw.h1 ? ' best' : bw && bw.dips.indexOf(p.h) >= 0 ? ' dip' : '');
      out += '<rect class="' + cls + '" data-h="' + p.h + '" x="' + (tx(p.h) + 1.5).toFixed(1) + '" y="' + (bot - bh).toFixed(1) + '" width="' + (tx(X0 + 1) - 3).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2"><title>' + hhs(p.h) + ':00 ' + (p.s == null ? 'no data' : 'score ' + p.s) + '</title></rect>';
    });
    if (have.length) {
      var path = have.map(function (q, i) { return (i ? 'L' : 'M') + tx(q.t).toFixed(1) + ',' + fy(q.ft).toFixed(1); }).join('');
      if (cardView !== 'detail') out += '<path class="tidefill" d="' + path + 'L' + tx(have[have.length - 1].t).toFixed(1) + ',' + bot + 'L' + tx(have[0].t).toFixed(1) + ',' + bot + 'Z"/>';
      out += '<path class="tideline" d="' + path + '"/>';
      evs.forEach(function (e) { var x = tx(e.h - d * 24), y = fy(e.ft), end = x > TLW - 70, start = x < 70;
        out += '<circle class="tev" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4"/><text class="evl" x="' + x.toFixed(1) + '" y="' + (e.type === 'H' || y + 16 > bot - 3 ? y - 9 : y + 16).toFixed(1) + '" text-anchor="' + (end ? 'end' : start ? 'start' : 'middle') + '">' + (e.type === 'H' ? 'High ' : 'Low ') + fmtH(e.h - d * 24) + ' ' + (e.ft >= 0 ? '+' : '') + e.ft.toFixed(1) + '</text>'; });
    } else out += '<text class="evl" x="' + TLW / 2 + '" y="' + (top + 30) + '" text-anchor="middle">Tide not loaded for this zone</text>';
    if (rise != null) [[rise, 'Sunrise ' + clock(st.riseMs)], [set, 'Sunset ' + clock(st.setMs)]].forEach(function (q) { var x = tx(q[0]);
      if (q[0] <= X0 || q[0] >= X1) return;
      out += '<line class="sunl" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + (top - 14) + '" y2="' + bot + '"/><text class="sunt" x="' + (q[0] < 12 ? x + 3 : x - 3).toFixed(1) + '" y="' + (top - 17) + '" text-anchor="' + (q[0] < 12 ? 'start' : 'end') + '">' + q[1] + '</text>'; });
    if (state.win === 'night' && z) { var base = dayMs(d) - off * 3600000, prevA = null;
      for (var mt = X0; mt <= X1; mt += 1 / 12) { var al = P.moonAltitude(base + mt * 3600000, z.center[0], z.center[1]);
        if (prevA != null && (prevA > 0) !== (al > 0)) { var mx = tx(mt), up = al > 0, lab = (up ? 'Moonrise ' : 'Moonset ') + fmtH(mt), rgt = mx > TLW - 80;
          out += '<line class="moonl" x1="' + mx.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y1="' + (top - 14) + '" y2="' + bot + '"/><text class="moont" x="' + (rgt ? mx - 3 : mx + 3).toFixed(1) + '" y="' + (top - 17) + '" text-anchor="' + (rgt ? 'end' : 'start') + '">' + lab + '</text>'; }
        prevA = al; } }
    axisHours().forEach(function (h) { out += '<text class="ax" x="' + tx(h + 0.5).toFixed(1) + '" y="' + (H - 5) + '" text-anchor="middle">' + hhs(h) + '</text>'; });
    if (NOW != null && NOW > X0 && NOW < X1) { var nx = tx(NOW), nearSun = rise != null && [rise, set].some(function (v) { return Math.abs(tx(v) - nx) < 44; }), rt = nx > TLW - 60;
      out += '<line class="nowl" x1="' + nx.toFixed(1) + '" x2="' + nx.toFixed(1) + '" y1="' + (top - 14) + '" y2="' + bot + '"/><text class="nowt" x="' + (rt ? nx - 3 : nx + 3).toFixed(1) + '" y="' + (nearSun ? top - 4 : top - 17) + '" text-anchor="' + (rt ? 'end' : 'start') + '">Now ' + fmtH(NOW) + '</text>'; }
    return out + '<line class="base" x1="0" x2="' + TLW + '" y1="' + bot + '" y2="' + bot + '"/></svg>';
  }
  function stripSvg(a, d) {
    var hr = a && a.hourly; if (!hr || hr.length < d * 24 + X1) return '';
    var H = 104, row = function (h) { return hr[d * 24 + h] || {}; }, out = '<div class="tl-strip"><span class="tl-k">Wind, mph (arrow points where it blows; amber over 15; g = NWS gust forecast, shown only when NWS gives one)</span><svg viewBox="0 0 ' + TLW + ' ' + H + '" class="tl-svg" aria-label="Wind, pressure and air temperature by hour">';
    var ah = axisHours(), mid = ah[Math.floor(ah.length / 2)], h0 = ah[0], hz = ah[ah.length - 1];
    ah.forEach(function (h) { var w = row(h), x = tx(h + 0.5), hot = w.windMph > 15;
      out += '<g transform="translate(' + x.toFixed(1) + ',10) rotate(' + ((w.windFrom + 180) % 360) + ')"><path class="warr' + (hot ? ' hot' : '') + '" d="M0,-7 L4,3 L0,0.5 L-4,3Z"/></g><text class="wn' + (hot ? ' hot' : '') + '" x="' + x.toFixed(1) + '" y="30" text-anchor="middle">' + Math.round(w.windMph) + '</text>' +
      (w.gustMph != null && w.gustMph > w.windMph ? '<text class="wg" x="' + x.toFixed(1) + '" y="40" text-anchor="middle">g' + Math.round(w.gustMph) + '</text>' : ''); });
    var line = function (key, y0, span, cls) {
      var v = []; for (var h = Math.ceil(X0); h <= X1; h++) v.push(row(h)[key]); if (v.some(function (q) { return q == null; })) return '';
      var mn = Math.min.apply(null, v), mx = Math.max.apply(null, v), rg = Math.max(mx - mn, key === 'pressure' ? 3 : 6);
      return '<path class="' + cls + '" d="' + v.map(function (q, i) { return (i ? 'L' : 'M') + tx(Math.ceil(X0) + i).toFixed(1) + ',' + (y0 - (q - mn) / rg * span).toFixed(1); }).join('') + '"/>';
    };
    var pr = function (h) { var q = row(h).pressure; return q == null ? '?' : inHg(q); };
    if (h0 === 6) mid = 13;
    out += '<text class="pl" x="0" y="56">Pressure ' + pr(h0) + ' / ' + pr(mid) + ' / ' + pr(hz) + ' inHg</text>' + line('pressure', 72, 10, 'pline');
    out += '<text class="tl2" x="0" y="88">Air ' + Math.round(row(h0).airF) + ' / ' + Math.round(row(mid).airF) + ' / ' + Math.round(row(hz).airF) + ' F (' + hhs(h0) + ' / ' + hhs(mid) + ' / ' + hhs(hz) + ')</text>' + line('airF', 103, 10, 'aline');
    return out + '</svg></div>';
  }
  // Which NOAA gauge the tide times come from (DJ, Dec 8), and a caution where the spot's water has no gauge of its own.
  function tideSourceLine(s, a) {
    var t = a && a.sources && a.sources.tides; if (!t || !(a.tides || []).length) return '';
    var own = DATA.spotTide && DATA.spotTide[s.id], mi = own ? own.miles : null;
    var txt = 'Tide times: NOAA ' + esc(t.stationName || t.station) + ' (' + esc(String(t.station)) + (mi != null ? ', ' + mi + ' mi' : '') + ')' + (t.subordinate ? ', predicted from a reference gauge' : '') + '.';
    if (own && own.backWater) txt += ' This water has no gauge of its own; times are from the nearest gauge. Inside a back lake or bayou, highs and lows usually come later, with a smaller swing.';
    return '<p class="meta tl-tide">' + txt + '</p>';
  }
  // Live salinity (DJ, Dec 8): only the zones with their own NOAA gauge; the reading, and today's blend toward the normal.
  function salinityLine(s, a, day) {
    var sl = a && a.salinity; if (!sl || sl.ppt == null) return '';
    var c = day && day.windows && (day.windows.midday || day.windows.dawn), today = c && c.salinityLiveWeight != null && c.salinityLiveWeight >= 1;
    var txt = 'Salinity: ' + sl.ppt + ' ppt, 24 h mean at NOAA ' + esc(sl.stationName || sl.station) + ' (' + esc(String(sl.station)) + '), latest ' + esc(hhmm(String(sl.latestT).replace(' ', 'T') + ':00Z')) + '.';
    if (c && c.salinityPpt != null && !today) txt += ' This day uses about ' + Math.round(c.salinityPpt) + ' ppt, blending back to the ' + (c.salinityNormal != null ? Math.round(c.salinityNormal) + ' ppt ' : '') + 'monthly normal.';
    else if (c && c.salinityPpt == null) txt += ' This day uses the monthly normal.';
    return '<p class="meta tl-tide">' + txt + '</p>';
  }
  function footLine(s, d, a) {
    var z = zoneById[s.area]; if (!z) return '';
    var st = P.sunTimes(dayMs(d), z.center[0], z.center[1]), m = P.moonPhase(dayMs(d) + 18 * 3600000), w = (a && a.waterF) ? a.waterF[Math.min(d, a.waterF.length - 1)] : null;
    return '<div class="tl-foot"><span>Sun ' + clock(st.riseMs) + '-' + clock(st.setMs) + '</span><span>' + esc(m.name) + '</span>' + (w != null ? '<span>Water ' + Math.round(w) + ' F</span>' : '') + '</div>';
  }

  function curvePoints(r, day, d) {
    var sp = r.species || cfg.species, conf = Object.assign({}, cfg, { species: sp }), bias = P.typeBias(learnLog(), sp);
    var base = SPOTS.filter(function (x) { return x.id === r.spot.id; })[0] || r.spot;
    var now = liveH(d), from = firstHour(d);
    var hs = hoursOf(day);
    var pts = Object.keys(hs).map(Number).filter(function (h) { return h >= from; }).sort(function (a, b) { return a - b; }).map(function (h) {
      var c = hs[h]; if (!c || c.waterF == null) return { h: h, s: null };
      return { h: h, s: Math.round(scoreBest(base, c, conf, bias).score) };
    });
    var ok = pts.filter(function (p) { return p.s != null; }); if (!ok.length) return null;
    return { pts: pts, sp: sp, now: now, from: from, best: ok.reduce(function (a, p) { return p.s > a.s ? p : a; }, ok[0]) };
  }
  // Header headline (DJ, Dec 7): best hour of the picked day at the top-ranked spot in view (same math as the bite curve).
  function renderBest(list) {
    var el = $('best'); if (!el) return;
    var r = list[0], b = r && bfor(r.spot), day = b && b.days[state.day];
    var cv = r && day && day.hours && curvePoints(r, day, state.day);
    if (!cv) { el.hidden = true; return; }
    // Same rule as the spot card (DJ, Dec 7): a time is named only when 2 hours beat the rest of the day by BEST_DELTA+.
    var bw = bestWindow(cv.pts, cv.now);
    var hh = bw && bw.clear ? hhs(bw.h0) + ':00-' + hhs(bw.h1) + ':00' : 'Steady';
    el.hidden = false;
    el.innerHTML = '<span class="best-k">Best bite ' + esc(dayDate(state.day).label) + (state.win === 'night' ? ' night' : '') + '</span><b class="num">' + hh + '</b><span class="best-at">' + esc(r.spot.name.split(',')[0]) + ' &middot; ' + esc(P.SPECIES[cv.sp].label.toLowerCase()) + ' &middot; ' + (bw && bw.clear ? Math.round(bw.s) : bw ? Math.round(bw.lo) + '-' + Math.round(bw.hi) : cv.best.s) + '</span>';
    el.onclick = function () { state.spot = r.spot.id; render(); showCard(); var c = $('curve'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  }

  function renderSpots(list) {
    if (!SPOTS.length) {
      $('spots').innerHTML = '';
      return;
    }
    if (!list.length) {
      var sp = cfg.species === 'both' ? null : P.SPECIES[cfg.species];
      $('spots').innerHTML = '<p class="empty">0 ' + (sp ? esc(sp.label.toLowerCase()) + ' ' : '') + 'spots in this map view.</p>';
      return;
    }
    $('spots').innerHTML = list.slice(0, TOP_N).map(function (r, i) {
      var s = r.spot, open = s.id === state.spot;
      var why = (open ? r.why : r.why.slice(0, 1)).map(function (w) { return '<li class="' + (w.neg ? 'neg' : '') + '">' + esc(w.t) + '</li>'; }).join('') +
        r.warn.map(function (w) { return '<li class="warn">' + esc(w) + '</li>'; }).join('');
      var bars = Object.keys(r.parts).map(function (k) {
        var p = r.parts[k];
        return '<div class="bar' + (p.missing ? ' miss' : '') + '">' + P.FACTOR_LABELS[k] + (p.missing ? (p.off ? ' (left out: wind over tide)' : ' (no data)') : '') + '<div><b style="width:' + Math.round((p.value || 0) * 100) + '%"></b></div></div>';
      }).join('');
      var nr = nearestRamp(s);
      return '<button class="spot" data-s="' + esc(s.id) + '" aria-pressed="' + open + '">' +
        '<span class="rank ' + r.species + '">' + (i + 1) + '</span>' +
        '<span><h3>' + esc(s.name) + '</h3><span class="meta">' + (cfg.species === 'both' ? '<b>' + P.SPECIES[r.species].label + '</b> &middot; ' : '') + esc(zoneById[s.area].name) + ' &middot; ' + P.TYPE_LABEL[s.type] + ' &middot; ' + s.depthShallowFt + '-' + s.depthDeepFt + ' ft</span>' +
        (function () { var dt = new Date(dayMs(state.day)), sn = P.seasonNote(r.species, dt.getUTCMonth() + 1, dt.getUTCDate(), r.spot.area); return sn ? '<br><span class="meta season-tag">' + esc(sn) + '</span>' : ''; })() +
        (s.source === 'candidate' && s.depthNote ? (function () { var low = depthLowNote(s.area); return '<br><span class="meta depth-tag' + (s.depthMeasured && !low ? ' measured' : '') + '">Depth ' + esc(s.depthNote) + (s.depthSurvey && s.depthSurvey.uncM != null ? ' (&plusmn;' + (s.depthSurvey.uncM * 3.28084).toFixed(1) + ' ft)' : '') + (low ? '. Low confidence: ' + esc(low) : '') + '</span>'; })() : '') +
        (s.source === 'candidate' ? (open && s.basis ? '<br><span class="meta">Why here: ' + esc(s.basis) + '</span>' : '') +
          (open && s.sources ? '<br><span class="meta">Sources: ' + s.sources.map(function (x) { return esc(x.layer) + (x.date ? ' (' + esc(x.date) + ')' : ''); }).join('; ') + '</span>' : '') : '') +
        (s.stations && s.stations.length > 1 ? '<br><span class="meta">Best side for this window: <b>' + esc(s.side || '') + ' edge</b></span>' : '') +
        (nr ? '<br><span class="meta">Nearest public ramp: ' + esc(nr.ramp.name) + ' (' + nr.miles.toFixed(1) + ' mi straight line)</span>' : '') +
        (s.source === 'mine' && !(s.species && s.species.length) ? '<br><span class="alt">Species not set. Open this spot and tap Edit spot and species.</span>' : '') +
        (r.fits && r.fits.length > 1 && !(s.source === 'mine' && !(s.species && s.species.length)) ? '<br><span class="alt">' + (s.species && s.species.length ? 'Also holds ' : 'Also fits ') + r.fits.filter(function (k) { return k !== r.species; }).map(function (k) { return P.SPECIES[k].label.toLowerCase(); }).join(', ') + '.</span>' : '') + '</span>' +
        '<span><div class="score">' + Math.round(r.score) + '</div><div class="conf">' + r.confidence + '</div></span>' +
        '<ul class="why">' + why + '</ul>' + (open ? '<div class="bars">' + bars + '</div>' + fbControls(s) : '') + '</button>';
    }).join('');
  }

  // Feedback on any suggestion: a thumbs verdict (hides or keeps the pin only), or a result after fishing it (teaches the score).
  function fbControls(s) {
    var v = verdictOf(s.id), n = (feedback[s.id] || []).filter(function (e) { return e.result != null; }).length;
    var b = function (attr, label, on) { return '<span role="button" tabindex="0" class="fb' + (on ? ' on' : '') + '" ' + attr + '>' + label + '</span>'; };
    return '<div class="fbrow" data-fbfor="' + esc(s.id) + '"><span class="label">Your call</span>' +
      b('data-fb="up"', '&#128077; Looks fishy', v === 'up') + b('data-fb="down"', '&#128078; Skip it', v === 'down') +
      '<span class="label">Fished it</span>' + b('data-fbr="0"', 'Nothing') + b('data-fbr="1"', 'Fish') + b('data-fbr="2"', 'Good day') +
      (n ? '<span class="notice">' + n + ' result' + (n === 1 ? '' : 's') + ' logged</span>' : '') +
      (s.source === 'mine' ? b('data-edit="' + esc(s.id) + '"', '&#9998; Edit spot and species') : '') +
      '<button class="act logbtn" type="button" data-logcatch="' + esc(s.id) + '">+ Log a catch here</button></div>';
  }

  function renderPills() {
    var a = areaData(state.zone) || { sources: {}, problems: [] }, s = a.sources || {};
    var pills = [
      s.forecast ? ['ok', 'Wind, temp, sky, rain', 'NWS gridded forecast (' + s.forecast.office + '), issued ' + hhmm(s.forecast.issued) + '.'] : ['miss', 'Forecast', 'NWS forecast missing for this zone this run.'],
      s.tides ? ['ok', 'Tide predictions', 'NOAA CO-OPS high/low predictions (not measured water level), ' + (s.tides.stationName || s.tides.station) + (s.tides.miles != null ? ', ' + s.tides.miles + ' mi' : '') + (s.tides.pinned ? ', pinned' : ', nearest') + '.'] : ['miss', 'Tides', 'Not loaded. Tide is left out of the score.'],
      s.waterTemp ? ['ok', 'Water temp today', 'Live gauge ' + (s.waterTemp.stationName || s.waterTemp.station) + (s.waterTemp.miles != null ? ' (' + s.waterTemp.miles + ' mi)' : '') + ' read ' + s.waterTemp.f + ' F at ' + s.waterTemp.t + '.'] : ['miss', 'Water temp', 'No gauge within ' + (CONFIG.stationSearchMiles || 30) + ' mi answered this run, so spots here are not scored until one does.'],
      s.waterTemp ? ['est', 'Water temp, later days', 'Estimate: today\'s gauge reading moved with the forecast air temperature.'] : null,
      a.waterLevel ? ['ok', 'Water level', 'Measured at ' + (a.waterLevel.stationName || a.waterLevel.station) + (a.waterLevel.miles != null ? ' (' + a.waterLevel.miles + ' mi)' : '') + ' vs the same gauge\'s prediction, average of the last ' + a.waterLevel.points + ' six-minute readings.'] : ['miss', 'Water level', 'No live gauge answered this run.'],
      s.pressure ? ['ok', 'Pressure', 'Open-Meteo hourly forecast (sea-level pressure). Weather data by Open-Meteo.com, CC BY 4.0.' + (a.barometer ? ' Barometer now ' + inHg(a.barometer.hPa) + ' inHg at ' + (a.barometer.stationName || a.barometer.station) + ', ' + a.barometer.t + '.' : '')] : ['miss', 'Pressure', 'Open-Meteo did not answer this run; pressure trend reads steady.'],
      ['est', 'Front timing', 'Computed from the forecast wind shift and temperature drop, checked against the pressure jump and the NWS forecast discussion.'],
      SHORE ? ['ok', 'Shoreline (wind fetch)', 'OpenStreetMap coastline (ODbL, (c) OpenStreetMap contributors), fetched ' + hhmm(SHORE.fetched) + '. Open water upwind is measured from each spot.'] : ['miss', 'Shoreline', 'Not loaded; shelter uses the facing and fetch entered with each spot.'],
      (function () { var rs = (DATA.rivers || []).filter(function (r) { return (r.zones || []).indexOf(state.zone) >= 0; }); return rs.length ? ['ok', 'River flow', 'USGS stream gauges: ' + rs.map(function (r) { return r.name + ' (' + r.id + ') at ' + hhmm(r.at); }).join('; ') + '. Provisional data. Percentile is against the past year of daily means. Shown only; not in the score.'] : null; })(),
      (function () { var cs = (DATA.currents || []).filter(function (c) { return (c.zones || []).indexOf(state.zone) >= 0; }); return cs.length ? ['ok', 'Pass currents', 'NOAA CO-OPS tidal current predictions (not measured): ' + cs.map(function (c) { return c.name + ' (' + c.id + ')'; }).join('; ') + '. Max flood, max ebb and slack times. Shown only; not in the score.'] : null; })(),
      RAMPS.length ? ['ok', 'Ramps', RAMPS.length + ' public ramps from ' + (DATA.rampsSource || 'TPWD') + '. Straight-line distance; confirm the ramp is open.'] : ['miss', 'Ramps', 'Ramp list did not load this run.']
    ];
    pills = pills.filter(Boolean);
    var label = { ok: 'Real', est: 'Estimate', miss: 'Missing' };
    $('pills').innerHTML = pills.map(function (p) { return '<span class="pill ' + p[0] + '" title="' + esc(p[2]) + '"><i></i>' + p[1] + ': ' + label[p[0]] + '</span>'; }).join('') +
      '<ul class="srcs">' + pills.map(function (p) { return '<li><b>' + p[1] + '.</b> ' + esc(p[2]) + '</li>'; }).join('') +
      (a.problems && a.problems.length ? '<li class="warnline"><b>Problems this run:</b> ' + esc(a.problems.join(' | ')) + '</li>' : '') + '</ul>';
  }

  function renderStations() {
    var a = areaData(state.zone);
    if (!a) { $('stations').innerHTML = ''; return; }
    var rows = (a.nearbyStations || []).slice(0, 10).map(function (s) {
      var used = [];
      if (a.sources.tides && a.sources.tides.station === s.id) used.push('tides');
      if (a.sources.waterTemp && a.sources.waterTemp.station === s.id) used.push('water temp');
      return '<tr><td class="mono">' + esc(s.id) + '</td><td>' + esc(s.name) + '</td><td class="num">' + s.miles + '</td><td>' + (s.tidePredictions ? (s.subordinate ? 'sub' : 'yes') : '') + '</td><td>' + (s.waterLevel ? 'yes' : '') + '</td><td>' + used.join(', ') + '</td></tr>';
    }).join('');
    $('stations').innerHTML = rows ? '<div class="tbl"><table><thead><tr><th>ID</th><th>Station</th><th>mi</th><th>Tides</th><th>Gauge</th><th>Used</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '';
  }

  function catchId(e) { return e.id || ((e.at || '') + '|' + (e.spotId || '')); }
  // A catch log entry, with the conditions at the spot saved alongside when the forecast covers that day and window.
  function catchEntry(s, f) {
    var when = f.when ? new Date(f.when) : new Date();
    var count = Math.max(0, Math.round(+f.count || 0)), kept = Math.min(count, Math.max(0, Math.round(+f.kept || 0)));
    var e = {
      id: 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      spotId: s.id, spotName: s.name, spotType: s.type, zone: s.area, lat: s.lat, lng: s.lng,
      species: f.species, count: count, kept: kept, biggestIn: f.biggestIn !== '' && f.biggestIn != null && +f.biggestIn > 0 ? +f.biggestIn : null,
      lure: String(f.lure || '').trim(), notes: String(f.notes || '').trim(),
      // Reefs only (DJ, Dec 8): which face you fished, stored so results can later shift the bright/dim glow.
      fishedAt: when.toISOString(), at: new Date().toISOString(),
      hoursFished: +f.hoursFished > 0 ? Math.min(12, +f.hoursFished) : 1,
      sideFished: f.sideFished || null,
      result: P.catchResult(count)
    };
    if (f.stopped) { e.stoppedNoFish = true; e.count = 0; e.kept = 0; e.biggestIn = null; e.result = 0; }
    var mo = catchMoment(s, when, f.species), snap = mo ? snapOf(mo) : null; if (snap) e.conditions = snap;
    // The side the map glow showed for this spot at this time (DJ, Dec 8 "Match the map"): the same fishSide() the glow
    // uses, fed the forecast window and the station the score picked for that time. sideRule says which rule chose it.
    var sd = mo && mo.r ? fishSide(mo.r, mo.c) : null;
    if (sd) Object.assign(e, sideRecord(sd, e.sideFished));
    if (snap && e.sideFished) e.sideVsWind = P.sideVsWind(e.sideFished, snap.windFromDeg, snap.windMph); // forecast wind; measured.mjs adds the gauge one
    return e;
  }
  // Rule names saved on catches: sheltered (above 15 mph), tide (drain mouths, and passes/narrows with a saved flow
  // direction), patch-side (the reef/grass side the score picked). Older catches may carry the retired wind-blown or
  // windward-reef names.
  function sideRule(sd) { return sd.tide ? 'tide' : sd.sheltered ? 'sheltered' : 'patch-side'; }
  function sideRecord(sd, fished) {
    var o = { sideRule: sideRule(sd), sideSuggested: sd.deg != null ? P.dirName(sd.deg) : null, sideSuggestedDeg: sd.deg != null ? Math.round(sd.deg) : null,
      sideBackup: sd.dimDeg != null ? P.dirName(sd.dimDeg) : null };
    if (fished && DIRS[fished] != null && sd.deg != null) {
      var d = P.angDiff(DIRS[fished], sd.deg), db = sd.dimDeg != null ? P.angDiff(DIRS[fished], sd.dimDeg) : 999;
      o.sideMatch = d <= 45 ? 'suggested' : db <= 45 ? 'backup' : 'other';
    }
    return o;
  }
  // The forecast window covering a time, and the spot scored the way the map scores it (best station, learned bias).
  function catchMoment(s, when, species) {
    if (!DATA.startDate || !bfor(s)) return null;
    var h = (when.getTime() - dayMs(0)) / 3600000 + utcOffsetH();
    if (!(h >= 0) || h >= bfor(s).days.length * 24) return null;
    var day = Math.floor(h / 24), hr = h - day * 24, win = null;
    Object.keys(P.WINDOWS).forEach(function (k) { var w = P.WINDOWS[k]; if (!win && hr >= w[0] && hr < w[1] + 1) win = k; });
    if (!win) return null;
    var c = bfor(s).days[day].windows[win];
    var r = s.bare ? null : scoreBest(s, c, Object.assign({}, cfg, { species: species }), P.typeBias(learnLog(), species));
    return { s: s, day: day, win: win, c: c, r: r };
  }
  function snapOf(mo) {
    var c = mo.c, a = areaFor(mo.s) || {}, r = mo.r, day = mo.day, win = mo.win;
    return {
      window: win, windMph: Math.round(c.windMph), windFromDeg: Math.round(c.windFromDeg), waterF: c.waterF != null ? Math.round(c.waterF * 10) / 10 : null,
      airF: Math.round(c.airF), cloudPct: Math.round(c.cloud * 100), tideStage: c.tideStage, tideRangeFt: c.tideRangeFt != null ? Math.round(c.tideRangeFt * 10) / 10 : null, pressureTrend: c.pressureTrend, frontPhase: c.phase,
      waterLevelOffsetFt: day === 0 && a.waterLevel ? a.waterLevel.offsetFt : null, score: r ? Math.round(r.score) : null, source: 'forecast run ' + (DATA.generatedAt || '')
    };
  }
  function conditionsAt(s, when, species) { var mo = catchMoment(s, when, species); return mo ? snapOf(mo) : null; }
  // Measured conditions (collector/measured.mjs fills them in from NOAA gauges on the hourly run).
  function measuredText(m) {
    if (!m) return '';
    var p = [];
    if (m.wind) p.push(Math.round(m.wind.mph) + ' mph ' + P.dirName(m.wind.fromDeg) + (m.wind.gustMph ? ' g' + Math.round(m.wind.gustMph) : ''));
    if (m.tide) p.push(m.tide.stage + ' tide ' + (m.tide.changeFt > 0 ? '+' : '') + m.tide.changeFt + ' ft');
    if (m.water) p.push(m.water.f + ' F');
    return p.join(', ');
  }
  function renderLog() {
    var m = log.filter(function (e) { return cfg.species === 'both' || !e.species || e.species === cfg.species; });
    var hits = m.filter(function (e) { return e.result >= 1; }).length, fish = m.reduce(function (n, e) { return n + (e.count || 0); }, 0);
    $('lsum').textContent = m.length ? m.length + ' trips logged, ' + hits + ' with fish' + (fish ? ', ' + fish + ' fish' : '') + '.' : '';
    var rows = log.slice().sort(function (a, b) { return String(b.fishedAt || b.at).localeCompare(String(a.fishedAt || a.at)); }).slice(0, 15);
    $('lcatches').innerHTML = rows.map(function (e) {
      var c = e.conditions, mc = e.measured, sp = P.SPECIES[e.species] ? P.SPECIES[e.species].label : (e.species || 'Any');
      var what = e.stoppedNoFish ? 'Stopped, no fish (' + sp.toLowerCase() + ')' : e.count != null ? (e.count ? e.count + ' ' + sp.toLowerCase() + (e.kept ? ' (' + e.kept + ' kept)' : '') + (e.biggestIn ? ', biggest ' + e.biggestIn + ' in' : '') : 'Skunked, ' + sp.toLowerCase())
        : sp + ', ' + ['nothing', 'fish', 'good day'][e.result || 0];
      return '<li><span class="num">' + esc(hhmm(e.fishedAt || e.at)) + '</span> ' + esc(e.spotName || e.spotId || '') + ': ' + esc(what) + (e.lure ? ' on ' + esc(e.lure) : '') +
        (e.hoursFished ? ' <span class="muted">' + e.hoursFished + ' h' + (e.sideFished ? ', ' + esc(e.sideFished) + ' side' + ((mc && mc.sideVsWind) || e.sideVsWind ? ' (' + esc((mc && mc.sideVsWind) || e.sideVsWind) + ')' : '') : '') + '</span>' : '') +
        (measuredText(mc) ? ' <span class="muted meas">(measured: ' + esc(measuredText(mc)) + (c && c.score != null ? '; score ' + c.score : '') + ')</span>'
          : c ? ' <span class="muted">(forecast: ' + c.windMph + ' mph, ' + esc(c.tideStage || '') + ' tide' + (c.waterF != null ? ', ' + c.waterF + ' F' : '') + (c.score != null ? ', score ' + c.score : '') + (Date.parse(e.fishedAt || e.at) < Date.now() - 3600000 ? '; gauge readings pending' : '') + ')</span>' : '') +
        (e.notes ? ' <span class="muted">' + esc(e.notes) + '</span>' : '') +
        ' <button class="linkbtn" type="button" data-del="' + esc(catchId(e)) + '" aria-label="Delete this entry">×</button></li>';
    }).join('');
  }

  /* ---------- Bottom depth (NOAA BlueTopo via nowCOAST WMS), DISPLAY ONLY (DJ, Dec 6) ----------
   * Shaded depth: bathymetry colors under a light hillshade, so holes, ledges and channel edges show. Whether a
   * spot's depth was measured or interpolated is on its card (nowCOAST's coverage layer answers GetMap with an
   * error, so it is not offered as an overlay). The finder reads the same
   * BlueTopo data itself (collector/bluetopo.py). Cross-origin tiles, so the service worker never caches them. */
  var NOWCOAST_WMS = 'https://nowcoast.noaa.gov/geoserver/ows';
  function addBottom(ctrl) {
    var bnd = CONFIG.region && CONFIG.region.bounds;
    var att = 'Depth: <a href="https://nauticalcharts.noaa.gov/data/bluetopo.html" target="_blank" rel="noopener">NOAA BlueTopo</a> via nowCOAST. Display only, not for navigation.';
    var wms = function (layers, opacity, z) { return L.tileLayer.wms(NOWCOAST_WMS, { layers: layers, format: 'image/png', transparent: true, version: '1.3.0', opacity: opacity, zIndex: z, minZoom: 8, maxZoom: 19, bounds: bnd ? L.latLngBounds(bnd) : undefined, attribution: att }); };
    var shaded = L.layerGroup([wms('bluetopo:bathymetry', 0.75, 6), wms('bluetopo:hillshade', 0.35, 7)]);
    ctrl.addOverlay(shaded, 'Bottom depth, shaded (NOAA BlueTopo)');
    window.__bpBottom = { shaded: shaded }; // for the CI smoke check
    // One-tap button for the same layer (DJ, Dec 9: "super handy but shouldn't have to dig for it"), stacked above the
    // location button. Off on every load; it and the menu tick always agree.
    var c = L.control({ position: 'bottomleft' });
    c.onAdd = function () {
      var d = L.DomUtil.create('div', 'leaflet-bar locate depthbtn'), b = L.DomUtil.create('button', '', d);
      b.type = 'button'; b.id = 'depthbtn'; b.setAttribute('aria-label', 'Bottom depth shading'); b.dataset.state = 'off'; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 6c3-2.5 5 2.5 8 0s5 2.500 8 0 3-1 4-1"/><path d="M4 12c2.500-2 4 2 6.500 0s4 2 6.500 0 2-.7 3-.7"/><path d="M7 18c1.700-1.500 3 1.500 5 0s3 1.500 5 0"/></svg>';
      L.DomEvent.disableClickPropagation(d);
      b.addEventListener('click', function () { if (MAP.hasLayer(shaded)) MAP.removeLayer(shaded); else MAP.addLayer(shaded); });
      var sync = function () { var on = MAP.hasLayer(shaded); b.dataset.state = on ? 'on' : 'off'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); };
      MAP.on('layeradd layerremove', function (ev) { if (ev.layer === shaded) sync(); });
      return d;
    };
    c.addTo(MAP);
  }

  /* ---------- Latest satellite (Sentinel-2), DISPLAY ONLY (DJ, Dec 5) ----------
   * data/satellite.json (collector/satellite.mjs) names the newest mostly-clear pass over the bays. The layer is locked
   * to that pass's scenes so everything shown is from the one labeled date; areas that pass missed stay see-through.
   * Nothing here feeds the spot finder or the score. Tiles are cross-origin, so the service worker never caches them. */
  function satDateLabel(d) { var p = d.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); }
  /* Habitat layers (DJ, Dec 9): full oyster reef and seagrass outlines from the TPWD surveys, DISPLAY ONLY. Off by
   * default; the outlines load the first time a layer is ticked and draw from zoom HAB_ZOOM in. Two muted colors kept
   * off the score scale and thinner than the scored glow, each over a dark casing so it shows on imagery. The survey
   * years are in the layer name; the outlines take no taps. A bay with no survey shows nothing: unmapped, not empty. The old "Reefs" layer
   * (restoration sites only) is folded into the oyster layer. The spot finder reads the same surveys itself. */
  /* On by default (DJ, Dec 9): every overlay is ticked at load and can be ticked off. Seagrass shows at every zoom;
   * the others appear at their own zoom (reef and channel edges 11, hazards and spoil 13) and are fetched only then. */
  var HAB_ZOOM = 11, HAB = { reef: { name: 'Oyster reef', color: '#f1e3c4', dash: null, zoom: 11 }, grass: { name: 'Seagrass', color: '#b9e6a0', dash: '4 3', zoom: 0 } };
  // One canvas for all overlay outlines. They take no taps (interactive false), so a tap inside a big reef or grass
  // area still reaches the map, the pins and Log a catch.
  var HAB_REND = null;
  // Overlay files never compete with the spots: anything fetched at load waits until the pins have drawn once.
  var AFTER_PINS = [], PINS_DRAWN = false; window.__bpT = {};
  function afterPins(fn) { if (PINS_DRAWN) fn(); else AFTER_PINS.push(fn); }
  function habRenderer() { if (!MAP.getPane('habPane')) { MAP.createPane('habPane'); MAP.getPane('habPane').style.zIndex = 380; MAP.getPane('habPane').style.pointerEvents = 'none'; } return HAB_REND || (HAB_REND = L.canvas({ pane: 'habPane', padding: 0.3 })); }
  function addHabitat(ctrl) {
    getJSON('data/habitat.json').then(function (idx) {
      window.__bpHabitat = {};
      Object.keys(HAB).forEach(function (kind) {
        var e = idx && idx[kind]; if (!e || !e.polygons) return;
        var h = HAB[kind], group = L.layerGroup(), inner = null, loading = false;
        var yrs = e.years[0] === e.years[1] ? String(e.years[0]) : e.years[0] + '-' + e.years[1];
        var st = window.__bpHabitat[kind] = { group: group, loaded: false, drawn: 0, polygons: e.polygons, kb: e.kb };
        Array.prototype.forEach.call(document.querySelectorAll('[data-habyr="' + kind + '"]'), function (el) { el.textContent = ' (' + yrs + ')'; }); // survey years in the map key
        function want() { return MAP.hasLayer(group) && MAP.getZoom() >= h.zoom; }
        function show() { var on = !!inner && want(); if (inner) { if (on && !group.hasLayer(inner)) group.addLayer(inner); if (!on && group.hasLayer(inner)) group.removeLayer(inner); } st.drawn = on ? e.polygons : 0; }
        function load() {
          if (inner || loading) return show(); loading = true; var t0 = Date.now();
          getJSON(e.file).then(function (j) {
            var rend = habRenderer(), fg = L.layerGroup();
            j.polys.forEach(function (p) {
              var rings = p[1].map(function (r) { var o = []; for (var i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; });
              L.polygon(rings, { renderer: rend, pane: 'habPane', color: '#0b171c', weight: 3, opacity: 0.45, fill: false, interactive: false }).addTo(fg);
              L.polygon(rings, { renderer: rend, pane: 'habPane', color: h.color, weight: 1.2, opacity: 0.95, dashArray: h.dash, fillColor: h.color, fillOpacity: 0.1, interactive: false }).addTo(fg);
            });
            inner = fg; st.loaded = true; loading = false; show();
            requestAnimationFrame(function () { requestAnimationFrame(function () { st.ms = Date.now() - t0; window.__bpT[kind] = Math.round(performance.now()); }); }); // tick to drawn, for the phone gate
          }).catch(function () { loading = false; });
        }
        var sync = function () { if (want() && !inner) afterPins(load); else show(); };
        MAP.on('overlayadd overlayremove', function (ev) { if (ev.layer === group) sync(); });
        MAP.on('zoomend', sync);
        ctrl.addOverlay(group, h.name + ' (TPWD ' + yrs + ')');
        overlayOn(group, kind); sync();
      });
      addStructures(ctrl);
    }).catch(function () { addStructures(ctrl); /* no habitat index this run: those two layers are simply not offered */ });
  }
  /* Structure layer (DJ, Dec 9): the dredged channel edges, jetties and piers the spots were found on, DISPLAY ONLY,
   * on by default, from zoom HAB_ZOOM in. Drawn from the outlines already saved on the spots (within 0.6 mi of a
   * pin), so it is not a full chart of every channel or pier. Neutral color, off the score scale. */
  function addStructures(ctrl) {
    var group = L.layerGroup(), inner = null, st = window.__bpStruct = { group: group, drawn: 0, shapes: 0 };
    function build() {
      var rend = habRenderer(), fg = L.layerGroup(), n = 0;
      SPOTS.forEach(function (s) {
        var m = /^cand-(channel|structure)/.exec(s.id || ''), sh = s.shape; if (!m || !sh) return;
        (sh.lines || (sh.pts && sh.pts.length > 1 ? [sh.pts] : [])).forEach(function (pts) {
          var mk = function (o) { return sh.closed ? L.polygon(pts, o) : L.polyline(pts, o); };
          mk({ renderer: rend, pane: 'habPane', color: '#0b171c', weight: 3.5, opacity: 0.45, fill: false, interactive: false }).addTo(fg);
          mk({ renderer: rend, pane: 'habPane', color: '#c9d6ea', weight: 2, opacity: 0.95, fill: false, interactive: false }).addTo(fg);
          n++;
        });
      });
      st.shapes = n; return fg;
    }
    function show() { var want = MAP.hasLayer(group) && MAP.getZoom() >= HAB_ZOOM; if (want && !inner) inner = build(); if (inner) { if (want && !group.hasLayer(inner)) group.addLayer(inner); if (!want && group.hasLayer(inner)) group.removeLayer(inner); } st.drawn = want ? st.shapes : 0; }
    MAP.on('overlayadd overlayremove', function (ev) { if (ev.layer === group) show(); });
    MAP.on('zoomend', show);
    ctrl.addOverlay(group, 'Channel edges, jetties, piers (at spots)');
    overlayOn(group, 'struct'); show();
    addHazards(ctrl);
  }
  /* Charted hazards and spoil areas (DJ, Dec 9): wrecks, obstructions and piles, and the spoil /
   * dumping grounds, as drawn on the current NOAA charts (collector/hazards.mjs). DISPLAY ONLY, on by default, from
   * zoom HAZ_ZOOM in, one neutral color off the score scale, no taps. Loaded only when a layer is first ticked. */
  var HAZ_ZOOM = 13, HAZ_COLOR = '#dcbcff';
  function addHazards(ctrl) {
    getJSON('data/hazards-index.json').then(function (idx) {
      if (!idx || !idx.counts) return;
      var c = idx.counts, data = null, loading = false, t0 = 0;
      var when = new Date(idx.generated).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
      Array.prototype.forEach.call(document.querySelectorAll('[data-hazwhen]'), function (el) { el.textContent = ' (read ' + when + ')'; });
      var defs = { haz: { name: 'Charted hazards', n: (c.wreck || 0) + (c.obstruction || 0) + (c.pile || 0) }, spoil: { name: 'Spoil areas', n: c.spoil || 0 } };
      window.__bpHaz = {};
      Object.keys(defs).forEach(function (which) {
        var d = defs[which]; if (!d.n) return;
        var group = L.layerGroup(), inner = null, st = window.__bpHaz[which] = { group: group, loaded: false, drawn: 0, n: d.n, kb: idx.kb };
        function build() {
          var rend = habRenderer(), fg = L.layerGroup(), K = data.kinds, n = 0;
          var line = function (pts, o) { L.polyline(pts, { renderer: rend, pane: 'habPane', color: '#0b171c', weight: (o.weight || 1) + 2, opacity: 0.45, fill: false, interactive: false }).addTo(fg); L.polyline(pts, Object.assign({ renderer: rend, pane: 'habPane', color: HAZ_COLOR, opacity: 0.95, fill: false, interactive: false }, o)).addTo(fg); };
          var unflat = function (r) { var o = []; for (var i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); return o; };
          if (which === 'haz') data.points.forEach(function (p) {
            var k = K[p[0]], o = { renderer: rend, pane: 'habPane', interactive: false, color: '#0b171c', weight: 1.5, opacity: 0.8, fillColor: HAZ_COLOR, fillOpacity: 0.95, radius: 4.5 };
            if (k === 'pile') { o.radius = 2.4; o.weight = 1; }
            if (k === 'obstruction') { o.color = HAZ_COLOR; o.weight = 2; o.opacity = 0.95; o.fillColor = '#0b171c'; o.fillOpacity = 0.55; o.radius = 4; }
            L.circleMarker([p[1], p[2]], o).addTo(fg); n++;
          });
          data.paths.forEach(function (p) {
            var k = K[p[0]]; if ((k === 'spoil') !== (which === 'spoil')) return;
            p[1].forEach(function (r) { var pts = unflat(r); pts.push(pts[0]); line(pts, { weight: 1.3, dashArray: '2 5' }); }); n++;
          });
          st.n = n; return fg;
        }
        function show() { var on = !!data && MAP.hasLayer(group) && MAP.getZoom() >= HAZ_ZOOM; if (on && !inner) inner = build(); if (inner) { if (on && !group.hasLayer(inner)) group.addLayer(inner); if (!on && group.hasLayer(inner)) group.removeLayer(inner); } st.drawn = on ? st.n : 0; }
        function load() {
          if (data) return show(); if (loading) return; loading = true; t0 = Date.now();
          getJSON(idx.file).then(function (j) { data = j; loading = false; Object.keys(window.__bpHaz).forEach(function (w) { window.__bpHaz[w].loaded = true; window.__bpHaz[w].refresh(); }); requestAnimationFrame(function () { requestAnimationFrame(function () { st.ms = Date.now() - t0; }); }); }).catch(function () { loading = false; });
        }
        st.refresh = show;
        var sync = function () { if (!data && MAP.hasLayer(group) && MAP.getZoom() >= HAZ_ZOOM) afterPins(load); else show(); };
        MAP.on('overlayadd overlayremove', function (ev) { if (ev.layer === group) sync(); });
        MAP.on('zoomend', sync);
        ctrl.addOverlay(group, d.name + ' (NOAA chart, read ' + when + ')');
        overlayOn(group, which); sync();
      });
    }).catch(function () { /* no hazard file this run: the two layers are simply not offered */ });
  }
  function addSatellite(ctrl) {
    getJSON('data/satellite.json').then(function (j) {
      if (!j || !j.pass || !j.pass.ids || !j.pass.ids.length || !j.source) return;
      var pass = j.pass, short = function (d) { return satDateLabel(d).replace(/, \d{4}$/, ''); };
      var label = 'Latest satellite (Sentinel-2, ' + (pass.oldest && pass.oldest !== pass.date ? short(pass.oldest) + ' to ' : '') + satDateLabel(pass.date) + ')';
      // Only the chosen clear scenes; where two overlap, the newer one is on top.
      var mosaic = JSON.stringify({ mosaicMethod: 'esriMosaicAttribute', sortField: 'acquisitiondate', sortValue: '2099/01/01', ascending: true, where: 'objectid IN (' + pass.ids.join(',') + ')' });
      var render = JSON.stringify({ rasterFunction: 'Natural Color' });
      var S2 = L.TileLayer.extend({
        getTileUrl: function (c) {
          var b = this._tileCoordsToBounds(c), sw = L.CRS.EPSG3857.project(b.getSouthWest()), ne = L.CRS.EPSG3857.project(b.getNorthEast());
          return j.source + '/exportImage?bbox=' + [sw.x, sw.y, ne.x, ne.y].map(function (v) { return v.toFixed(1); }).join(',') +
            '&bboxSR=3857&imageSR=3857&size=256,256&format=jpgpng&f=image&mosaicRule=' + encodeURIComponent(mosaic) + '&renderingRule=' + encodeURIComponent(render);
        }
      });
      var bnd = CONFIG.region && CONFIG.region.bounds;
      var layer = new S2('', { minZoom: 8, maxZoom: 19, bounds: bnd ? L.latLngBounds(bnd) : undefined, opacity: 1, zIndex: 5,
        attribution: 'Satellite: Copernicus Sentinel-2, newest clear pass per zone (' + esc((pass.oldest && pass.oldest !== pass.date ? short(pass.oldest) + ' to ' : '') + satDateLabel(pass.date)) + ', max ' + pass.maxCloudPct + '% cloud) via <a href="' + esc(j.source) + '" target="_blank" rel="noopener">Esri Sentinel-2 Views</a>. Display only.' });
      ctrl.addOverlay(layer, label);
      window.__bpSat = { layer: layer, pass: pass, label: label }; // for the CI smoke check
      MAP.on('overlayadd', function (e) {
        if (e.layer !== layer) return;
        var n = document.createElement('div'); n.className = 'mapnote';
        var z = zoneOf(MAP.getCenter().lat, MAP.getCenter().lng), d = pass.byZone && pass.byZone[z];
        n.textContent = (d ? 'Satellite image here (' + zoneById[z].name + ') is from ' + satDateLabel(d) + '.' : 'No clear satellite pass over ' + zoneById[z].name + ' in the last 45 days.') +
          ' Older than the forecast: use it for mud lines, color changes and shoreline shape, not today\'s water.' + (MAP.getZoom() < 8 ? ' Zoom in to see it.' : '');
        $('map').appendChild(n); setTimeout(function () { n.remove(); }, 9000);
      });
    }).catch(function () { /* no satellite file this run: the layer is simply not offered */ });
  }

  var LIVE_KEY = null;
  function render() {
    syncWin(); LIVE_KEY = liveKey();
    renderAlerts(); renderSpecies(); renderTop(); renderDays(); renderSummary();
    var list = ranked();
    renderSpots(list); renderMap(list); renderCurve(list); renderBest(list);
    renderPills(); renderStations(); renderLog();
  }

  // Keep today's view on the clock: re-render when the hour turns (checked each minute and when the phone wakes the page).
  function liveKey() { var n = liveH(state.day); return state.day + ':' + (n == null ? '-' : Math.floor(n)); }
  function liveTick() { if (CONFIG && DATA && LIVE_KEY !== null && liveKey() !== LIVE_KEY) render(); }
  setInterval(liveTick, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) liveTick(); });

  /* ---------- map ---------- */
  function initMap() {
    if (!window.L) { $('map').innerHTML = '<p class="notice" style="padding:16px">Map library did not load.</p>'; return; }
    var BASES = {
      // NOAA Chart Display Service via WMS (the WMTS tile path answers 400 since NOAA's tile matrix set changed).
      chart: { name: 'NOAA nautical chart', wms: true, url: 'https://gis.charttools.noaa.gov/arcgis/rest/services/MCS/NOAAChartDisplay/MapServer/exts/MaritimeChartService/WMSServer', opts: { layers: '0,1,2,3,4,5,6,7,8,9,10,11,12', format: 'image/png', transparent: false, version: '1.3.0', maxZoom: 18, attribution: 'Chart: <a href="https://nauticalcharts.noaa.gov/data/gis-data-and-services.html" target="_blank" rel="noopener">NOAA Chart Display Service</a>. Not for navigation.' } },
      aerial: { name: 'Aerial, land only (USGS)', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', opts: { maxNativeZoom: 16, maxZoom: 18, attribution: 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a> (USDA NAIP)' } }
    };
    var key = CONFIG.map && CONFIG.map.esriApiKey;
    if (key) BASES.esri = { name: 'Aerial (Esri World Imagery)', url: 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + encodeURIComponent(key), opts: { maxZoom: 19, referrerPolicy: 'no-referrer-when-downgrade', attribution: 'Imagery: <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics' } };
    MAP = L.map('map', { zoomControl: false, tap: true }); window.__bpMap = MAP; // for the CI smoke check
    L.control.zoom({ position: 'bottomleft' }).addTo(MAP);
    addLocate();
    var base = {};
    Object.keys(BASES).forEach(function (k) { var b = BASES[k]; base[b.name] = b.wms ? L.tileLayer.wms(b.url, b.opts) : L.tileLayer(b.url, b.opts); });
    var pick = readLS(LS.base, key ? 'esri' : (CONFIG.map && CONFIG.map.defaultBase) || 'chart');
    // USGS aerial is not in the menu (DJ, Dec 5); it is only the automatic fallback when Esri and the chart both fail.
    if (!BASES[pick] || pick === 'aerial') pick = key ? 'esri' : 'chart';
    base[BASES[pick].name].addTo(MAP);
    // Never leave a blank map: if the chosen base layer's tiles all fail, switch to the next one and say so.
    var order = ['esri', 'chart', 'aerial'].filter(function (k) { return BASES[k]; }), tried = {};
    function watchBase(k) {
      var layer = base[BASES[k].name], ok = 0, bad = 0;
      layer.on('tileload', function () { ok++; });
      layer.on('tileerror', function () {
        bad++;
        if (ok === 0 && bad >= 6 && !tried[k] && MAP.hasLayer(layer)) {
          tried[k] = true;
          var next = order.filter(function (x) { return x !== k && !tried[x]; })[0];
          if (!next) return;
          MAP.removeLayer(layer); base[BASES[next].name].addTo(MAP);
          if (k === 'esri') { ESRI_FAILED = true; renderAlerts(); }
          var n = document.createElement('div'); n.className = 'mapnote'; n.textContent = BASES[k].name + ' did not load, so the map switched to ' + BASES[next].name + '.';
          $('map').appendChild(n); setTimeout(function () { n.remove(); }, 8000);
        }
      });
    }
    order.forEach(watchBase);
    MAP.on('overlayadd overlayremove', function () { render(); });
    MAP.on('baselayerchange', function (e) { Object.keys(BASES).forEach(function (k) { if (BASES[k].name === e.name) writeLS(LS.base, k); }); });
    LAY.zones = L.layerGroup().addTo(MAP);
    LAY.stations = L.layerGroup().addTo(MAP);
    LAY.ramps = L.layerGroup().addTo(MAP);
    LAY.spots = L.layerGroup().addTo(MAP);
    LAY.cands = L.layerGroup().addTo(MAP);
    MAP.createPane('heatPane'); MAP.getPane('heatPane').style.zIndex = 390; 
    LAY.heat = L.layerGroup().addTo(MAP);
    var menu = {}; Object.keys(BASES).forEach(function (k) { if (k !== 'aerial') menu[BASES[k].name] = base[BASES[k].name]; });
    var ctrl = L.control.layers(menu, { 'Heat zones': LAY.heat, 'Your spots': LAY.spots, 'Spots': LAY.cands, 'Public ramps': LAY.ramps, 'NOAA stations': LAY.stations, 'Zone labels': LAY.zones }, { collapsed: true, position: 'topright' }).addTo(MAP);
    addHabitat(ctrl); // adds the structure layer too, so the three sit together in the menu
    addSatellite(ctrl);
    addBottom(ctrl);
    L.control.scale({ imperial: true, metric: false, position: 'bottomright' }).addTo(MAP);

    CONFIG.areas.forEach(function (a) {
      L.marker(a.center, { icon: L.divIcon({ className: 'arealbl', html: '<span>' + esc(a.name) + '</span>', iconSize: null }), keyboard: false, interactive: false }).addTo(LAY.zones);
    });
    var seen = {};
    CONFIG.areas.forEach(function (ac) {
      var a = areaData(ac.id); if (!a) return;
      (a.nearbyStations || []).forEach(function (s) {
        if (seen[s.id] || !isFinite(s.lat) || !(s.tidePredictions || s.waterLevel)) return;
        seen[s.id] = true;
        var usedT = false, wt = null;
        Object.keys(DATA.areas).forEach(function (k) { var x = DATA.areas[k].sources || {}; if (x.tides && x.tides.station === s.id) usedT = true; if (x.waterTemp && x.waterTemp.station === s.id) wt = x.waterTemp; });
        var used = usedT || wt;
        var what = [s.tidePredictions ? 'tide predictions' : '', s.waterLevel ? 'water level gauge' : '', s.waterTempListed ? 'water temp' : ''].filter(Boolean).join(', ');
        L.circleMarker([s.lat, s.lng], { radius: used ? 6 : 4, weight: 2, color: '#ffffff', fillColor: used ? '#0e7c86' : '#5b6f78', fillOpacity: used ? 1 : 0.8 })
          .bindPopup('<b>' + esc(s.name) + '</b><br>NOAA ' + esc(s.id) + '<br>' + esc(what) + (wt ? '<br>Water ' + wt.f + ' F at ' + esc(wt.t) : '') +
            '<br><a href="https://tidesandcurrents.noaa.gov/stationhome.html?id=' + encodeURIComponent(s.id) + '" target="_blank" rel="noopener">Station page</a>')
          .addTo(LAY.stations);
      });
    });
    RAMPS.forEach(function (r) {
      L.marker([r.lat, r.lng], { icon: L.divIcon({ className: 'launchpin', html: '<span>&#9650;</span>', iconSize: [16, 16] }) })
        .bindPopup('<b>' + esc(r.name) + '</b>' + (r.note ? '<br>' + esc(r.note) : '') + (r.address ? '<br>' + esc(r.address) : ''))
        .addTo(LAY.ramps);
    });
    // Ramps only when zoomed in (DJ, Dec 7): zoomed out they outnumbered the fishing pins.
    var RAMP_ZOOM = 12;
    function rampsByZoom() { MAP.getContainer().classList.toggle('noramps', MAP.getZoom() < RAMP_ZOOM); }
    MAP.on('zoomend', rampsByZoom);

    var v = readLS(LS.view, null);
    if (v && v.c) MAP.setView(v.c, v.z);
    else MAP.fitBounds((CONFIG.region && CONFIG.region.bounds) || CONFIG.areas.map(function (a) { return a.center; }));
    followCenter();
    MAP.on('moveend', function () {
      var c = MAP.getCenter(); writeLS(LS.view, { c: [c.lat, c.lng], z: MAP.getZoom() });
      followCenter(); render(); rampsByZoom();
    });
    MAP.on('click', function (e) { if (state.placing === 'map') openCatchForm({ lat: e.latlng.lat, lng: e.latlng.lng }); });
  }

  // Conditions follow the zone nearest the map center.
  function followCenter() {
    if (!MAP) return;
    var c = MAP.getCenter();
    state.zone = zoneOf(c.lat, c.lng);
  }

  /* Heat zones (DJ, Dec 7): drawn from the hot spots themselves. Every spot scoring at least map.heatMin (DJ: start 70)
   * for the picked species, day and window gets a halo sized by spot type; halos that touch merge into one zone, which
   * takes its best spot's color. Condition-driven only, never "habitat = fish": a slow day leaves the map clear.
   * Zoomed out (below PIN_ZOOM) the zones stand alone; zoomed in, the numbered pins show. Each zone glows on the side fishSide picks, with a fish marker. */
  var HEAT_HI = 90, PIN_ZOOM = 11, GLOW_MI = 0.3, NEAR_MI = 0.15, WIND_FLIP_MPH = 15, UNDER_N = 40;
  function heatMin() { return (CONFIG.map && CONFIG.map.heatMin) || 70; }
  function heatColor(v) {
    var lo = heatMin(), t = Math.max(0, Math.min(1, (v - lo) / Math.max(5, HEAT_HI - lo)));
    var stops = [[42, 157, 143], [233, 196, 106], [231, 111, 81]], i = t < 0.5 ? 0 : 1, f = t < 0.5 ? t * 2 : (t - 0.5) * 2;
    return 'rgb(' + stops[i].map(function (a, k) { return Math.round(a + (stops[i + 1][k] - a) * f); }).join(',') + ')';
  }
  var DIRS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
  // Which side of a spot to fish, in the same order the score weighs things (DJ, Dec 8: "fix the conflicts"):
  // 1) drain mouths, passes and narrows while the tide is moving: the tide side, because the score gives the tide full
  //    weight there (engine tideWeight). Falling: the out end, where the current carries bait out. Rising: the inside.
  // 2) wind over 15 mph: the sheltered (upwind) side (TPWD net data: less catch on exposed water in that much wind).
  // 3) otherwise: the patch's best-scoring side when it has more than one; else no side: the stretch of outline within NEAR_MI of the pin glows and the fish sits beside the pin (DJ, Dec 9).
  // The old 8-15 mph "wind-blown edge" side is retired (DJ, Dec 8): the net data showed no lift on wind-blown shores.
  // cAt: conditions for another time (a catch); r.spot is then already the station scored for that time.
  function fishSide(r, cAt) {
    var at = cAt ? r.spot : SHOWN[r.spot.id] || r.spot, c = cAt || condOf(r.spot) || {};
    var moving = c.tideStage === 'falling' || c.tideStage === 'rising';
    if (r.spot.type === 'drain_mouth' && at.orientationDeg != null && moving) {
      var out = c.tideStage === 'falling', tdeg = out ? at.orientationDeg : (at.orientationDeg + 180) % 360;
      return { deg: tdeg, tide: true, why: out
        ? 'Tide side: the open-water (' + P.dirName(tdeg) + ') side, where the falling tide carries bait out of the drain. The tide decides here, not the wind.'
        : 'Tide side: the inside (' + P.dirName(tdeg) + ') end, where the rising tide pushes bait in through the mouth. The tide decides here, not the wind.' };
    }
    // Passes and narrows: the finder saves flowOutDeg, the way the falling tide runs out (toward the Gulf by water).
    // orientationDeg is NOT used: it is only the most open water (the bay side at some passes, the Gulf side at
    // others). Where the finder could not tell (no flowOutDeg), no side is claimed and the fish sits on the pin.
    // Dredged channel edges are not funnels; they follow the rules below like any bank.
    if (/^cand-(pass|narrows)/.test(r.spot.id) && moving) {
      var fo = r.spot.flowOutDeg;
      if (fo == null) return { deg: null, tide: true, why: 'The tide decides here, not the wind: fish the down-current end, ' + (c.tideStage === 'falling' ? 'the side the falling tide runs out toward.' : 'the side the rising tide runs in toward.') };
      var ebb = c.tideStage === 'falling', fdeg = ebb ? fo : (fo + 180) % 360;
      return { deg: fdeg, tide: true, why: ebb
        ? 'Tide side: the out (' + P.dirName(fdeg) + ') end, where the falling tide runs out toward the Gulf and carries bait with it. The tide decides here, not the wind.'
        : 'Tide side: the inside (' + P.dirName(fdeg) + ') end, where the rising tide pushes bait in. The tide decides here, not the wind.' };
    }
    if (c.windMph > WIND_FLIP_MPH && c.windFromDeg != null) {
      var onto = (c.windFromDeg + 180) % 360;
      var w = Math.round(c.windMph), from = P.dirName(c.windFromDeg), to = P.dirName(onto), reef = r.spot.type === 'shell_edge';
      // Reefs: the lee face glows bright and the windward face dim, as the backup.
      if (reef) return { deg: onto, dimDeg: c.windFromDeg, sheltered: true, why: 'Fish the lee (' + to + ') face: at ' + w + ' mph, TPWD net data shows less catch on exposed water. The windward (' + from + ') face is the backup.' };
      return { deg: c.windFromDeg, sheltered: true, why: 'Fish the sheltered (' + from + ') side: at ' + w + ' mph, TPWD net data shows less catch on exposed water.' };
    }
    if (at.side && DIRS[at.side] != null && r.spot.stations && r.spot.stations.length > 1)
      return { deg: DIRS[at.side], patch: true, why: 'Fish the ' + at.side + ' side, the best of this patch\'s sides for this window (tide ' + c.tideStage + ').' };
    return null;
  }
  var HOT = []; // hot results this render
  // Fish marker: a small white fish, drawn on the glow on the side the rules pick.
  var FISH_SVG = '<svg width="22" height="14" viewBox="-11 -7 22 14" aria-hidden="true"><path d="M-9 0 C-4 -6.5 3 -6.5 6 0 C3 6.5 -4 6.5 -9 0Z M6 0 L10.5 -5 L10.5 5Z" fill="#fff" stroke="#0b171c" stroke-width="1.2" stroke-linejoin="round"/><circle cx="-4.5" cy="-1.2" r="1.2" fill="#0b171c"/></svg>';
  function renderHeat(list) {
    if (!MAP || !LAY.heat) return;
    LAY.heat.clearLayers(); HOT = [];
    renderWindBox(list);
    // For the browser checks (test/phone-gate.mjs): where the ranked top spots are right now.
    window.__bpTop = list.slice(0, TOP_N).map(function (r) { var a = SHOWN[r.spot.id] || r.spot; return { id: r.spot.id, lat: a.lat, lng: a.lng, score: Math.round(r.score) }; });
    if (!PINS_DRAWN) { PINS_DRAWN = true; window.__bpT.pins = Math.round(performance.now()); setTimeout(function () { AFTER_PINS.splice(0).forEach(function (f) { f(); }); }, 0); }
    if (!MAP.hasLayer(LAY.heat)) return;
    var lo = heatMin();
    // Only the numbered top 10 in view get a zone with a glow and a fish (DJ, Dec 8), and only those
    // scoring map.heatMin or more: below the cutoff a spot keeps its numbered pin but gets no glow and no fish.
    HOT = list.slice(0, TOP_N);
    // Zoomed out to the bay (below PIN_ZOOM) the next spots at the cutoff or better, ranks 11 to UNDER_N, show as small
    // dim marks in their score color under the top 10 (DJ, Dec 9): the stretch of structure the spot was scored on
    // (the same 0.3 mi piece the glow uses, never a whole reef), or a dot when no stretch faces the side to fish.
    // No number, no fish. Zoomed in they are gone and the view is the numbered top 10 as before.
    window.__bpUnder = 0;
    if (MAP.getZoom() < PIN_ZOOM) {
      list.slice(TOP_N, UNDER_N).filter(function (r) { return Math.round(r.score) >= lo; }).reverse().forEach(function (r) {
        var a = SHOWN[r.spot.id] || r.spot, v = Math.round(r.score), col = heatColor(v), g = r.zone || zoneOf2(r), marks;
        if (g && g.bright) marks = [L.polyline(g.bright, { pane: 'heatPane', color: '#fff', weight: 6, opacity: 0.55, lineCap: 'round', className: 'undermark' }), L.polyline(g.bright, { pane: 'heatPane', color: col, weight: 3.5, opacity: 0.75, lineCap: 'round' })];
        else marks = [L.circleMarker([a.lat, a.lng], { pane: 'heatPane', radius: 3.5, color: '#fff', weight: 1.5, opacity: 0.7, fillColor: col, fillOpacity: 0.75, className: 'undermark' })];
        var tip = v + ' &middot; ' + esc(r.spot.name.split(',')[0]);
        marks.forEach(function (m) { m.bindTooltip(tip, { sticky: true }).bindPopup('<b>' + v + '</b> ' + esc(P.SPECIES[r.species || cfg.species].label.toLowerCase()) + ' &middot; ' + esc(r.spot.name.split(',')[0]), { autoPan: false }).addTo(LAY.heat); });
        window.__bpUnder++;
      });
    }
    // For the browser check that a catch saves the same side the glow shows (test/sync-browser.mjs).
    window.__bpSides = { day: state.day, win: state.win, sides: {}, at: P.WINDOWS[state.win] ? new Date(dayMs(state.day) + (P.WINDOWS[state.win][0] + 1 - utcOffsetH()) * 3600000).toISOString() : null };
    HOT.forEach(function (r) { var sd = fishSide(r); if (sd) window.__bpSides.sides[r.spot.id] = sideRecord(sd); });
    // Each zone is the structure the spot was scored on (thin outline), and a glow along the stretch on the side
    // fishSide picks (DJ, Dec 8: "potential fish location", colored on the same 70-90+ scale as the key).
    // A fish marks the middle of the glow. No usable outline: an oval glow just off the pin on that side.
    var zm = MAP.getZoom();
    var glowW = zm >= 13 ? 30 : zm >= 11 ? 22 : 14, core = zm >= 11 ? 5 : 3, thin = zm >= 11 ? 2 : 1.5;
    var vbNow = visibleBounds();
    window.__bpFishPx = Infinity;
    HOT.forEach(function (r, i) {
      var a = SHOWN[r.spot.id] || r.spot, v = Math.round(r.score), hot = v >= lo, col = hot ? heatColor(v) : '#ffffff', sdAll = fishSide(r), sd = sdAll && sdAll.deg != null ? sdAll : null;
      if (!hot) return; // under the cutoff: no glow, no fish (DJ, Dec 8: a slow day leaves the map clear)
      var why = r.why.filter(function (w) { return !w.neg; }).slice(0, 2).map(function (w) { return '<li>' + esc(w.t) + '</li>'; }).join('');
      var pop = '<b>' + v + '</b> ' + esc(P.SPECIES[r.species || cfg.species].label.toLowerCase()) + ' &middot; ' + esc(r.spot.name.split(',')[0]) +
        '<br><b>' + (hot ? 'Why it is hot ' : 'Where to fish ') + esc(dayDate(state.day).label) + ' ' + WIN_LABEL[state.win] + ':</b><ul class="heatwhy">' + (sdAll ? '<li><b>' + esc(sdAll.why) + '</b></li>' : '<li><b>' + esc(noSideWhy(r)) + '</b></li>') + why + '</ul>';
      var tip = v + ' &middot; ' + esc(r.spot.name.split(',')[0]), shapes = [], sh = r.spot.shape;
      var parts = sh && hot ? (sh.lines || (sh.pts && sh.pts.length > 1 ? [sh.pts] : [])) : [];
      var from = MAP.project([a.lat, a.lng], zm), g = r.zone || zoneOf2(r), mid = L.latLng(g.fish[0], g.fish[1]);
      if (sh && sh.closed && parts.length) shapes.push(L.polygon(sh.pts, { pane: 'heatPane', color: col, weight: thin, opacity: 0.7, fillColor: col, fillOpacity: 0.12 }));
      else parts.forEach(function (pts) { shapes.push(L.polyline(pts, { pane: 'heatPane', color: col, weight: thin, opacity: 0.6, lineCap: 'round', lineJoin: 'round' })); });
      // Reefs: the lee face glows dim (the backup side). Drawn first so the bright face sits on top.
      if (g.dim) shapes.push(L.polyline(g.dim, { pane: 'heatPane', color: col, weight: Math.round(glowW * 0.7), opacity: hot ? 0.22 : 0.15, lineCap: 'round', lineJoin: 'round' }));
      if (g.bright) {
        shapes.push(L.polyline(g.bright, { pane: 'heatPane', color: col, weight: glowW, opacity: hot ? 0.45 : 0.3, lineCap: 'round', lineJoin: 'round' }));
        shapes.push(L.polyline(g.bright, { pane: 'heatPane', color: col, weight: core, opacity: 0.95, lineCap: 'round', lineJoin: 'round' }));
      } else {
        // No stretch of outline faces that way within 0.3 mi: an oval glow just off the pin on the side to fish.
        var d = sd ? sd.deg : 0, rx = zm >= 11 ? 20 : 12, ry = sd ? Math.round(rx * 0.55) : rx;
        var ov = '<svg width="' + (rx * 2 + 4) + '" height="' + (rx * 2 + 4) + '" viewBox="' + (-rx - 2) + ' ' + (-rx - 2) + ' ' + (rx * 2 + 4) + ' ' + (rx * 2 + 4) + '"><ellipse rx="' + rx + '" ry="' + ry + '" transform="rotate(' + d + ')" fill="' + col + '" fill-opacity="' + (hot ? '.5' : '.3') + '" stroke="' + col + '" stroke-opacity="' + (hot ? '1' : '.6') + '" stroke-width="1.5"/></svg>';
        // Zoomed out, 150 ft is under the pin: push the oval and its fish out to 26 px so they are never hidden.
        var fp0 = MAP.project(mid, zm);
        if (sd && fp0.distanceTo(from) < 24) { var r2 = sd.deg * Math.PI / 180; mid = MAP.unproject(L.point(from.x + Math.sin(r2) * 26, from.y - Math.cos(r2) * 26), zm); }
        shapes.push(L.marker(mid, { pane: 'heatPane', icon: L.divIcon({ className: 'fishglow', html: ov, iconSize: [rx * 2 + 4, rx * 2 + 4], iconAnchor: [rx + 2, rx + 2] }), keyboard: false }));
      }
      // Keep the fish clear of the numbered pin (the pin often sits right on the lit edge).
      var fp = MAP.project(mid, zm), fd = fp.distanceTo(from);
      // No side and no outline near the pin: the round glow stays on the pin and the fish goes beside it (east), never under the number.
      if (!g.bright && !sd && fd < 22) mid = MAP.unproject(L.point(from.x + 24, from.y), zm);
      // No side: the fish slides along the lit stretch, so it stays on the edge and does not point to either side of it.
      if (g.near && fd < 22) { var b0 = MAP.project(g.bright[0], zm), b1 = MAP.project(g.bright[g.bright.length - 1], zm), bl = b0.distanceTo(b1); if (bl > 1) { mid = MAP.unproject(L.point(from.x + (b1.x - b0.x) / bl * 24, from.y + (b1.y - b0.y) / bl * 24), zm); fd = 24; } }
      if (g.bright && fd < 22) { var ux = fd > 1 ? (fp.x - from.x) / fd : Math.sin((sd ? sd.deg : 0) * Math.PI / 180), uy = fd > 1 ? (fp.y - from.y) / fd : -Math.cos((sd ? sd.deg : 0) * Math.PI / 180); mid = MAP.unproject(L.point(from.x + ux * 24, from.y + uy * 24), zm); }
      // The fish carries the spot's rank only when its numbered pin is not on screen (off the edge, or hidden when
      // zoomed out), so a glow is always tied to a number without doubling it.
      var pinSeen = zm >= PIN_ZOOM && vbNow.contains([a.lat, a.lng]);
      window.__bpFishPx = Math.min(window.__bpFishPx, Math.round(MAP.project(mid, zm).distanceTo(from))); // for the phone gate: no fish under its pin
      shapes.push(L.marker(mid, { icon: L.divIcon({ className: 'fishmark', html: FISH_SVG + (pinSeen ? '' : '<b class="fishrank">' + (i + 1) + '</b>'), iconSize: [22, 14], iconAnchor: [11, 7] }), keyboard: false, zIndexOffset: -100 }));
      shapes.forEach(function (g) { g.bindPopup(pop, { autoPan: false }).bindTooltip(tip, { sticky: true }).addTo(LAY.heat); });
    });
  }
  // Where to fish on this spot for the current conditions: the stretch of its outline to light and where the fish
  // goes (P.zoneGlow; always within GLOW_MI of the pin).
  // No rule picks a side: say so, with the depth at the pin when the finder measured or read one.
  function noSideWhy(r) {
    var st = (r.spot.stations || [])[0] || {}, ft = st.demFt && st.demFt.atFt != null ? st.demFt.atFt : null, c = condOf(r.spot) || {};
    return 'No side picked for this window' + (c.windMph != null ? ' (wind ' + Math.round(c.windMph) + ' mph, not over ' + WIND_FLIP_MPH + ')' : '') + ': fish the edge at the pin' + (ft != null ? ', ' + ft + ' ft there (' + (st.depthMeasured ? 'measured' : 'interpolated') + ')' : '') + '.';
  }
  function zoneOf2(r) {
    var a = SHOWN[r.spot.id] || r.spot, sd = fishSide(r);
    return P.zoneGlow({ lat: a.lat, lng: a.lng }, r.spot.shape, { brightDeg: sd && sd.deg != null ? sd.deg : null, dimDeg: sd && sd.dimDeg != null ? sd.dimDeg : null, maxMi: GLOW_MI, nearMi: NEAR_MI });
  }

  // Wind box, top corner of the map (DJ, Dec 8): the wind that sets the fish side in view, plus the score scale.
  var WINDBOX = null;
  function renderWindBox(list) {
    if (!WINDBOX) { WINDBOX = L.control({ position: 'topleft' }); WINDBOX.onAdd = function () { var d = L.DomUtil.create('div', 'windbox'); d.id = 'windbox'; L.DomEvent.disableClickPropagation(d); return d; }; WINDBOX.addTo(MAP); }
    var el = document.getElementById('windbox'); if (!el) return;
    var top = list[0], c = top ? cond(top.spot.area) : null, on = MAP.hasLayer(LAY.heat);
    el.hidden = !on || !c || c.windMph == null;
    if (el.hidden) return;
    var w = Math.round(c.windMph), dir = c.windFromDeg != null ? P.dirName(c.windFromDeg) : '';
    el.innerHTML = '<div class="wb-top">' + (c.windFromDeg != null ? arrow(c.windFromDeg, 16) : '') + '<b>Wind ' + esc(dir) + ' ' + w + ' mph</b></div>' +
      '<div class="wb-note">' + (w > WIND_FLIP_MPH ? 'Glow = sheltered side (over ' + WIND_FLIP_MPH + ' mph)' : 'Under ' + WIND_FLIP_MPH + ' mph: wind picks no side') + '</div>' +
      '<div class="wb-scale"><span class="wb-fish">' + FISH_SVG + '</span><span class="lg-grad"><b>' + heatMin() + '</b><i></i><b>90+</b></span></div>';
  }




  function renderMap(list) {
    if (!MAP) return;
    renderHeat(list);
    var key = document.getElementById('maplegend');
    if (key && !key.dataset.wired) { key.dataset.wired = '1'; key.open = readLS('bayplanner.key.v1', false) === true; key.addEventListener('toggle', function () { writeLS('bayplanner.key.v1', key.open); }); }
    var lg = document.getElementById('heatlegend');
    if (lg) { lg.hidden = !MAP.hasLayer(LAY.heat); var hl = document.getElementById('heatlo'); if (hl) hl.textContent = heatMin(); }
    LAY.spots.clearLayers(); LAY.cands.clearLayers();
    var rank = {}; list.forEach(function (r, i) { rank[r.spot.id] = { i: i + 1, r: r }; });
    SPOTS.forEach(function (s) {
      var rk = rank[s.id], sp = rk ? rk.r.species : (cfg.species === 'both' ? ORDER[0] : cfg.species);
      // Suggestions: only the top TOP_N for this species, day and window are drawn (plus the one you opened).
      if (s.source === 'candidate' && s.id !== state.spot && (!rk || rk.i > TOP_N)) return;
      // Zoomed out with heat zones on, the zones stand alone; numbered suggestion pins appear from PIN_ZOOM in (DJ, Dec 7).
      if (s.source === 'candidate' && s.id !== state.spot && MAP.hasLayer(LAY.heat) && MAP.getZoom() < PIN_ZOOM) return;
      var isSel = s.id === state.spot;
      var html = '<span class="pin ' + sp + (s.source === 'candidate' ? ' cand' : '') + (rk && rk.i <= 3 ? ' top' : '') + (isSel ? ' sel' : '')+ '"' + (rk ? ' data-score="' + Math.round(rk.r.score) + '"' : '') + '>' + (rk ? rk.i : '') + '</span>';
      var at = SHOWN[s.id] || s;
      var m = L.marker([at.lat, at.lng], { icon: L.divIcon({ className: 'spotpin', html: html, iconSize: [30, 30] }), zIndexOffset: isSel ? 1000 : rk ? 500 - rk.i : 0, opacity: rk ? 1 : 0.6 })
        .bindTooltip(esc(s.name) + (rk ? ' &middot; ' + Math.round(rk.r.score) : ''), { direction: 'top', offset: [0, -12] });
      m.on('click', function () {
        if (state.placing) { openCatchForm(s); return; } // choosing where you fished: a numbered pin counts
        if (state.spot === s.id && s.source === 'mine') { openPinForm(s); return; }
        state.spot = s.id; render(); showCard();
        var el = document.querySelector('.spot[data-s="' + s.id + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      m.addTo(s.source === 'candidate' ? LAY.cands : LAY.spots);
    });
  }

  /* ---------- drop-a-pin spots ---------- */
  // placing: false, 'map' (tap where you fished; a numbered pin also works) or 'pick' (tap a numbered pin)
  function setPlacing(on) {
    state.placing = on || false;
    $('pinhint').hidden = !on;
    if (on) $('pinhint').firstChild.textContent = on === 'pick' ? 'Tap a numbered pin to log a catch there. ' : 'Tap the map where you fished. ';
    $('addpin').textContent = on ? 'Cancel' : '+ Log a catch';
    document.body.classList.toggle('placing', !!on);
  }
  function sheetOpen(title, sub, body, mark) {
    if (OPEN_SHEET) OPEN_SHEET.close();
    var sheet = document.createElement('div'); sheet.className = 'pinsheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', title);
    var head = document.createElement('div'); head.className = 'pinhead'; head.innerHTML = '<b>' + esc(title) + '</b>' + (sub ? '<span class="muted num">' + esc(sub) + '</span>' : '');
    sheet.appendChild(head); sheet.appendChild(body); document.body.appendChild(sheet);
    var pop = OPEN_SHEET = { el: sheet, close: function () { sheet.remove(); if (mark && MAP) MAP.removeLayer(mark); if (OPEN_SHEET === pop) OPEN_SHEET = null; } };
    return pop;
  }
  // Step 1 of "+ Log a catch": where did you fish?
  function openWhere() {
    var box = document.createElement('div');
    box.innerHTML = '<div class="choice">' +
      '<button type="button" data-where="gps"><b>&#128205; Use my location</b><span>Pins where your phone is now.</span></button>' +
      '<button type="button" data-where="map"><b>Tap the map</b><span>Drop the pin where you fished.</span></button>' +
      '<button type="button" data-where="pick"><b>Pick a spot on the map</b><span>Tap a numbered pin.</span></button></div>' +
      '<p class="notice" data-gpsmsg></p><div class="row"><button class="act alt-act" type="button" data-cancel>Cancel</button></div>';
    var pop = sheetOpen('Where did you fish?', '', box);
    box.querySelector('[data-cancel]').addEventListener('click', function () { pop.close(); });
    box.addEventListener('click', function (e) {
      var w = e.target.closest('[data-where]'); if (!w) return;
      if (w.dataset.where !== 'gps') { pop.close(); setPlacing(w.dataset.where); return; }
      var msg = box.querySelector('[data-gpsmsg]');
      if (!navigator.geolocation) { msg.textContent = 'This browser has no location. Tap the map instead.'; return; }
      msg.textContent = 'Finding you...';
      navigator.geolocation.getCurrentPosition(function (p) {
        pop.close(); if (MAP) { var zl = Math.max(MAP.getZoom(), 13); MAP.setView(centerFor([p.coords.latitude, p.coords.longitude], zl), zl); }
        openCatchForm({ lat: p.coords.latitude, lng: p.coords.longitude });
      }, function (er) { msg.textContent = 'Could not get your location (' + er.message + '). Tap the map instead.'; }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
  }
  // My location (DJ, Dec 8): a button under the zoom buttons. Off on every page load. A tap turns on a blue dot that
  // follows the phone while the page is open; a second tap turns it off. It never moves or zooms the map, draws no
  // heading and keeps no track. The watch stops while the page is in the background and nothing is saved or sent.
  var LOC = { on: false, id: null, dot: null, ring: null, btn: null };
  // A tap that leads to the spot card (a pin, the best-bite line) opens the closed phone panel first, since the closed
  // panel shows the day row only. Set where the panel is wired up.
  var showCard = function () {};
  function locDraw(p) {
    if (!LOC.on || !MAP) return;
    var ll = [p.coords.latitude, p.coords.longitude], acc = Math.min(p.coords.accuracy || 0, 2000);
    if (!LOC.dot) {
      if (!MAP.getPane('me')) { MAP.createPane('me'); MAP.getPane('me').style.zIndex = 450; MAP.getPane('me').style.pointerEvents = 'none'; }
      LOC.ring = L.circle(ll, { pane: 'me', radius: acc, stroke: false, fillColor: '#2f8bff', fillOpacity: 0.15, interactive: false }).addTo(MAP);
      LOC.dot = L.circleMarker(ll, { pane: 'me', radius: 7, color: '#fff', weight: 2.5, fillColor: '#2f8bff', fillOpacity: 1, interactive: false, className: 'me-dot' }).addTo(MAP);
    } else { LOC.ring.setLatLng(ll).setRadius(acc); LOC.dot.setLatLng(ll); }
    locState('on');
  }
  function locState(st) { if (LOC.btn) { LOC.btn.dataset.state = st; LOC.btn.setAttribute('aria-pressed', LOC.on ? 'true' : 'false'); } }
  function locWatch() {
    if (LOC.id != null || !LOC.on) return;
    LOC.id = navigator.geolocation.watchPosition(locDraw, function (er) { if (er && er.code === 1) { locOff(); locState('denied'); } }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  }
  function locUnwatch() { if (LOC.id != null) { navigator.geolocation.clearWatch(LOC.id); LOC.id = null; } }
  function locOff() {
    LOC.on = false; locUnwatch();
    if (LOC.dot) { MAP.removeLayer(LOC.dot); MAP.removeLayer(LOC.ring); LOC.dot = LOC.ring = null; }
    locState('off');
  }
  function addLocate() {
    if (!navigator.geolocation) return;
    var c = L.control({ position: 'bottomleft' });
    c.onAdd = function () {
      var d = L.DomUtil.create('div', 'leaflet-bar locate'), b = L.DomUtil.create('button', '', d);
      b.type = 'button'; b.id = 'locate'; b.setAttribute('aria-label', 'My location'); b.dataset.state = 'off'; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.6" fill="currentColor"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      L.DomEvent.disableClickPropagation(d);
      b.addEventListener('click', function () { if (LOC.on) { locOff(); return; } LOC.on = true; locState('wait'); locWatch(); });
      LOC.btn = b; return d;
    };
    c.addTo(MAP);
    document.addEventListener('visibilitychange', function () { if (document.hidden) locUnwatch(); else locWatch(); });
    window.__bpLoc = LOC; // for tests
  }
  // Step 2: the catch form at a pin. A spot (suggested or yours) logs against that spot; a bare map pin logs against the
  // spot within 0.15 mi if there is one, else against the pin itself (weather and tide saved, no score).
  function openCatchForm(at) {
    setPlacing(false);
    var tpl = document.getElementById('catchform'); if (!tpl) return;
    var spot = at.id ? at : null, near = null, nd = Infinity;
    if (!spot) {
      SPOTS.forEach(function (x) { var d = miles([at.lat, at.lng], [x.lat, x.lng]); if (d < nd) { nd = d; near = x; } });
      if (near && nd <= 0.15) spot = near;
    }
    var lat = Math.round(at.lat * 1e5) / 1e5, lng = Math.round(at.lng * 1e5) / 1e5;
    var target = spot || { id: 'pin-' + lat.toFixed(4) + '_' + lng.toFixed(4), name: 'Pin ' + lat.toFixed(4) + ', ' + lng.toFixed(4), type: null, area: zoneOf(lat, lng), lat: lat, lng: lng, bare: true };
    var form = tpl.content.firstElementChild.cloneNode(true);
    var def = shownSpecies(target.id) || ORDER[0];
    form.querySelector('[data-sp]').insertAdjacentHTML('beforeend', ORDER.map(function (k) {
      return '<label><input type="radio" name="species" value="' + k + '"' + (k === def ? ' checked' : '') + '>' + esc(P.SPECIES[k].label) + '</label>';
    }).join(''));
    var now = new Date(Date.now() - new Date().getTimezoneOffset() * 60000); form.elements.when.value = now.toISOString().slice(0, 16);
    if (!target.bare) form.querySelector('[data-savewrap]').hidden = true;
    form.querySelector('[data-sides]').insertAdjacentHTML('beforeend', ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'Not sure'].map(function (k) {
      return '<label><input type="radio" name="side" value="' + (k === 'Not sure' ? '' : k) + '">' + k + '</label>';
    }).join(''));
    form.elements.stopped.addEventListener('change', function () {
      var on = form.elements.stopped.checked; form.querySelector('[data-fishrows]').hidden = on;
      if (on) { form.elements.count.value = 0; if (+form.elements.hoursFished.value >= 1) form.elements.hoursFished.value = 0.25; }
    });
    var zn = zoneById[target.area] ? zoneById[target.area].name : '';
    var sub = target.bare ? lat.toFixed(4) + ', ' + lng.toFixed(4) + (zn ? ' · ' + zn : '') + (near && nd <= 1 ? ' · ' + (Math.round(nd * 10) / 10) + ' mi from ' + near.name.split(',').slice(0, 2).join(',') : '')
      : target.name + (zn ? ' · ' + zn : '');
    var body = document.createElement('div');
    body.innerHTML = '<div class="logseg" role="group" aria-label="Log a catch or save a spot"><button type="button" aria-pressed="true">Catch</button><button type="button" aria-pressed="false" data-spotonly>Save spot only</button></div>';
    if (target.bare === undefined && target.source !== 'mine') body.querySelector('[data-spotonly]').hidden = true;
    body.appendChild(form);
    var mark = MAP ? L.circleMarker([target.lat, target.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#e3ac4a', fillOpacity: 1 }).addTo(MAP) : null;
    var pop = sheetOpen('Log a catch', sub, body, mark);
    function snap() {
      var sp = (form.querySelector('[name="species"]:checked') || {}).value || def;
      var mo = catchMoment(target, new Date(form.elements.when.value || Date.now()), sp), c = mo ? snapOf(mo) : null;
      var sd = mo && mo.r ? fishSide(mo.r, mo.c) : null, rec = sd ? sideRecord(sd) : null;
      form.querySelector('[data-cond]').textContent = c ? 'Forecast saved with it: ' + c.windMph + ' mph ' + P.dirName(c.windFromDeg) + ', ' + (c.tideStage || '?') + ' tide' + (c.waterF != null ? ', ' + c.waterF + ' F' : '') + (c.score != null ? ', score ' + c.score : '') +
        (rec ? '. Map side then: ' + (rec.sideSuggested || 'down-current end') + ' (' + rec.sideRule + (rec.sideBackup ? ', backup ' + rec.sideBackup : '') + ')' : '') : 'No forecast for that time. Measured wind, tide and water temp are added from NOAA gauges after you fish.';
    }
    snap(); form.addEventListener('change', snap);
    form.addEventListener('click', function (e) {
      var st = e.target.closest('[data-step]'); if (!st) return;
      var f = form.elements.count; f.value = Math.max(0, (+f.value || 0) + +st.dataset.step);
    });
    body.querySelector('[data-spotonly]').addEventListener('click', function () {
      pop.close(); openPinForm(target.source === 'mine' ? target : { lat: lat, lng: lng });
    });
    form.querySelector('[data-cancel]').addEventListener('click', function () { pop.close(); });
    form.addEventListener('submit', function (ev) {
      ev.preventDefault(); var f = form.elements;
      var e = catchEntry(target, { species: (form.querySelector('[name="species"]:checked') || {}).value || def, when: f.when.value, count: f.count.value, kept: f.kept.value, biggestIn: f.biggestIn.value, lure: f.lure.value, notes: f.notes.value,
        hoursFished: f.hoursFished.value, stopped: f.stopped.checked, sideFished: (form.querySelector('[name="side"]:checked') || {}).value || null });
      if (target.bare) e.pin = true;
      var held = !signedIn(), alsoPin = target.bare && f.savePin.checked;
      if (held) hold({ kind: 'catch', entry: e }); else { log.push(e); writeLS(LS.log, log); }
      pop.close(); render();
      if (alsoPin) openPinForm({ lat: lat, lng: lng }, function (s) {
        e.spotId = s.id; e.spotName = s.name; e.spotType = s.type; delete e.pin; if (held) writeLS(LS.pending, PENDING); else writeLS(LS.log, log); render();
      }, held ? function () { askSignIn('catch'); } : null); // a held catch asks for sign-in even if the pin form is closed unsaved
      else if (held) askSignIn('catch');
    });
  }
  function openPinForm(spot, onSaved, onCancel) {
    setPlacing(false);
    var tpl = document.getElementById('pinform'); if (!tpl || !MAP) return;
    var form = tpl.content.firstElementChild.cloneNode(true);
    var existing = !!spot.id && mine.some(function (s) { return s.id === spot.id; });
    if (existing) {
      ['name', 'type', 'bottom', 'depthShallowFt', 'depthDeepFt', 'orientationDeg', 'fetchMi', 'drain'].forEach(function (k) { if (spot[k] != null) form.elements[k].value = spot[k]; });
      form.querySelector('[data-delete]').hidden = false;
    }
    // Your spots carry your species picks; the planner never guesses them.
    var picked = spot.species && spot.species.length ? spot.species : [cfg.species === 'both' ? ORDER[0] : cfg.species];
    form.elements.primary.value = picked[0];
    form.querySelectorAll('[name="also"]').forEach(function (x) { x.checked = picked.indexOf(x.value) > 0; x.disabled = x.value === picked[0]; });
    form.elements.primary.addEventListener('change', function () {
      form.querySelectorAll('[name="also"]').forEach(function (x) { x.disabled = x.value === form.elements.primary.value; if (x.disabled) x.checked = false; });
    });
    // A fixed sheet instead of a map popup: on a phone the popup was taller than the visible map and Save sat under the bottom panel.
    var mark = L.circleMarker([spot.lat, spot.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#0e7c86', fillOpacity: 1 }).addTo(MAP);
    var pop = sheetOpen(existing ? 'Edit spot' : 'New spot', spot.lat.toFixed(4) + ', ' + spot.lng.toFixed(4), form, mark);
    setTimeout(function () { if (!existing) form.elements.name.focus(); }, 50);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var f = form.elements;
      var s = {
        id: existing ? spot.id : 'my-' + Date.now().toString(36), name: f.name.value.trim() || 'Unnamed spot',
        lat: Math.round(spot.lat * 1e5) / 1e5, lng: Math.round(spot.lng * 1e5) / 1e5,
        type: f.type.value, bottom: f.bottom.value, depthShallowFt: +f.depthShallowFt.value, depthDeepFt: +f.depthDeepFt.value,
        orientationDeg: +f.orientationDeg.value, fetchMi: +f.fetchMi.value, drain: +f.drain.value, vintage: new Date().getFullYear(), knownBy: 'DJ',
        species: [f.primary.value].concat(Array.prototype.filter.call(form.querySelectorAll('[name="also"]:checked'), function (x) { return x.value !== f.primary.value; }).map(function (x) { return x.value; }))
      };
      if (s.depthDeepFt < s.depthShallowFt) { var t = s.depthDeepFt; s.depthDeepFt = s.depthShallowFt; s.depthShallowFt = t; }
      if (!signedIn()) { hold({ kind: 'spot', spot: s }); pop.close(); if (onSaved) onSaved(s); askSignIn('spot'); return; }
      mine = mine.filter(function (x) { return x.id !== s.id; }).concat([s]);
      writeLS(LS.mine, mine); pop.close();
      loadSpots(); state.spot = s.id; if (onSaved) onSaved(s); render();
    });
    form.querySelector('[data-cancel]').addEventListener('click', function () { pop.close(); if (onCancel) onCancel(); });
    form.querySelector('[data-delete]').addEventListener('click', function () {
      mine = mine.filter(function (x) { return x.id !== spot.id; }); writeLS(LS.mine, mine); pop.close(); loadSpots(); state.spot = null; render();
    });
  }

  /* ---------- events ---------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var lc = e.target.closest('[data-logcatch]');
      if (lc) { var ls = SPOTS.filter(function (x) { return x.id === lc.dataset.logcatch; })[0]; if (ls) openCatchForm(ls); return; }
      var ed = e.target.closest('[data-edit]');
      if (ed) { var es = mine.filter(function (x) { return x.id === ed.dataset.edit; })[0]; if (es) openPinForm(es); return; }
      var fb = e.target.closest('[data-fb],[data-fbr]');
      if (fb) {
        var id = fb.closest('[data-fbfor]').dataset.fbfor;
        var saved = fb.dataset.fb ? addFeedback(id, { verdict: fb.dataset.fb, result: null }) : addFeedback(id, { verdict: null, result: +fb.dataset.fbr });
        if (!saved) return;
        if (fb.dataset.fb === 'down') { loadSpots(); state.spot = null; }
        render(); return;
      }
      var t = e.target.closest('[data-d],[data-w],[data-s],[data-sp]'); if (!t || t.closest('.leaflet-container')) return;
      if (t.dataset.sp) cfg.species = t.dataset.sp;
      if (t.dataset.d != null) state.day = +t.dataset.d;
      if (t.dataset.w) { state.win = t.dataset.w; document.querySelectorAll('#win button').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.w === state.win); }); }
      if (t.dataset.s) {
        state.spot = t.dataset.s;
        var s = SPOTS.filter(function (x) { return x.id === state.spot; })[0];
        if (s && MAP) { var at = SHOWN[s.id] || s; MAP.panTo(centerFor([at.lat, at.lng])); return; } // moveend re-renders
      }
      render();
    });
    $('zone').addEventListener('change', function () {
      var z = zoneById[$('zone').value]; state.zone = z.id;
      if (MAP) MAP.setView(z.center, Math.max(MAP.getZoom(), 11)); else render();
    });
    $('addpin').addEventListener('click', function () { if (state.placing) setPlacing(false); else openWhere(); });
    $('pincancel').addEventListener('click', function () { setPlacing(false); });
    // Bottom panel on a phone (DJ, Dec 8): closed shows the handle and the day row only. A tap on the handle or a
    // swipe up on the closed panel opens it; a swipe down on the handle closes it. The closed height is handed to the
    // stylesheet (--sideh) so the map's bottom buttons sit on top of the panel, and the map is told its size changed.
    var side = $('side');
    function sideFit() {
      if (!side.classList.contains('open') && getComputedStyle(side).position === 'absolute') side.parentNode.style.setProperty('--sideh', side.offsetHeight + 'px');
      if (MAP) MAP.invalidateSize();
    }
    function sideSet(open) {
      side.classList.toggle('open', open);
      // An open layer menu would be half under the open panel: shut it (same as Leaflet's own collapse).
      var lm = open && document.querySelector('.leaflet-control-layers-expanded'); if (lm) lm.classList.remove('leaflet-control-layers-expanded');
      sideFit();
    }
    showCard = function () { if (!side.classList.contains('open') && getComputedStyle(side).position === 'absolute') sideSet(true); };
    $('grab').addEventListener('click', function () { sideSet(!side.classList.contains('open')); });
    var sy = null, sx = null, onGrab = false;
    side.addEventListener('touchstart', function (e) { sy = e.touches[0].clientY; sx = e.touches[0].clientX; onGrab = !!e.target.closest('#grab'); }, { passive: true });
    side.addEventListener('touchend', function (e) {
      if (sy == null) return; var dy = e.changedTouches[0].clientY - sy, dx = e.changedTouches[0].clientX - sx; sy = null;
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx) * 1.5) return; // a sideways swipe scrolls the day row
      if (dy < 0 && !side.classList.contains('open')) sideSet(true);
      else if (dy > 0 && onGrab && side.classList.contains('open')) sideSet(false);
    }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(sideFit).observe(side);
    sideFit();
    function saveBoat() { writeLS(LS.boat, { greenMph: cfg.boat.greenMph, amberMph: cfg.boat.amberMph }); rebuild(); render(); }
    $('g').addEventListener('change', function () { var v = +$('g').value; if (v > 0) { cfg.boat.greenMph = v; if (cfg.boat.amberMph < v) { cfg.boat.amberMph = v; $('a').value = v; } saveBoat(); } });
    $('a').addEventListener('change', function () { var v = +$('a').value; if (v > 0) { cfg.boat.amberMph = Math.max(v, cfg.boat.greenMph); $('a').value = cfg.boat.amberMph; saveBoat(); } });
    $('lcatches').addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-del]'); if (!b) return;
      if (b.dataset.armed !== '1') { b.dataset.armed = '1'; b.textContent = 'Delete?'; setTimeout(function () { b.dataset.armed = ''; b.textContent = '×'; }, 3000); return; }
      var id = b.dataset.del; log = log.filter(function (e) { return catchId(e) !== id; }); writeLS(LS.log, log); render();
    });
    $('lcsv').addEventListener('click', function () {
      var blob = new Blob([P.catchCsv(log, function (id) { var s = SPOTS.filter(function (x) { return x.id === id; })[0]; return s ? s.name : ''; })], { type: 'text/csv' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'catch-log.csv'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    $('export').addEventListener('click', function () {
      var ids = {}; mine.forEach(function (s) { ids[s.id] = true; });
      var all = (SPOTS_FILE.spots || []).filter(function (s) { return hasLL(s) && !ids[s.id]; }).concat(mine);
      var blob = new Blob([JSON.stringify({ _readme: 'Bay Planner spots and feedback exported ' + new Date().toISOString(), spots: all, feedback: feedback }, null, 1)], { type: 'application/json' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'spots.json'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    });
    $('import').addEventListener('change', function () {
      var file = $('import').files[0]; if (!file) return;
      file.text().then(function (t) {
        var j = JSON.parse(t), add = (j.spots || []).filter(hasLL);
        var ids = {}; add.forEach(function (s) { ids[s.id] = true; });
        if (!signedIn()) { add.forEach(function (sp) { hold({ kind: 'spot', spot: sp }); }); if (add.length) askSignIn('import'); return; }
        mine = mine.filter(function (s) { return !ids[s.id]; }).concat(add); writeLS(LS.mine, mine);
        if (j.feedback) { Object.keys(j.feedback).forEach(function (k) { feedback[k] = j.feedback[k]; }); writeLS(LS.fb, feedback); }
        loadSpots(); render();
        $('mycount').textContent += ' Imported ' + add.length + '.';
      }).catch(function (e) { $('mycount').textContent = 'Could not read that file: ' + e.message; });
    });
  }
})();
