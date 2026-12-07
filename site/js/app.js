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
  var PLAN_DAYS = 3; // days 4-7 are dimmed outlook
  var TOP_N = 10;    // suggestions drawn on the map (DJ, Dec 5: top 10 for the species, day and window)
  var LS = { fb: 'bayplanner.feedback.v1', log: 'bayplanner.log.v1', boat: 'bayplanner.boat.v2', mine: 'bayplanner.myspots.v1', base: 'bayplanner.base.v3', view: 'bayplanner.view.v1' };
  var WIN_LABEL = { dawn: '06-09', midday: '10-13', afternoon: '14-17', evening: '17-20' };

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
    cfg.species = (config.scoring && config.scoring.defaultSpecies) || 'trout';
    cfg.boat = Object.assign({}, cfg.boat, { greenMph: config.boat.greenMph, amberMph: config.boat.amberMph }, readLS(LS.boat, {}));
    RAMPS = data.ramps || [];
    state.zone = CONFIG.areas[0].id;
    loadSpots();
    if (data._error) {
      $('fatal').hidden = false;
      $('fatal').innerHTML = 'No forecast file yet (' + esc(data._error) + '). The hourly GitHub job writes <code>data/latest.json</code>; locally, run <code>node collector/collect.mjs</code>.';
    }
    rebuild();
    $('zone').innerHTML = CONFIG.areas.map(function (a) { return '<option value="' + a.id + '">' + esc(a.name) + '</option>'; }).join('');
    $('lsp').innerHTML = ORDER.map(function (k) { return '<option value="' + k + '">' + P.SPECIES[k].label + '</option>'; }).join('');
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
    $('acct').hidden = false;
    if (sb.google) { $('acctgoogle').href = S.googleUrl(); $('acctgoogle').dataset.on = '1'; }
    $('acctform').addEventListener('submit', function (e) {
      e.preventDefault(); var em = $('acctemail').value.trim(); if (!em) return;
      $('acctmsg').textContent = 'Sending...';
      S.sendLink(em).then(function () { $('acctmsg').textContent = 'Check ' + em + ' for a sign-in link. Open it on this device.'; })
        .catch(function (er) { $('acctmsg').textContent = 'Could not send the link: ' + er.message; });
    });
    $('acctsync').addEventListener('click', function () { S.sync(); });
    $('acctout').addEventListener('click', function () { S.signOut(); });
  }
  function acctStatus(st) {
    if (!$('acct')) return;
    var on = st.state !== 'off' && st.state !== 'signedout';
    $('acctform').hidden = on; $('acctsync').hidden = !on; $('acctout').hidden = !on;
    $('acctgoogle').hidden = on || $('acctgoogle').dataset.on !== '1';
    var who = st.email ? esc(st.email) : 'your account';
    $('acctmsg').innerHTML = st.state === 'signedout' ? (st.error ? esc(st.error) + ' ' : '') + 'Sign in to keep your spots, thumbs and results on every device. Without signing in, everything stays in this browser.'
      : st.state === 'syncing' ? 'Signed in as ' + who + '. Syncing...'
      : st.state === 'synced' ? 'Signed in as ' + who + '. Synced ' + esc(hhmm(st.at)) + (st.pushed ? ' (' + st.pushed + ' sent)' : '') + '.'
      : st.state === 'error' ? 'Signed in as ' + who + '. Not synced: ' + esc(st.error || 'unknown error') + '. Changes stay in this browser until it works.' : '';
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
    // Generated candidates (spec step 5): shown as suggestions; a thumbs-down hides one.
    var cands = (CANDS_FILE.candidates || []).filter(function (s) { return hasLL(s) && !ids[s.id] && verdictOf(s.id) !== 'down'; })
      .map(function (s) { return Object.assign({ origin: 'candidate', status: 'unverified' }, s, { source: 'candidate' }); });
    SPOTS = fileSpots.concat(mineSpots, cands).map(function (s) { s.area = zoneOf(s.lat, s.lng); s.passMi = passMiOf(s); var fb = fetchFor(s); if (fb) s.fetchByDir = fb; return s; });
    $('lspot').innerHTML = SPOTS.map(function (s) { return '<option value="' + esc(s.id) + '">' + esc(s.name) + '</option>'; }).join('') || '<option value="">No spots yet</option>';
    $('mycount').textContent = mine.length + ' spot' + (mine.length === 1 ? '' : 's') + ' saved in this browser; ' + fileSpots.length + ' in the shared file.';
  }

  function verdictOf(id) { var f = feedback[id]; if (!f) return null; for (var i = f.length - 1; i >= 0; i--) if (f[i].verdict) return f[i].verdict; return null; }
  function addFeedback(id, entry) {
    entry.at = new Date().toISOString(); entry.species = cfg.species; entry.day = DATA.startDate ? dayDate(state.day).date : null; entry.window = state.win;
    (feedback[id] = feedback[id] || []).push(entry); writeLS(LS.fb, feedback);
    var s = SPOTS.filter(function (x) { return x.id === id; })[0];
    if (s && entry.result != null) { log.push({ spotId: id, spotType: s.type, species: cfg.species === 'both' ? null : cfg.species, result: entry.result, at: entry.at }); writeLS(LS.log, log); }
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
      built[a.id] = d && d.hourly ? P.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] }, {
        boat: cfg.boat, fishingWindow: CONFIG.fishingWindow,
        startDate: DATA.startDate, center: a.center, utcOffsetH: off, zone: a.id, flounderRun: d.flounderRun || null
      }) : null;
    });
  }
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
  function fmtH(h) { var hh = Math.floor(h % 24), mm = Math.round((h % 1) * 60); if (mm === 60) { hh += 1; mm = 0; } return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm; }
  function tideTag(t, small) {
    if (!t) return '';
    var body = small ? t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft' : t.changes + ' tide changes &middot; ' + t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft range';
    return '<span class="tide-tag' + (t.fourTide ? ' four' : '') + '" title="Moving water = hours ' + CONFIG.fishingWindow[0] + ':00-' + CONFIG.fishingWindow[1] + ':59 more than 45 min from a turn. Range = largest high-to-low swing.">' +
      (t.fourTide ? '<b>4-tide day</b> ' : small ? t.changes + (t.changes === 1 ? ' change' : ' changes') + ' &middot; ' : '') + body + '</span>' +
      (t.northBlow ? '<span class="front-tag">North wind may drain the flats</span>' : '');
  }

  /* ---------- alerts: stale data, Esri fallback, Esri key expiry ---------- */
  var ESRI_FAILED = false, STALE_H = 2.5, KEY_WARN_DAYS = 30;
  function renderAlerts() {
    var out = [], m = CONFIG.map || {};
    var age = DATA.generatedAt ? (Date.now() - Date.parse(DATA.generatedAt)) / 3600000 : null;
    if (age != null && age > STALE_H) out.push('<b>Old data:</b> conditions were pulled ' + esc(hhmm(DATA.generatedAt)) + ', ' + (age < 48 ? Math.round(age) + ' hours' : Math.round(age / 24) + ' days') + ' ago' + (navigator.onLine === false ? ' (you are offline; this is the saved copy)' : ' (the hourly update has not landed)') + '. Wind, tide and front calls may be off.');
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
      '<span class="badge ' + s.boat + '">Boat: ' + boatWord[s.boat] + ' (avg ' + Math.round(s.windAvgMph) + ' mph)</span>';
  }

  function renderDays() {
    var b = built[state.zone];
    if (!b) { $('days').innerHTML = ''; $('daynote').textContent = ''; return; }
    var rain = (areaData(state.zone) || {}).rain || [];
    $('days').innerHTML = b.days.map(function (d, i) {
      var s = d.summary, m = dayDate(i), r = rain[i] || {};
      return '<button class="day' + (i >= PLAN_DAYS ? ' outlook' : '') + (s.tide && s.tide.fourTide ? ' fourtide' : '') + '" data-d="' + i + '" aria-pressed="' + (i === state.day) + '">' +
        '<span class="st ' + s.boat + '" title="Boat: ' + boatWord[s.boat] + '"></span>' +
        '<span class="d">' + m.label + ' <small>' + m.date + '</small></span>' +
        '<span class="w num">' + arrow(s.windFromDeg, 13) + Math.round(s.windAvgMph) + '-' + Math.round(s.windMaxMph) + ' ' + P.dirName(s.windFromDeg) + '</span>' +
        '<small class="num">' + Math.round(s.loF) + '/' + Math.round(s.hiF) + ' F' + (r.pct != null ? ' &middot; ' + r.pct + '%' : '') + '</small>' +
        (s.frontToday ? '<span class="front-tag">Front passes</span>' : '') + tideTag(s.tide, true) + '</button>';
    }).join('');
    $('daynote').textContent = 'Days 1-3 are the plan; 4-7 are dimmed outlook. Highlighted days have two highs and two lows.';
  }

  function renderSummary() {
    var c = cond(state.zone), b = built[state.zone], a = areaData(state.zone) || {}, z = zoneById[state.zone];
    if (!b) { $('summary').innerHTML = ''; return; }
    var s = b.days[state.day].summary;
    var turns = (a.tides || []).filter(function (e) { return e.h >= state.day * 24 && e.h < state.day * 24 + 24; })
      .map(function (e) { return (e.type === 'H' ? 'H ' : 'L ') + fmtH(e.h) + ' ' + e.ft.toFixed(1); }).join(' &middot; ');
    var t = a.sources && a.sources.tides;
    $('summary').innerHTML =
      (s.tide ? tideTag(s.tide, false) : '') + waterLevelLine(a) + riverLine(state.zone) + currentLine(state.zone) +
      (turns ? '<span class="notice num">Tides (' + esc(t ? t.stationName : '') + ', ft MLLW): ' + turns + '</span>' : '<span class="notice">Tide not loaded for this zone, so tide is left out of the score.</span>') +
      skyLine(z, c) + frontLine(a, b) + gigLine(a, z) + baitLine() +
      '<span class="notice">' + esc(P.SPECIES[cfg.species === 'both' ? ORDER[0] : cfg.species].caveat) + '</span>' +
      '<span class="notice">Go/stay: the <a href="https://forecast.weather.gov/shmrn.php?mz=' + z.marineZone.toLowerCase() + '" target="_blank" rel="noopener">NWS marine forecast ' + esc(z.marineZone) + '</a> wins over this page.</span>';
    $('water').value = c && c.waterF != null ? Math.round(c.waterF) : '';
    $('waterlbl').textContent = 'Water temp (F), ' + z.name;
  }

  // Measured water level vs the tide table at the nearest gauge. Shown for today only: the gap fades as the weather
  // that caused it changes (no fixed rule; treat anything past about 12-24 h as unknown).
  function waterLevelLine(a) {
    var w = a.waterLevel;
    if (!w) return state.day === 0 ? '<span class="notice">No live water-level gauge answered for this zone this run.</span>' : '';
    if (state.day !== 0) return '';
    var off = w.offsetFt, word = Math.abs(off) < 0.15 ? 'running close to the table' : 'running ' + Math.abs(off).toFixed(1) + ' ft ' + (off > 0 ? 'above' : 'below') + ' the table';
    return '<span class="wl ' + (off <= -0.3 ? 'low' : off >= 0.3 ? 'high' : '') + '"><b>Water level now:</b> ' + word + ' at ' + esc(w.stationName || w.station) + ' (' + w.observedFt.toFixed(1) + ' ft measured vs ' + w.predictedFt.toFixed(1) + ' ft predicted, ' + esc(String(w.t).slice(-5)) + '). Today\'s turns may come in ' + (off < 0 ? 'lower' : 'higher') + ' than listed.</span>';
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
    return '<span class="notice"><b>Gig night 20-23:</b> ' + (g.ok ? 'good, dark and calm' : 'poor') + ' (' + why.join(', ') + '). Flounder are easiest to see on dark, calm nights with the water not blown in.' +
      (function () { var d = new Date(dayMs(state.day)); return P.seasonNote('flounder', d.getUTCMonth() + 1, d.getUTCDate()) ? ' Closed season: none can be kept, so no gigging.' : ''; })() + '</span>';
  }
  function baitLine() {
    if (!DATA.startDate) return '';
    var d = new Date(dayMs(state.day)), notes = P.baitNote(d.getUTCMonth() + 1, d.getUTCDate(), state.zone);
    return notes.length ? '<span class="notice"><b>Bait:</b> ' + esc(notes.join(' ')) + '</span>' : '';
  }
  // Front check: the computed front (wind shift + temperature drop), the pressure jump behind it, and what the NWS forecasters wrote.
  function frontLine(a, b) {
    var day = state.day, out = '';
    var fs = b.fronts.filter(function (h) { return h >= day * 24 - 12 && h < day * 24 + 36; });
    var checks = P.frontChecks(a.hourly || [], fs);
    checks.forEach(function (k) {
      var d = Math.floor(k.h / 24), dd = dayDate(d);
      out += '<span class="front-tag">Front ~' + dd.label + ' ' + fmtH(k.h) + '</span><span class="notice">Computed from the wind shift and temperature drop. ' +
        (k.confirmed == null ? 'No pressure data to check it.' : k.confirmed ? 'Pressure jumps ' + (k.riseHpa * 0.02953).toFixed(2) + ' inHg behind it, which backs it up.' : 'Pressure only moves ' + (k.riseHpa * 0.02953).toFixed(2) + ' inHg, so it may be weak.') + '</span>';
    });
    var off = a.sources && a.sources.forecast && a.sources.forecast.office, afd = DATA.afd && off && DATA.afd[off];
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
    var bb = MAP.getBounds();
    var showC = !LAY.cands || MAP.hasLayer(LAY.cands);
    return SPOTS.filter(function (s) { return bb.contains([s.lat, s.lng]) && (showC || s.source !== 'candidate'); });
  }

  // Learning: trip-log results plus your verdicts on suggestions (thumbs up counts like a fish, thumbs down like nothing),
  // per spot type and species. typeBias turns that into a 0.85-1.15 multiplier.
  function learnLog() {
    var extra = [];
    Object.keys(feedback).forEach(function (id) {
      var s = SPOTS.filter(function (x) { return x.id === id; })[0] || (CANDS_FILE.candidates || []).filter(function (x) { return x.id === id; })[0];
      if (!s) return;
      feedback[id].forEach(function (e) { if (e.verdict) extra.push({ spotType: s.type, species: e.species === 'both' ? null : e.species, result: e.verdict === 'up' ? 1 : 0 }); });
    });
    return log.concat(extra);
  }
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
  function ranked() {
    var out = [], L = learnLog(); SHOWN = {};
    inView().forEach(function (s) {
      var c = cond(s.area); if (!c || c.waterF == null) return;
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
    out.forEach(function (r) { SHOWN[r.spot.id] = r.spot; });
    return out.sort(function (x, y) { return y.score - x.score; });
  }

  function renderSpots(list) {
    if (!SPOTS.length) {
      $('spots').innerHTML = '<p class="empty">No spots yet. Tap <b>+ Drop a spot</b>, then tap the map where you fish. Each spot is ranked for the day, time and species you pick, using the conditions of the zone it sits in.</p>';
      return;
    }
    if (!list.length) {
      var sp = cfg.species === 'both' ? null : P.SPECIES[cfg.species];
      $('spots').innerHTML = '<p class="empty">No spots in this map view' + (sp ? ' fit ' + esc(sp.label.toLowerCase()) + '. Suggested spots come from mapped reefs, grass, channel edges, drain mouths and passes' : '') + '. Zoom out, pan, or pick another species.</p>';
      return;
    }
    $('spots').innerHTML = list.slice(0, TOP_N).map(function (r, i) {
      var s = r.spot, open = s.id === state.spot;
      var why = (open ? r.why : r.why.slice(0, 1)).map(function (w) { return '<li class="' + (w.neg ? 'neg' : '') + '">' + esc(w.t) + '</li>'; }).join('') +
        r.warn.map(function (w) { return '<li class="warn">' + esc(w) + '</li>'; }).join('');
      var bars = Object.keys(r.parts).map(function (k) {
        var p = r.parts[k];
        return '<div class="bar' + (p.missing ? ' miss' : '') + '">' + P.FACTOR_LABELS[k] + (p.missing ? ' (no data)' : '') + '<div><b style="width:' + Math.round((p.value || 0) * 100) + '%"></b></div></div>';
      }).join('');
      var nr = nearestRamp(s);
      return '<button class="spot" data-s="' + esc(s.id) + '" aria-pressed="' + open + '">' +
        '<span class="rank ' + r.species + '">' + (i + 1) + '</span>' +
        '<span><h3>' + esc(s.name) + '</h3><span class="meta">' + (cfg.species === 'both' ? '<b>' + P.SPECIES[r.species].label + '</b> &middot; ' : '') + esc(zoneById[s.area].name) + ' &middot; ' + P.TYPE_LABEL[s.type] + ' &middot; ' + s.depthShallowFt + '-' + s.depthDeepFt + ' ft</span>' +
        (function () { var dt = new Date(dayMs(state.day)), sn = P.seasonNote(r.species, dt.getUTCMonth() + 1, dt.getUTCDate()); return sn ? '<br><span class="meta season-tag">' + esc(sn) + '</span>' : ''; })() +
        (s.source === 'candidate' && s.depthNote ? '<br><span class="meta depth-tag' + (s.depthMeasured ? ' measured' : '') + '">Depth ' + esc(s.depthNote) + (s.depthSurvey && s.depthSurvey.uncM != null ? ' (&plusmn;' + (s.depthSurvey.uncM * 3.28084).toFixed(1) + ' ft)' : '') + '</span>' : '') +
        (s.source === 'candidate' ? '<br><span class="meta cand-tag">Suggested, unverified' + (open && s.basis ? ': ' + esc(s.basis) : '') + '</span>' +
          (open && s.sources ? '<br><span class="meta">Sources: ' + s.sources.map(function (x) { return esc(x.layer) + (x.date ? ' (' + esc(x.date) + ')' : ''); }).join('; ') + '</span>' : '') : '') +
        (s.stations && s.stations.length > 1 ? '<br><span class="meta">Best side for this window: <b>' + esc(s.side || '') + ' edge</b> (' + s.stations.length + ' sides mapped; the pin moves when wind, water temp or front timing favors another side)</span>' : '') +
        (nr ? '<br><span class="meta">Nearest public ramp: ' + esc(nr.ramp.name) + ' (' + nr.miles.toFixed(1) + ' mi straight line)</span>' : '') +
        (s.source === 'mine' && !(s.species && s.species.length) ? '<br><span class="alt">Species not set. Open this spot and tap Edit spot and species.</span>' : '') +
        (r.fits && r.fits.length > 1 && !(s.source === 'mine' && !(s.species && s.species.length)) ? '<br><span class="alt">' + (s.species && s.species.length ? 'Also holds ' : 'Also fits ') + r.fits.filter(function (k) { return k !== r.species; }).map(function (k) { return P.SPECIES[k].label.toLowerCase(); }).join(', ') + '.</span>' : '') + '</span>' +
        '<span><div class="score">' + Math.round(r.score) + '</div><div class="conf">' + r.confidence + '</div></span>' +
        '<ul class="why">' + why + '</ul>' + (open ? '<div class="bars">' + bars + '</div>' + fbControls(s) : '') + '</button>';
    }).join('');
  }

  // Feedback on any suggestion: a quick verdict, or a result after fishing it. Results also feed the trip-log learning.
  function fbControls(s) {
    var v = verdictOf(s.id), n = (feedback[s.id] || []).filter(function (e) { return e.result != null; }).length;
    var b = function (attr, label, on) { return '<span role="button" tabindex="0" class="fb' + (on ? ' on' : '') + '" ' + attr + '>' + label + '</span>'; };
    return '<div class="fbrow" data-fbfor="' + esc(s.id) + '"><span class="label">Your call</span>' +
      b('data-fb="up"', '&#128077; Looks fishy', v === 'up') + b('data-fb="down"', '&#128078; Skip it', v === 'down') +
      '<span class="label">Fished it</span>' + b('data-fbr="0"', 'Nothing') + b('data-fbr="1"', 'Fish') + b('data-fbr="2"', 'Good day') +
      (n ? '<span class="notice">' + n + ' result' + (n === 1 ? '' : 's') + ' logged</span>' : '') +
      (s.source === 'mine' ? b('data-edit="' + esc(s.id) + '"', '&#9998; Edit spot and species') : '') + '</div>';
  }

  function renderPills() {
    var a = areaData(state.zone) || { sources: {}, problems: [] }, s = a.sources || {};
    var pills = [
      s.forecast ? ['ok', 'Wind, temp, sky, rain', 'NWS gridded forecast (' + s.forecast.office + '), issued ' + hhmm(s.forecast.issued) + '.'] : ['miss', 'Forecast', 'NWS forecast missing for this zone this run.'],
      s.tides ? ['ok', 'Tide predictions', 'NOAA CO-OPS high/low predictions (not measured water level), ' + (s.tides.stationName || s.tides.station) + (s.tides.miles != null ? ', ' + s.tides.miles + ' mi' : '') + (s.tides.pinned ? ', pinned' : ', nearest') + '.'] : ['miss', 'Tides', 'Not loaded. Tide is left out of the score.'],
      s.waterTemp ? ['ok', 'Water temp today', 'Live gauge ' + (s.waterTemp.stationName || s.waterTemp.station) + (s.waterTemp.miles != null ? ' (' + s.waterTemp.miles + ' mi)' : '') + ' read ' + s.waterTemp.f + ' F at ' + s.waterTemp.t + '.'] : ['miss', 'Water temp', 'No gauge reading. Enter it under Boat wind limits and water temp.'],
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
    $('stations').innerHTML = rows ? '<div class="tbl"><table><thead><tr><th>ID</th><th>Station</th><th>mi</th><th>Tides</th><th>Gauge</th><th>Used</th></tr></thead><tbody>' + rows + '</tbody></table></div><p class="notice">Pin a station for this zone with <code>tideStation</code> / <code>waterTempStation</code> in config.json.</p>' : '';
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
      fishedAt: when.toISOString(), at: new Date().toISOString(),
      result: P.catchResult(count)
    };
    var snap = conditionsAt(s, when, f.species); if (snap) e.conditions = snap;
    return e;
  }
  function conditionsAt(s, when, species) {
    if (!DATA.startDate || !built[s.area]) return null;
    var h = (when.getTime() - dayMs(0)) / 3600000 + utcOffsetH(); // hours since local midnight of the forecast start (offset is negative)
    if (!(h >= 0) || h >= built[s.area].days.length * 24) return null;
    var day = Math.floor(h / 24), hr = h - day * 24, win = null;
    Object.keys(P.WINDOWS).forEach(function (k) { var w = P.WINDOWS[k]; if (!win && hr >= w[0] && hr < w[1] + 1) win = k; });
    if (!win) return null;
    var c = built[s.area].days[day].windows[win], a = areaData(s.area) || {};
    var r = P.scoreSpot(Object.assign({}, s, { passMi: passMiOf(s) }), c, Object.assign({}, cfg, { species: species }), null);
    return {
      window: win, windMph: Math.round(c.windMph), windFromDeg: Math.round(c.windFromDeg), waterF: c.waterF != null ? Math.round(c.waterF * 10) / 10 : null,
      airF: Math.round(c.airF), cloudPct: Math.round(c.cloud * 100), tideStage: c.tideStage, tideRangeFt: c.tideRangeFt != null ? Math.round(c.tideRangeFt * 10) / 10 : null, pressureTrend: c.pressureTrend, frontPhase: c.phase,
      waterLevelOffsetFt: day === 0 && a.waterLevel ? a.waterLevel.offsetFt : null, score: Math.round(r.score), source: 'forecast run ' + (DATA.generatedAt || '')
    };
  }
  function renderLog() {
    var m = log.filter(function (e) { return cfg.species === 'both' || !e.species || e.species === cfg.species; });
    var hits = m.filter(function (e) { return e.result >= 1; }).length, fish = m.reduce(function (n, e) { return n + (e.count || 0); }, 0);
    $('lsum').textContent = m.length ? m.length + ' trips logged, ' + hits + ' with fish' + (fish ? ', ' + fish + ' fish' : '') + '.' : 'No trips logged yet. Rankings use the model alone.';
    var rows = log.slice().sort(function (a, b) { return String(b.fishedAt || b.at).localeCompare(String(a.fishedAt || a.at)); }).slice(0, 15);
    $('lcatches').innerHTML = rows.map(function (e) {
      var c = e.conditions, sp = P.SPECIES[e.species] ? P.SPECIES[e.species].label : (e.species || 'Any');
      var what = e.count != null ? (e.count ? e.count + ' ' + sp.toLowerCase() + (e.kept ? ' (' + e.kept + ' kept)' : '') + (e.biggestIn ? ', biggest ' + e.biggestIn + ' in' : '') : 'Skunked, ' + sp.toLowerCase())
        : sp + ', ' + ['nothing', 'fish', 'good day'][e.result || 0];
      return '<li><span class="num">' + esc(hhmm(e.fishedAt || e.at)) + '</span> ' + esc(e.spotName || e.spotId || '') + ': ' + esc(what) + (e.lure ? ' on ' + esc(e.lure) : '') +
        (c ? ' <span class="muted">(' + c.windMph + ' mph, ' + esc(c.tideStage || '') + ' tide' + (c.waterF != null ? ', ' + c.waterF + ' F' : '') + ', score ' + c.score + ')</span>' : '') +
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
  }

  /* ---------- Latest satellite (Sentinel-2), DISPLAY ONLY (DJ, Dec 5) ----------
   * data/satellite.json (collector/satellite.mjs) names the newest mostly-clear pass over the bays. The layer is locked
   * to that pass's scenes so everything shown is from the one labeled date; areas that pass missed stay see-through.
   * Nothing here feeds the spot finder or the score. Tiles are cross-origin, so the service worker never caches them. */
  function satDateLabel(d) { var p = d.split('-').map(Number); return new Date(Date.UTC(p[0], p[1] - 1, p[2])).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }); }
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

  function render() {
    renderAlerts(); renderSpecies(); renderTop(); renderDays(); renderSummary();
    var list = ranked();
    renderSpots(list); renderMap(list);
    renderPills(); renderStations(); renderLog();
  }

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
    var menu = {}; Object.keys(BASES).forEach(function (k) { if (k !== 'aerial') menu[BASES[k].name] = base[BASES[k].name]; });
    var ctrl = L.control.layers(menu, { 'Your spots': LAY.spots, 'Suggested spots': LAY.cands, 'Public ramps': LAY.ramps, 'NOAA stations': LAY.stations, 'Zone labels': LAY.zones }, { collapsed: true, position: 'topright' }).addTo(MAP);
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
        .bindPopup('<b>' + esc(r.name) + '</b>' + (r.note ? '<br>' + esc(r.note) : '') + (r.address ? '<br>' + esc(r.address) : '') + '<br><i>Public access (TPWD list). Confirm it is a usable ramp and open.</i>')
        .addTo(LAY.ramps);
    });

    var v = readLS(LS.view, null);
    if (v && v.c) MAP.setView(v.c, v.z);
    else MAP.fitBounds((CONFIG.region && CONFIG.region.bounds) || CONFIG.areas.map(function (a) { return a.center; }));
    followCenter();
    MAP.on('moveend', function () {
      var c = MAP.getCenter(); writeLS(LS.view, { c: [c.lat, c.lng], z: MAP.getZoom() });
      followCenter(); render();
    });
    MAP.on('click', function (e) { if (state.placing) openPinForm({ lat: e.latlng.lat, lng: e.latlng.lng }); });
  }

  // Conditions follow the zone nearest the map center.
  function followCenter() {
    if (!MAP) return;
    var c = MAP.getCenter();
    state.zone = zoneOf(c.lat, c.lng);
  }

  function renderMap(list) {
    if (!MAP) return;
    LAY.spots.clearLayers(); LAY.cands.clearLayers();
    var rank = {}; list.forEach(function (r, i) { rank[r.spot.id] = { i: i + 1, r: r }; });
    SPOTS.forEach(function (s) {
      var rk = rank[s.id], sp = rk ? rk.r.species : (cfg.species === 'both' ? ORDER[0] : cfg.species);
      // Suggestions: only the top TOP_N for this species, day and window are drawn (plus the one you opened).
      if (s.source === 'candidate' && s.id !== state.spot && (!rk || rk.i > TOP_N)) return;
      var isSel = s.id === state.spot;
      var html = '<span class="pin ' + sp + (s.source === 'candidate' ? ' cand' : '') + (rk && rk.i <= 3 ? ' top' : '') + (isSel ? ' sel' : '')+ '">' + (rk ? rk.i : '') + '</span>';
      var at = SHOWN[s.id] || s;
      var m = L.marker([at.lat, at.lng], { icon: L.divIcon({ className: 'spotpin', html: html, iconSize: [30, 30] }), zIndexOffset: isSel ? 1000 : rk ? 500 - rk.i : 0, opacity: rk ? 1 : 0.6 })
        .bindTooltip(esc(s.name) + (rk ? ' &middot; ' + Math.round(rk.r.score) : ''), { direction: 'top', offset: [0, -12] });
      m.on('click', function () {
        if (state.spot === s.id && s.source === 'mine') { openPinForm(s); return; }
        state.spot = s.id; render();
        var el = document.querySelector('.spot[data-s="' + s.id + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
      m.addTo(s.source === 'candidate' ? LAY.cands : LAY.spots);
    });
  }

  /* ---------- drop-a-pin spots ---------- */
  function setPlacing(on) {
    state.placing = on;
    $('pinhint').hidden = !on;
    $('addpin').textContent = on ? 'Cancel' : '+ Drop a spot';
    document.body.classList.toggle('placing', on);
  }
  function openPinForm(spot) {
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
    var sheet = document.createElement('div'); sheet.className = 'pinsheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-label', existing ? 'Edit spot' : 'New spot');
    var head = document.createElement('div'); head.className = 'pinhead'; head.innerHTML = '<b>' + (existing ? 'Edit spot' : 'New spot') + '</b><span class="muted num">' + spot.lat.toFixed(4) + ', ' + spot.lng.toFixed(4) + '</span>';
    sheet.appendChild(head); sheet.appendChild(form); document.body.appendChild(sheet);
    var mark = L.circleMarker([spot.lat, spot.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#0e7c86', fillOpacity: 1 }).addTo(MAP);
    if (OPEN_SHEET) OPEN_SHEET.close();
    var pop = OPEN_SHEET = { close: function () { sheet.remove(); MAP.removeLayer(mark); if (OPEN_SHEET === pop) OPEN_SHEET = null; } };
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
      mine = mine.filter(function (x) { return x.id !== s.id; }).concat([s]);
      writeLS(LS.mine, mine); pop.close();
      loadSpots(); state.spot = s.id; render();
    });
    form.querySelector('[data-cancel]').addEventListener('click', function () { pop.close(); });
    form.querySelector('[data-delete]').addEventListener('click', function () {
      mine = mine.filter(function (x) { return x.id !== spot.id; }); writeLS(LS.mine, mine); pop.close(); loadSpots(); state.spot = null; render();
    });
  }

  /* ---------- events ---------- */
  function bind() {
    document.addEventListener('click', function (e) {
      var ed = e.target.closest('[data-edit]');
      if (ed) { var es = mine.filter(function (x) { return x.id === ed.dataset.edit; })[0]; if (es) openPinForm(es); return; }
      var fb = e.target.closest('[data-fb],[data-fbr]');
      if (fb) {
        var id = fb.closest('[data-fbfor]').dataset.fbfor;
        if (fb.dataset.fb) addFeedback(id, { verdict: fb.dataset.fb, result: null });
        else addFeedback(id, { verdict: null, result: +fb.dataset.fbr });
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
        if (s && MAP) { var at = SHOWN[s.id] || s; MAP.panTo([at.lat, at.lng]); return; } // moveend re-renders
      }
      render();
    });
    $('zone').addEventListener('change', function () {
      var z = zoneById[$('zone').value]; state.zone = z.id;
      if (MAP) MAP.setView(z.center, Math.max(MAP.getZoom(), 11)); else render();
    });
    $('addpin').addEventListener('click', function () { setPlacing(!state.placing); });
    $('pincancel').addEventListener('click', function () { setPlacing(false); });
    $('grab').addEventListener('click', function () { $('side').classList.toggle('open'); });
    $('water').addEventListener('change', function () {
      var v = +$('water').value; if (!(v >= 40 && v <= 90)) return;
      var d = areaData(state.zone); if (!d) return;
      if (!d.waterF) d.waterF = new Array(7).fill(v);
      d.waterF[state.day] = v; rebuild(); render();
    });
    function saveBoat() { writeLS(LS.boat, { greenMph: cfg.boat.greenMph, amberMph: cfg.boat.amberMph }); rebuild(); render(); }
    $('g').addEventListener('change', function () { var v = +$('g').value; if (v > 0) { cfg.boat.greenMph = v; if (cfg.boat.amberMph < v) { cfg.boat.amberMph = v; $('a').value = v; } saveBoat(); } });
    $('a').addEventListener('change', function () { var v = +$('a').value; if (v > 0) { cfg.boat.amberMph = Math.max(v, cfg.boat.greenMph); $('a').value = cfg.boat.amberMph; saveBoat(); } });
    $('ladd').addEventListener('click', function () {
      var s = SPOTS.filter(function (x) { return x.id === $('lspot').value; })[0]; if (!s) return;
      var e = catchEntry(s, {
        species: $('lsp').value, when: $('lwhen').value, count: $('lcount').value, kept: $('lkept').value,
        biggestIn: $('lbig').value, lure: $('llure').value, notes: $('lnote').value
      });
      log.push(e); writeLS(LS.log, log);
      $('llure').value = ''; $('lnote').value = ''; $('lcount').value = 0; $('lkept').value = 0; $('lbig').value = ''; $('lwhen').value = '';
      render();
    });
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
        mine = mine.filter(function (s) { return !ids[s.id]; }).concat(add); writeLS(LS.mine, mine);
        if (j.feedback) { Object.keys(j.feedback).forEach(function (k) { feedback[k] = j.feedback[k]; }); writeLS(LS.fb, feedback); }
        loadSpots(); render();
        $('mycount').textContent += ' Imported ' + add.length + '.';
      }).catch(function (e) { $('mycount').textContent = 'Could not read that file: ' + e.message; });
    });
  }
})();
