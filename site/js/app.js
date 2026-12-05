/* Bay Spot Planner page. Reads config.json, data/spots.json and data/latest.json (written by the collector). */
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
  var SPC = { redfish: 'red', trout: 'yellow', flounder: 'green', drum: 'violet', sheepshead: 'orange' };
  var boatWord = { go: 'Good to run', caution: 'Rough, be careful', stay: 'Too windy, stay home' };
  var PLAN_DAYS = 3; // days 4-7 are dimmed outlook
  var LS = { log: 'bayplanner.log.v1', boat: 'bayplanner.boat.v2' };

  var CONFIG, SPOTS, LAUNCHES, DATA, cfg, built = {}, areaName = {}, areaCfg = {};
  var state = { day: 0, win: 'dawn', area: null, spot: null };
  var log = readLS(LS.log, []);

  function readLS(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function getJSON(url) { return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(url + ': HTTP ' + r.status); return r.json(); }); }

  Promise.all([getJSON('config.json'), getJSON('data/spots.json'), getJSON('data/latest.json').catch(function (e) { return { _error: e.message }; })])
    .then(function (r) { init(r[0], r[1], r[2]); })
    .catch(function (e) { $('fatal').hidden = false; $('fatal').textContent = 'Could not load the planner: ' + e.message; });

  function init(config, spots, data) {
    CONFIG = config; DATA = data;
    LAUNCHES = {}; spots.launches.forEach(function (l) { LAUNCHES[l.id] = l; });
    SPOTS = spots.spots.map(function (s) {
      var l = LAUNCHES[s.launch.id] || { name: s.launch.id };
      return Object.assign({}, s, { launch: { id: s.launch.id, name: l.name, miles: s.launch.miles } });
    });
    config.areas.forEach(function (a) { areaName[a.id] = a.name; areaCfg[a.id] = a; });
    cfg = JSON.parse(JSON.stringify(P.DEFAULT_CONFIG));
    cfg.boat = Object.assign({}, cfg.boat, { greenMph: config.boat.greenMph, amberMph: config.boat.amberMph }, readLS(LS.boat, {}));
    state.area = config.areas[0].id;

    if (data._error) {
      $('fatal').hidden = false;
      $('fatal').innerHTML = 'No forecast file yet (' + esc(data._error) + '). The hourly GitHub job writes <code>data/latest.json</code>; locally, run <code>node collector/collect.mjs</code>.';
    }
    config.areas.forEach(function (a) {
      var d = data.areas && data.areas[a.id];
      if (d && d.hourly) built[a.id] = P.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] }, { boat: cfg.boat, fishingWindow: config.fishingWindow });
    });

    $('area').innerHTML = config.areas.map(function (a) { return '<option value="' + a.id + '">' + esc(a.name) + '</option>'; }).join('') + '<option value="all">All areas</option>';
    $('lspot').innerHTML = SPOTS.map(function (s) { return '<option value="' + s.id + '">' + esc(areaName[s.area] + ': ' + s.name) + '</option>'; }).join('');
    $('lsp').innerHTML = P.SPECIES_LIST.map(function (k) { return '<option value="' + k + '">' + P.SPECIES[k].label + '</option>'; }).join('');
    $('sleg').innerHTML = P.SPECIES_LIST.map(function (k) { return '<span><i class="dot ' + k + '"></i>' + SPC[k].charAt(0).toUpperCase() + SPC[k].slice(1) + ' = ' + P.SPECIES[k].label.toLowerCase() + '</span>'; }).join('');
    $('g').value = cfg.boat.greenMph; $('a').value = cfg.boat.amberMph;
    renderPlaceholders();
    bind();
    initMap();
    render();
  }

  /* ---------- helpers ---------- */
  function condArea() { return state.area === 'all' ? CONFIG.areas[0].id : state.area; }
  function areaData(id) { return DATA.areas && DATA.areas[id]; }
  function dayDate(i) {
    var p = DATA.startDate.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + i));
    return { label: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()], date: (d.getUTCMonth() + 1) + '/' + d.getUTCDate() };
  }
  function arrow(deg, size) { // points where the wind is going
    return '<svg width="' + size + '" height="' + size + '" viewBox="-10 -10 20 20" aria-hidden="true" style="flex:none"><g transform="rotate(' + ((deg + 180) % 360) + ')"><path d="M0 -8 L5 6 L0 3 L-5 6 Z" fill="currentColor"/></g></svg>';
  }
  function hhmm(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { timeZone: CONFIG.timeZone, weekday: 'short', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }); }
  function fmtH(h) { var hh = Math.floor(h % 24), mm = Math.round((h % 1) * 60); if (mm === 60) { hh += 1; mm = 0; } return (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm; }
  function tideTag(t, small) {
    if (!t) return '';
    var head = t.changes + ' tide changes';
    var txt = head + ' &middot; ' + t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft range';
    return '<span class="tide-tag' + (t.fourTide ? ' four' : '') + '" title="' + (t.fourTide ? 'Two highs and two lows today: more moving water. ' : '') + 'Moving water = hours ' + CONFIG.fishingWindow[0] + ':00-' + CONFIG.fishingWindow[1] + ':59 more than 45 min from a turn. Range = largest high-to-low swing.">' +
      (t.fourTide ? '<b>4-tide day</b> ' : small ? t.changes + (t.changes === 1 ? ' change' : ' changes') + ' &middot; ' : '') + (small ? t.movingHrs + ' h moving &middot; ' + t.rangeFt.toFixed(1) + ' ft' : txt) + '</span>' +
      (t.northBlow ? '<span class="front-tag">North wind may drain the flats</span>' : '');
  }

  /* ---------- render ---------- */
  function renderPlaceholders() {
    var items = [];
    if (CONFIG.boat.placeholder) items.push('Boat wind limits (' + CONFIG.boat.greenMph + ' / ' + CONFIG.boat.amberMph + ' mph)');
    if (LAUNCHES && Object.keys(LAUNCHES).some(function (k) { return LAUNCHES[k].placeholder; })) items.push('Launches (4 samples)');
    if (SPOTS.some(function (s) { return s.sample; })) items.push('Spots (16 invented samples)');
    var auto = CONFIG.areas.filter(function (a) { return !a.tideStation || !a.waterTempStation; }).map(function (a) { return a.name; });
    if (auto.length) items.push('Tide and water-temp stations auto-picked by distance for ' + auto.join(', '));
    items.push('Species rules and depth targets not yet reviewed by DJ');
    $('placeholders').innerHTML = '<b>Placeholders in use:</b> ' + items.map(esc).join('; ') + '. See the README for how to set them.';
  }

  function renderPills() {
    var a = areaData(condArea()) || { sources: {}, problems: ['No data for this area'] };
    var s = a.sources || {};
    var pills = [];
    pills.push(s.forecast ? ['ok', 'Wind, temp, sky, rain', 'NWS gridded forecast (' + s.forecast.office + '), issued ' + hhmm(s.forecast.issued) + '. Hours past the end of the NWS grid repeat its last value.'] : ['miss', 'Forecast', 'NWS forecast missing for this area this run.']);
    pills.push(s.tides ? ['ok', 'Tides', 'NOAA CO-OPS high/low predictions, ' + (s.tides.stationName || s.tides.station) + (s.tides.miles != null ? ', ' + s.tides.miles + ' mi' : '') + (s.tides.subordinate ? ' (subordinate station)' : '') + (s.tides.pinned ? ', DJ pick' : ', auto-picked nearest') + '. Wind-driven offset not modeled yet.'] : ['miss', 'Tides', 'Not loaded. Tide is left out of every score.']);
    pills.push(s.waterTemp ? ['est', 'Water temp', 'Gauge ' + (s.waterTemp.stationName || s.waterTemp.station) + (s.waterTemp.miles != null ? ' (' + s.waterTemp.miles + ' mi)' : '') + ' read ' + s.waterTemp.f + ' F at ' + s.waterTemp.t + '. Today is measured; later days are an estimate from the air trend.'] : ['miss', 'Water temp', 'No gauge reading. Enter it in the box.']);
    pills.push(['miss', 'Pressure', 'Not in the NWS gridded data. Trend reads steady; not used.']);
    pills.push(['est', 'Front timing', 'Derived from the forecast wind shift and temperature drop.']);
    pills.push(['sample', 'Spots and launches', 'Invented samples until DJ loads real ones.']);
    var label = { ok: 'Real', part: 'Partly assumed', est: 'Estimate', miss: 'Missing', sample: 'Sample' };
    $('pills').innerHTML = pills.map(function (p) { return '<span class="pill ' + p[0] + '" title="' + esc(p[2]) + '"><i></i>' + p[1] + ': ' + label[p[0]] + '</span>'; }).join('') +
      '<details class="src" style="flex-basis:100%;margin-top:4px"><summary>What each of these means</summary><ul>' +
      pills.map(function (p) { return '<li><b>' + p[1] + '.</b> ' + esc(p[2]) + '</li>'; }).join('') +
      (a.problems && a.problems.length ? '<li class="warnline"><b>Problems this run:</b> ' + esc(a.problems.join(' | ')) + '</li>' : '') + '</ul></details>';
    var age = (Date.now() - Date.parse(DATA.generatedAt)) / 3600000;
    $('asof').innerHTML = 'Data pulled ' + esc(hhmm(DATA.generatedAt)) + (age > 3 ? ' <b class="stale">(' + Math.round(age) + ' h old: the hourly job may have missed runs)</b>' : '') + '. ' + CONFIG.areas.map(function (x) { return esc(x.name); }).join(', ') + '.';
  }

  function renderDays() {
    var b = built[condArea()];
    if (!b) { $('days').innerHTML = '<p class="notice">No forecast for ' + esc(areaName[condArea()]) + ' this run.</p>'; return; }
    var rain = (areaData(condArea()) || {}).rain || [];
    $('days').innerHTML = b.days.map(function (d, i) {
      var s = d.summary, m = dayDate(i), r = rain[i] || {};
      return '<button class="day' + (i >= PLAN_DAYS ? ' outlook' : '') + (s.tide && s.tide.fourTide ? ' fourtide' : '') + '" data-d="' + i + '" aria-pressed="' + (i === state.day) + '">' +
        '<span class="st ' + s.boat + '" title="Boat: ' + boatWord[s.boat] + '"></span>' +
        '<span class="d">' + m.label + ' <small>' + m.date + '</small></span>' +
        '<span class="w num">' + arrow(s.windFromDeg, 14) + Math.round(s.windAvgMph) + '-' + Math.round(s.windMaxMph) + ' mph ' + P.dirName(s.windFromDeg) + '</span>' +
        '<small class="num">' + Math.round(s.loF) + '/' + Math.round(s.hiF) + ' F</small>' +
        (r.pct != null ? '<small class="num">Rain ' + r.pct + '%' + (r.inches ? ' ' + r.inches + '"' : '') + '</small>' : '') +
        (s.frontToday ? '<span class="front-tag">Front passes</span>' : '') +
        tideTag(s.tide, true) + '</button>';
    }).join('');
    $('daynote').textContent = (state.area === 'all' ? 'Day strip shows ' + areaName[condArea()] + '. ' : '') + 'Days 1-3 are the plan; days 4-7 are dimmed outlook (tides still hold up that far). Highlighted days have two highs and two lows.';
  }

  function cond(areaId) { var b = built[areaId]; return b ? b.days[state.day].windows[state.win] : null; }

  function renderSummary() {
    var id = condArea(), b = built[id];
    if (!b) { $('summary').innerHTML = ''; return; }
    var d = b.days[state.day], c = cond(id), s = d.summary, a = areaData(id) || {}, ac = areaCfg[id];
    var phase = { pre: 'Ahead of the front', post: 'Right after the front', warming: 'Warming after the front', stable: 'Stable pattern' }[c.phase];
    var tideTxt = c.tideStage === 'unknown' ? '<span class="notice">Tide not loaded, so tide is left out of the score.</span>' : '<span>Tide this window: ' + c.tideStage + '</span>';
    var turns = (a.tides || []).filter(function (e) { return e.h >= state.day * 24 && e.h < state.day * 24 + 24; })
      .map(function (e) { return (e.type === 'H' ? 'High ' : 'Low ') + fmtH(e.h) + ' ' + e.ft.toFixed(1) + ' ft'; }).join(', ');
    var mz = ac.marineZone ? '<a href="https://forecast.weather.gov/shmrn.php?mz=' + ac.marineZone.toLowerCase() + '" target="_blank" rel="noopener">NWS marine forecast ' + esc(ac.marineZone) + '</a>' : '';
    $('summary').innerHTML =
      '<span class="badge ' + s.boat + '">Boat: ' + boatWord[s.boat] + ' (avg ' + Math.round(s.windAvgMph) + ' mph, peak hour ' + Math.round(s.windMaxMph) + ')</span>' +
      '<span class="num">Wind this window ' + Math.round(c.windMph) + ' mph from ' + P.dirName(c.windFromDeg) + '</span>' +
      '<span>' + phase + '</span>' + tideTxt +
      (s.tide ? '<span>' + tideTag(s.tide, false) + '</span>' : '') +
      (turns ? '<span class="notice num" style="flex-basis:100%">Tides ' + esc(areaName[id]) + ': ' + turns + ' (MLLW)</span>' : '') +
      '<span class="notice" style="flex-basis:100%">Go/stay: the ' + mz + ' wins over this page when they disagree.</span>' +
      (cfg.species !== 'both' ? '<span class="notice" style="flex-basis:100%"><b>' + P.SPECIES[cfg.species].label + ':</b> ' + P.SPECIES[cfg.species].caveat + '</span>' : '');
    var wf = c.waterF;
    $('water').value = wf == null ? '' : Math.round(wf);
    $('waterlbl').textContent = 'Water temp (F)' + (wf == null ? ': missing' : state.day === 0 ? ': gauge' : ': estimate');
  }

  function ranked() {
    var areas = state.area === 'all' ? CONFIG.areas.map(function (a) { return a.id; }) : [state.area];
    var all = [];
    areas.forEach(function (id) {
      var c = cond(id); if (!c || c.waterF == null) return;
      SPOTS.filter(function (s) { return s.area === id; }).forEach(function (s) {
        if (cfg.species === 'both') {
          var two = P.SPECIES_LIST.map(function (k) {
            var r = P.scoreSpot(s, c, Object.assign({}, cfg, { species: k }), P.typeBias(log, k)); r.species = k; return r;
          }).sort(function (x, y) { return y.score - x.score; });
          two[0].other = two[1]; two[0].close = two[0].score - two[1].score < 3;
          all.push(two[0]);
        } else {
          var r = P.scoreSpot(s, c, cfg, P.typeBias(log, cfg.species)); r.species = cfg.species; all.push(r);
        }
      });
    });
    return all.sort(function (x, y) { return y.score - x.score; });
  }

  function renderSpots(list) {
    var top = list.slice(0, 6);
    if (!top.length) {
      var c = cond(condArea());
      $('spots').innerHTML = '<p class="panel notice">' + (c && c.waterF == null ? 'Water temperature is missing for this area. Enter a gauge reading above to rank spots.' : 'No forecast for this area, so nothing is ranked.') + '</p>';
      return top;
    }
    if (!state.spot || !top.some(function (x) { return x.spot.id === state.spot; })) state.spot = top[0].spot.id;
    $('spots').innerHTML = top.map(function (r, i) {
      var s = r.spot, open = s.id === state.spot;
      // Compact cards: only the selected spot shows every reason and the factor bars.
      var whyList = open ? r.why : r.why.slice(0, 1);
      var why = whyList.map(function (w) { return '<li class="' + (w.neg ? 'neg' : '') + '">' + esc(w.t) + '</li>'; }).join('') +
        r.warn.map(function (w) { return '<li class="warn">' + esc(w) + '</li>'; }).join('');
      var bars = !open ? '' : Object.keys(r.parts).map(function (k) {
        var p = r.parts[k];
        return '<div class="bar' + (p.missing ? ' miss' : '') + '">' + P.FACTOR_LABELS[k] + (p.missing ? ' (no data)' : '') + '<div><b style="width:' + Math.round((p.value || 0) * 100) + '%"></b></div></div>';
      }).join('');
      return '<button class="spot" data-s="' + s.id + '" aria-pressed="' + (s.id === state.spot) + '">' +
        '<span class="rank ' + r.species + '">' + (i + 1) + '</span>' +
        '<span><h3>' + esc(s.name) + (s.sample ? ' <small class="samp">sample</small>' : '') + '</h3><span class="meta">' + (cfg.species === 'both' ? '<b>' + P.SPECIES[r.species].label + '</b> &middot; ' : '') + esc(areaName[s.area]) + ' &middot; ' + P.TYPE_LABEL[s.type] + ' &middot; ' + s.depthShallowFt + '-' + s.depthDeepFt + ' ft &middot; ' + s.launch.miles + ' mi run &middot; survey ' + s.vintage + '</span>' +
        (r.close ? '<br><span class="alt">Nearly as good for ' + P.SPECIES[r.other.species].label.toLowerCase() + '.</span>' : '') + '</span>' +
        '<span><div class="score">' + Math.round(r.score) + '</div><div class="conf">' + r.confidence + ' confidence</div></span>' +
        '<ul class="why">' + why + '</ul>' + (open ? '<div class="bars">' + bars + '</div>' : '<span class="more">Tap for all reasons and factors</span>') + '</button>';
    }).join('');
    return top;
  }

  /* ---------- Map (Leaflet; USGS aerial or NOAA chart base) ---------- */
  var MAP = null, LAY = {}, mapArea = null;
  var BASES = {
    aerial: { name: 'Aerial (USGS NAIP)', url: 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}', opts: { maxNativeZoom: 16, maxZoom: 18, attribution: 'Imagery: <a href="https://www.usgs.gov/programs/national-geospatial-program/national-map" target="_blank" rel="noopener">USGS The National Map</a> (USDA NAIP)' } },
    chart: { name: 'NOAA nautical chart', url: 'https://gis.charttools.noaa.gov/arcgis/rest/services/MarineChart_Services/NOAACharts/MapServer/WMTS/tile/1.0.0/MarineChart_Services_NOAACharts/default/GoogleMapsCompatible/{z}/{y}/{x}.png', opts: { maxNativeZoom: 17, maxZoom: 18, attribution: 'Chart: <a href="https://nauticalcharts.noaa.gov/data/gis-data-and-services.html" target="_blank" rel="noopener">NOAA Office of Coast Survey</a>. Not for navigation.' } }
  };
  function hasLL(o) { return o && isFinite(o.lat) && isFinite(o.lng); }

  function initMap() {
    if (MAP || !window.L) { if (!window.L) $('map').innerHTML = '<p class="notice">Map library did not load.</p>'; return; }
    MAP = L.map('map', { zoomControl: true, tap: true, scrollWheelZoom: false });
    var base = {};
    // Esri World Imagery only when DJ adds an ArcGIS Location Platform key (restrict it to this site's URL; it is visible in the page).
    if (CONFIG.map && CONFIG.map.esriApiKey) BASES.esri = { name: 'Aerial (Esri World Imagery)', url: 'https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/arcgis/imagery/static/tile/{z}/{y}/{x}?token=' + encodeURIComponent(CONFIG.map.esriApiKey), opts: { maxZoom: 19, attribution: 'Imagery: <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics' } };
    Object.keys(BASES).forEach(function (k) { base[BASES[k].name] = L.tileLayer(BASES[k].url, BASES[k].opts); });
    var pick = readLS('bayplanner.base.v1', (CONFIG.map && CONFIG.map.defaultBase) || 'aerial');
    base[(BASES[pick] || BASES.aerial).name].addTo(MAP);
    MAP.on('baselayerchange', function (e) { Object.keys(BASES).forEach(function (k) { if (BASES[k].name === e.name) writeLS('bayplanner.base.v1', k); }); });
    LAY.areas = L.layerGroup().addTo(MAP);
    LAY.stations = L.layerGroup().addTo(MAP);
    LAY.launches = L.layerGroup().addTo(MAP);
    LAY.spots = L.layerGroup().addTo(MAP);
    L.control.layers(base, { 'Spots': LAY.spots, 'Launches': LAY.launches, 'NOAA stations': LAY.stations, 'Area labels': LAY.areas }, { collapsed: true }).addTo(MAP);
    L.control.scale({ imperial: true, metric: false }).addTo(MAP);
    var Wind = L.Control.extend({ options: { position: 'topright' }, onAdd: function () { var d = L.DomUtil.create('div', 'windctl'); d.id = 'windctl'; return d; } });
    MAP.addControl(new Wind());

    // Area labels (click to pick that area)
    CONFIG.areas.forEach(function (a) {
      var m = L.marker(a.center, { icon: L.divIcon({ className: 'arealbl', html: '<span>' + esc(a.name) + '</span>', iconSize: null }) , keyboard: false });
      m.on('click', function () { state.area = a.id; $('area').value = a.id; state.spot = null; render(); });
      m.addTo(LAY.areas);
    });
    // NOAA stations (deduped across areas); used ones are filled
    var seen = {};
    CONFIG.areas.forEach(function (ac) {
      var a = areaData(ac.id); if (!a) return;
      (a.nearbyStations || []).forEach(function (s) {
        if (seen[s.id] || !isFinite(s.lat)) return;
        var usedT = Object.keys(DATA.areas).some(function (k) { var t = DATA.areas[k].sources.tides; return t && t.station === s.id; });
        var wt = null; Object.keys(DATA.areas).forEach(function (k) { var w = DATA.areas[k].sources.waterTemp; if (w && w.station === s.id) wt = w; });
        if (!usedT && !wt && !s.tidePredictions && !s.waterLevel) return;
        seen[s.id] = true;
        var used = usedT || wt;
        var what = [s.tidePredictions ? 'tide predictions' + (s.subordinate ? ' (subordinate)' : '') : '', s.waterLevel ? 'water level gauge' : '', s.waterTempListed ? 'water temp' : ''].filter(Boolean).join(', ');
        var pop = '<b>' + esc(s.name) + '</b><br>NOAA ' + esc(s.id) + '<br>' + esc(what) +
          (wt ? '<br>Water ' + wt.f + ' F at ' + esc(wt.t) : '') + (used ? '<br><i>Used now for ' + [usedT ? 'tides' : '', wt ? 'water temp' : ''].filter(Boolean).join(' and ') + '</i>' : '') +
          '<br><a href="https://tidesandcurrents.noaa.gov/stationhome.html?id=' + encodeURIComponent(s.id) + '" target="_blank" rel="noopener">Station page</a>';
        L.circleMarker([s.lat, s.lng], { radius: used ? 7 : 5, weight: 2, color: '#ffffff', fillColor: used ? '#0e7c86' : '#5b6f78', fillOpacity: used ? 1 : 0.8 })
          .bindPopup(pop).bindTooltip(esc(s.name), { direction: 'top' }).addTo(LAY.stations);
      });
    });
    // Launches with coordinates
    Object.keys(LAUNCHES).forEach(function (k) {
      var l = LAUNCHES[k]; if (!hasLL(l)) return;
      L.marker([l.lat, l.lng], { icon: L.divIcon({ className: 'launchpin', html: '<span>&#9650;</span>', iconSize: [18, 18] }) })
        .bindTooltip(esc(l.name), { direction: 'top' }).addTo(LAY.launches);
    });
    fitArea(true);
  }

  function fitArea(force) {
    if (!MAP) return;
    var id = state.area;
    if (!force && id === mapArea) return;
    mapArea = id;
    var pts = (id === 'all' ? CONFIG.areas : CONFIG.areas.filter(function (a) { return a.id === id; })).map(function (a) { return a.center; });
    SPOTS.forEach(function (s) { if (hasLL(s) && (id === 'all' || s.area === id)) pts.push([s.lat, s.lng]); });
    if (pts.length === 1) MAP.setView(pts[0], 12); else MAP.fitBounds(L.latLngBounds(pts).pad(0.25));
  }

  function renderMap(list) {
    if (!MAP) return;
    fitArea(false);
    var c = cond(condArea());
    var wc = document.getElementById('windctl');
    if (wc) wc.innerHTML = c ? '<span class="num">' + arrow(c.windFromDeg, 18) + ' ' + Math.round(c.windMph) + ' mph ' + P.dirName(c.windFromDeg) + '</span><small>' + { dawn: '06-09', midday: '10-13', afternoon: '14-17' }[state.win] + '</small>' : '';
    LAY.spots.clearLayers();
    var rank = {}; list.forEach(function (r, i) { rank[r.spot.id] = { i: i + 1, r: r }; });
    var placed = 0, sel = null;
    SPOTS.forEach(function (s) {
      if (!hasLL(s) || (state.area !== 'all' && s.area !== state.area)) return;
      placed++;
      var rk = rank[s.id], sp = rk ? rk.r.species : cfg.species === 'both' ? 'redfish' : cfg.species;
      var isSel = s.id === state.spot;
      var ring = rk && rk.r.close ? ' ring-' + rk.r.other.species : '';
      var html = '<span class="pin ' + sp + (rk && rk.i <= 3 ? ' top' : '') + (isSel ? ' sel' : '') + ring + '">' + (rk ? rk.i : '') + '</span>';
      var m = L.marker([s.lat, s.lng], { icon: L.divIcon({ className: 'spotpin', html: html, iconSize: [30, 30] }), zIndexOffset: isSel ? 1000 : rk ? 500 - rk.i : 0, opacity: rk ? 1 : 0.5 })
        .bindTooltip(esc(s.name) + (rk ? ' &middot; ' + Math.round(rk.r.score) : ''), { direction: 'top', offset: [0, -12] });
      m.on('click', function () { state.spot = s.id; render(); var el = document.querySelector('.spot[data-s="' + s.id + '"]'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); });
      m.addTo(LAY.spots);
      if (isSel) sel = [s.lat, s.lng];
    });
    if (sel && state.panTo) { MAP.panTo(sel); state.panTo = false; }
    var missing = SPOTS.filter(function (s) { return !hasLL(s) && (state.area === 'all' || s.area === state.area); }).length;
    $('mapnote').textContent = missing ? missing + ' spot' + (missing === 1 ? ' has' : 's have') + ' no coordinates yet (the samples are invented), so ' + (placed ? 'only ' + placed + ' are' : 'none are') + ' on the map. Real spots and launches go in data/spots.json with lat/lng.' : '';
  }

  function renderStations() {
    $('stations').innerHTML = CONFIG.areas.map(function (ac) {
      var a = areaData(ac.id); if (!a) return '';
      var rows = (a.nearbyStations || []).slice(0, 12).map(function (s) {
        var used = [];
        if (a.sources.tides && a.sources.tides.station === s.id) used.push('tides');
        if (a.sources.waterTemp && a.sources.waterTemp.station === s.id) used.push('water temp');
        return '<tr><td class="mono">' + esc(s.id) + '</td><td>' + esc(s.name) + '</td><td class="num">' + s.miles + '</td><td>' + (s.tidePredictions ? (s.subordinate ? 'Yes (subordinate)' : 'Yes') : '') + '</td><td>' + (s.waterLevel ? 'Yes' : '') + '</td><td>' + (s.waterTempListed ? 'Listed' : '') + '</td><td>' + used.join(', ') + '</td></tr>';
      }).join('');
      return '<h3>' + esc(ac.name) + '</h3>' + (rows ? '<div class="tbl"><table><thead><tr><th>ID</th><th>Station</th><th>mi</th><th>Tide predictions</th><th>Water level gauge</th><th>Water temp</th><th>Used now</th></tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="notice">No stations found within ' + (CONFIG.stationSearchMiles || 30) + ' mi.</p>');
    }).join('');
  }

  function renderLog() {
    var mine = log.filter(function (e) { return cfg.species === 'both' || !e.species || e.species === cfg.species; });
    var hits = mine.filter(function (e) { return e.result >= 1; }).length;
    var nm = cfg.species === 'both' ? '' : P.SPECIES[cfg.species].label.toLowerCase() + ' ';
    $('lsum').textContent = mine.length ? mine.length + ' ' + nm + 'trips logged, ' + hits + ' with fish. The ranking nudges toward spot types that produced for you.' : 'No ' + nm + 'trips logged yet. Rankings use the model alone.';
  }

  function renderSpecies() {
    $('sp').innerHTML = P.SPECIES_LIST.map(function (k) {
      return '<button data-sp="' + k + '" aria-pressed="' + (cfg.species === k) + '"><span class="dot ' + k + '"></span>' + P.SPECIES[k].label + '</button>';
    }).join('') + '<button data-sp="both" aria-pressed="' + (cfg.species === 'both') + '">All species</button>';
  }

  function rebuild() {
    CONFIG.areas.forEach(function (a) {
      var d = areaData(a.id);
      if (d && d.hourly) built[a.id] = P.buildDays({ hourly: d.hourly, tides: d.tides || [], waterF: d.waterF || [null] }, { boat: cfg.boat, fishingWindow: CONFIG.fishingWindow });
    });
  }

  function render() {
    renderSpecies(); renderPills(); renderDays(); renderSummary();
    var list = ranked();
    renderSpots(list);
    renderMap(list.slice(0, 6));
    renderStations(); renderLog();
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-d],[data-w],[data-s],[data-sp]'); if (!t) return;
      if (t.dataset.sp) { cfg.species = t.dataset.sp; state.spot = null; }
      if (t.dataset.d != null) { state.day = +t.dataset.d; state.spot = null; }
      if (t.dataset.w) { state.win = t.dataset.w; state.spot = null; document.querySelectorAll('#win button').forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.w === state.win); }); }
      if (t.dataset.s) { state.spot = t.dataset.s; state.panTo = true; }
      render();
    });
    $('area').addEventListener('change', function () { state.area = $('area').value; state.spot = null; render(); });
    $('water').addEventListener('change', function () {
      var v = +$('water').value; if (!(v >= 40 && v <= 90)) return;
      var d = areaData(condArea()); if (!d) return;
      if (!d.waterF) d.waterF = new Array(7).fill(v);
      d.waterF[state.day] = v; rebuild(); render();
    });
    function saveBoat() { writeLS(LS.boat, { greenMph: cfg.boat.greenMph, amberMph: cfg.boat.amberMph }); rebuild(); render(); }
    $('g').addEventListener('change', function () { var v = +$('g').value; if (v > 0) { cfg.boat.greenMph = v; if (cfg.boat.amberMph < v) { cfg.boat.amberMph = v; $('a').value = v; } saveBoat(); } });
    $('a').addEventListener('change', function () { var v = +$('a').value; if (v > 0) { cfg.boat.amberMph = Math.max(v, cfg.boat.greenMph); $('a').value = cfg.boat.amberMph; saveBoat(); } });
    $('ladd').addEventListener('click', function () {
      var s = SPOTS.filter(function (x) { return x.id === $('lspot').value; })[0];
      log.push({ spotId: s.id, spotType: s.type, species: $('lsp').value, lure: $('llure').value.trim(), result: +$('lres').value, at: new Date().toISOString() });
      $('llure').value = ''; writeLS(LS.log, log); render();
    });
    $('lclr').addEventListener('click', function () { log = []; writeLS(LS.log, log); render(); });
  }
})();
