/* Copyright (c) 2026 djharris2010. All rights reserved. No license granted; see LICENSE. */
/* Spot Planner engine. Pure functions, no network, no DOM.
 * Runs in a browser (window.Planner) or Node (require).
 * Time is hours since the start of the forecast (number). The data provider converts real timestamps to this.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Planner = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const rad = (d) => (d * Math.PI) / 180;
  const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
  const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

  const COMPASS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];
  const dirName = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  const vecMeanDeg = (degs, weights) => {
    let x = 0, y = 0;
    degs.forEach((d, i) => { const w = weights ? weights[i] : 1; x += w * Math.sin(rad(d)); y += w * Math.cos(rad(d)); });
    return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
  };

  /* ---------- Configuration (all editable in the UI) ---------- */
  const DEFAULT_CONFIG = {
    species: 'redfish',
    // Fish behavior only (DJ, Dec 5 2026): access / run distance (was 6) is not scored; the rest are re-normalized as before.
    weights: { depth: 18, shelter: 20, tide: 18, species: 14, thermal: 10, clarity: 10, forage: 8, front: 10 },
    // DJ's limits (good to 15, home above 20), same as site/config.json boat. Fallback only; config wins.
    boat: { greenMph: 15, amberMph: 20 },
    year: new Date().getFullYear()   // data age is counted from the current year (was hard-coded 2026)
  };

  /* Species profiles, revised Dec 4 2026 after reading TPWD species pages and Texas Saltwater Fishing Magazine articles.
   * Each rule is tagged in the spec as SOURCED (stated by a source), INFERRED (follows from sources but the number is ours)
   * or GUESS (no source found). The numbers are still starting values for the trip log and DJ to correct.
   * depthTargets: [[max water F, preferred deep-side depth ft]]. affinity, bottomFit, forage, frontFit are 0-1.
   * coldGate: below this water temperature the listed feature types get their species fit multiplied down. */
  const SPECIES = {
    redfish: {
      label: 'Redfish',
      // SOURCED: 1-4 ft along edges with grass and soft mud, around oyster reefs, shoreline breaks (coves, points, jetties, pilings, guts). TPWD.
      // SOURCED: in cold, deeper muddy holes, bayou bends and drain mouths; flats under 50 F rarely hold or feed reds. TSF Magazine (Johnsons, mid-coast).
      depthTargets: [[50, 5.0], [58, 4.0], [65, 3.0], [999, 2.5]],
      affinity: { drain_mouth: 1.0, cut: 0.9, shell_edge: 0.9, flat_edge: 0.9, point: 0.85, lee_pocket: 0.8 },
      bottomFit: { mud: 1, shell: 0.95, grass: 0.9, mixed: 0.75, sand: 0.55 },
      forage: { drain_mouth: 0.95, shell_edge: 0.85, cut: 0.8, flat_edge: 0.8, point: 0.7, lee_pocket: 0.7 },
      exposureMult: 0.85,
      coldGate: { below: 50, types: ['flat_edge'], mult: 0.6, text: 'Flats under 50F rarely hold or feed redfish; look at deeper mud holes and drains instead.' },
      frontFit: {
        pre:     { shell_edge: 0.9, point: 0.8, flat_edge: 0.9, drain_mouth: 0.85, cut: 0.7, lee_pocket: 0.5 },
        post:    { lee_pocket: 0.9, cut: 0.8, drain_mouth: 0.8, shell_edge: 0.6, point: 0.5, flat_edge: 0.4 },
        warming: { flat_edge: 0.9, drain_mouth: 0.85, shell_edge: 0.8, point: 0.75, cut: 0.7, lee_pocket: 0.6 },
        stable:  { drain_mouth: 0.9, flat_edge: 0.9, shell_edge: 0.85, point: 0.8, cut: 0.75, lee_pocket: 0.6 }
      },
    },
    trout: {
      label: 'Speckled trout',
      // SOURCED: Galveston Bay guide (Hillman, TSF Magazine Dec 2025): mud and shell lined guts and ledges; congregate near live shell reefs as winter goes on;
      //   a temperature drop into the mid to upper 40s pushes them deep; near deep water but not necessarily the deepest; after a front they can suspend along ledges.
      // SOURCED: TPWD: dropoffs around grass flats, channels, oyster reefs; deep rivers, harbors, channels in very cold weather; best after a norther subsides.
      // GUIDE REPORTS DISAGREE (TPWD weekly reports 2001-2026, analysis/reports, DJ Dec 8: flag, no change): at 75F+ guides
      //   report trout at a median 8 ft (121 depth mentions, 12 guides) vs the 4 ft target below. To-do before spring: split by time of day.
      depthTargets: [[50, 6.5], [58, 5.5], [65, 5.0], [999, 4.0]],
      affinity: { shell_edge: 1.0, cut: 1.0, point: 0.8, lee_pocket: 0.7, flat_edge: 0.6, drain_mouth: 0.6 },
      bottomFit: { shell: 1, grass: 0.9, mixed: 0.85, mud: 0.75, sand: 0.6 },
      forage: { shell_edge: 0.9, cut: 0.8, point: 0.8, flat_edge: 0.8, drain_mouth: 0.65, lee_pocket: 0.65 },
      exposureMult: 1.0,
      coldGate: { below: 50, types: ['flat_edge'], mult: 0.5, text: 'Below about 50F trout leave shallow flats for deeper guts and ledges.' },
      frontFit: {
        pre:     { shell_edge: 0.95, point: 0.9, flat_edge: 0.8, drain_mouth: 0.7, cut: 0.8, lee_pocket: 0.5 },
        post:    { cut: 1.0, lee_pocket: 0.75, shell_edge: 0.7, drain_mouth: 0.4, point: 0.4, flat_edge: 0.2 },  // GUIDE REPORTS DISAGREE (analysis/reports H4, DJ Dec 8: flag, no change): 1,422 post-front weeks mention flats slightly more, not less
        warming: { shell_edge: 0.9, point: 0.8, cut: 0.85, flat_edge: 0.75, drain_mouth: 0.6, lee_pocket: 0.55 },
        stable:  { shell_edge: 0.9, cut: 0.85, point: 0.85, flat_edge: 0.8, drain_mouth: 0.6, lee_pocket: 0.55 }
      },
    },
    flounder: {
      label: 'Flounder',
      // SOURCED: TPWD: silt and clay bottoms; ambush from the mud; adults leave the bays for the Gulf in fall, a severe front triggers a mass exit;
      //   best fishing Oct to Dec in channels and passes leading to the Gulf, after the first cold front; fish that stay spend winter in deep holes and channels.
      // SOURCED: TPWD flounder rules 2026-27: bag limit 0 from Nov 1 to Dec 14, 5 fish and 15 in minimum otherwise.
      // Catch and release stays open in the closure, so flounder spots are always ranked; cards carry a release-only tag.
      closedSeason: { from: [11, 1], to: [12, 14], note: 'Closed season: release only (TPWD bag limit 0, Nov 1 to Dec 14).' },
      depthTargets: [[52, 6.5], [58, 6.0], [65, 4.5], [999, 3.5]],
      affinity: { cut: 1.0, drain_mouth: 0.75, point: 0.65, flat_edge: 0.5, shell_edge: 0.4, lee_pocket: 0.4 },
      bottomFit: { mud: 1, sand: 0.8, mixed: 0.7, shell: 0.4, grass: 0.4 },
      forage: { cut: 0.9, drain_mouth: 0.9, flat_edge: 0.7, point: 0.7, shell_edge: 0.5, lee_pocket: 0.5 },
      exposureMult: 0.9,
      frontFit: {
        pre:     { cut: 0.9, drain_mouth: 0.8, flat_edge: 0.6, point: 0.6, shell_edge: 0.4, lee_pocket: 0.4 },
        post:    { cut: 0.9, drain_mouth: 0.5, lee_pocket: 0.4, point: 0.4, shell_edge: 0.4, flat_edge: 0.3 },
        warming: { cut: 0.9, drain_mouth: 0.75, flat_edge: 0.6, point: 0.6, shell_edge: 0.4, lee_pocket: 0.4 },
        stable:  { cut: 0.9, drain_mouth: 0.8, point: 0.65, flat_edge: 0.6, shell_edge: 0.4, lee_pocket: 0.4 }
      },
    },
    drum: {
      label: 'Black drum',
      // SOURCED: TPWD: wide habitat from sand flats and muddy sloughs to deep Gulf water; drawn to freshwater runoff; feeds on the bottom (crabs, mollusks, worms);
      //   in cold months uses deeper water, channels, channel slopes, open bays; large fish gather in deeper bays, around Gulf jetties and channels before Feb to Apr spawning.
      // GUESS: oyster shell preference (the TPWD page does not mention reefs).
      depthTargets: [[52, 6.5], [58, 6.0], [65, 4.5], [999, 3.5]],
      affinity: { cut: 1.0, drain_mouth: 0.85, shell_edge: 0.85, point: 0.7, flat_edge: 0.7, lee_pocket: 0.6 },
      bottomFit: { mud: 0.9, sand: 0.85, shell: 0.85, mixed: 0.8, grass: 0.5 },
      forage: { shell_edge: 0.9, cut: 0.8, drain_mouth: 0.85, point: 0.75, flat_edge: 0.7, lee_pocket: 0.6 },
      exposureMult: 0.8,
      frontFit: {
        pre:     { shell_edge: 0.9, cut: 0.85, drain_mouth: 0.8, point: 0.75, flat_edge: 0.7, lee_pocket: 0.5 },
        post:    { cut: 1.0, shell_edge: 0.75, lee_pocket: 0.6, point: 0.5, drain_mouth: 0.5, flat_edge: 0.3 },
        warming: { cut: 0.9, shell_edge: 0.85, flat_edge: 0.7, point: 0.75, drain_mouth: 0.75, lee_pocket: 0.55 },
        stable:  { cut: 0.9, shell_edge: 0.9, point: 0.75, drain_mouth: 0.8, flat_edge: 0.7, lee_pocket: 0.55 }
      },
    },
    sheepshead: {
      label: 'Sheepshead',
      // SOURCED: TPWD: adults live near pilings and rocks and graze barnacles and small shellfish; hard bottoms like jetties, rock piles and reefs; spawn Feb to Mar near jetties, rock piles, reefs.
      // SOURCED: TSF Magazine: old pilings in ship channels, riprap, rock piles, jetty walls in the cold months.
      // LIMIT: the engine has no piling, jetty or rock feature type yet, so natural types are scored low on purpose.
      depthTargets: [[52, 7.0], [58, 6.0], [65, 5.0], [999, 4.0]],
      affinity: { shell_edge: 0.6, point: 0.6, cut: 0.5, drain_mouth: 0.3, lee_pocket: 0.3, flat_edge: 0.2 },
      bottomFit: { shell: 0.8, mixed: 0.6, sand: 0.4, mud: 0.3, grass: 0.2 },
      forage: { shell_edge: 0.8, point: 0.7, cut: 0.6, flat_edge: 0.4, drain_mouth: 0.4, lee_pocket: 0.4 },
      exposureMult: 0.9,
      frontFit: {
        pre:     { shell_edge: 0.8, point: 0.75, cut: 0.6, flat_edge: 0.3, drain_mouth: 0.4, lee_pocket: 0.3 },
        post:    { shell_edge: 0.75, point: 0.6, cut: 0.7, lee_pocket: 0.4, drain_mouth: 0.3, flat_edge: 0.2 },
        warming: { shell_edge: 0.85, point: 0.75, cut: 0.65, flat_edge: 0.3, drain_mouth: 0.4, lee_pocket: 0.4 },
        stable:  { shell_edge: 0.85, point: 0.75, cut: 0.65, flat_edge: 0.3, drain_mouth: 0.4, lee_pocket: 0.4 }
      },
    }
  };
  // Hard structure (jetties, piers, groins, breakwaters) for sheepshead (research P7). Values are starting points, not sourced numbers.
  const STRUCTURE = {
    redfish:    { affinity: 0.75, forage: 0.7, front: { pre: 0.7, post: 0.6, warming: 0.7, stable: 0.7 } },
    trout:      { affinity: 0.6, forage: 0.7, front: { pre: 0.7, post: 0.6, warming: 0.65, stable: 0.65 } },
    flounder:   { affinity: 0.45, forage: 0.6, front: { pre: 0.6, post: 0.5, warming: 0.5, stable: 0.5 } },
    drum:       { affinity: 0.85, forage: 0.8, front: { pre: 0.8, post: 0.85, warming: 0.8, stable: 0.8 } },
    sheepshead: { affinity: 1.0, forage: 0.95, front: { pre: 0.9, post: 0.85, warming: 0.95, stable: 0.9 } }
  };
  Object.keys(STRUCTURE).forEach((k) => {
    const sp = SPECIES[k], st = STRUCTURE[k];
    sp.affinity.structure = st.affinity; sp.forage.structure = st.forage;
    Object.keys(sp.frontFit).forEach((ph) => { sp.frontFit[ph].structure = st.front[ph]; });
  });
  const SPECIES_LIST = Object.keys(SPECIES);
  const speciesOf = (cfg) => SPECIES[(cfg && cfg.species) || 'redfish'] || SPECIES.redfish;

  const FACTOR_LABELS = {
    species: 'Species fit',
    depth: 'Depth fit', shelter: 'Wind shelter', tide: 'Tide movement', thermal: 'Warming',
    clarity: 'Water clarity', forage: 'Bait habitat', front: 'Front timing'
  };

  // Wind shelter (DJ, Dec 8): shelter counts from 15 mph, full at 20. Flounder mild preference below that (0.3, a pick).
  const SHELTER_FROM_MPH = 15, SHELTER_FULL_MPH = 20, FLOUNDER_MILD_SHELTER = 0.3;
  const LIVE_SAL_FADE_DAYS = 5; // live gauge salinity fades to the monthly normal over the 5-day plan

  /* ---------- Window building ---------- */
  const WINDOWS = { dawn: [6, 9], midday: [10, 13], afternoon: [14, 17], evening: [17, 20] };
  const HOUR_FIRST = 6, HOUR_LAST = 20; // hourly bite curve range (local hours), same span as the time-of-day windows
  // Night (DJ, Dec 8): 20:00 to 06:00 next morning, as hours 20-29 of the plan day. Kept out of WINDOWS so day scores,
  // alerts and the forecast archive stay daytime only. Scored with the day model plus night rules, low confidence.
  const NIGHT = [20, 29];

  // hourly: [{h, windMph, windFrom, airF, cloud, pressure}], h = 0..N-1
  function detectFronts(hourly) {
    const fronts = [];
    for (let i = 6; i < hourly.length - 12; i++) {
      const prev = hourly.slice(i - 6, i), next = hourly.slice(i, i + 3);
      const prevDir = vecMeanDeg(prev.map((p) => p.windFrom));
      const nextDir = vecMeanDeg(next.map((p) => p.windFrom));
      const southerly = prevDir >= 90 && prevDir <= 270;
      const northerly = nextDir >= 290 || nextDir <= 70;
      const nextWind = mean(next.map((p) => p.windMph));
      const minNext = Math.min(...hourly.slice(i, i + 12).map((p) => p.airF));
      const drop = hourly[i - 1].airF - minNext;
      if (southerly && northerly && nextWind >= 12 && drop >= 6) {
        if (!fronts.length || i - fronts[fronts.length - 1] > 18) fronts.push(i);
      }
    }
    return fronts;
  }

  function tideAt(t, tides) {
    if (!tides || !tides.length) return { stage: 'unknown', rangeFt: 0, ft: 0 };
    let e0 = null, e1 = null;
    for (let i = 0; i < tides.length - 1; i++) {
      if (tides[i].h <= t && t < tides[i + 1].h) { e0 = tides[i]; e1 = tides[i + 1]; break; }
    }
    if (!e0) return { stage: 'slack', rangeFt: 0.5, ft: 0 };
    const stage = Math.min(t - e0.h, e1.h - t) < 0.75 ? 'slack' : e0.type === 'H' ? 'falling' : 'rising';
    const f = (t - e0.h) / (e1.h - e0.h);
    const ft = e0.ft + (e1.ft - e0.ft) * (0.5 - 0.5 * Math.cos(Math.PI * f));
    return { stage, rangeFt: Math.abs(e0.ft - e1.ft), ft };
  }

  function buildDays(forecast, opts) {
    const { hourly, tides, waterF } = forecast;
    // forecast.past: up to 96 hours BEFORE local midnight of day 0 (oldest first, same row shape), so a front that
    // passed yesterday or overnight is still seen. Those fronts get negative hours (-5 = 19:00 yesterday).
    const past = Array.isArray(forecast.past) ? forecast.past : [];
    const fronts = detectFronts(past.concat(hourly)).map((f) => f - past.length);
    const fishWin = (opts && opts.fishingWindow) || [6, 17];
    const nDays = Math.floor(hourly.length / 24);
    const o = opts || {};
    const sd = o.startDate ? o.startDate.split('-').map(Number) : null;
    const utcOff = o.utcOffsetH != null ? o.utcOffsetH : -6;
    const days = [];
    let sunnyRun = 0;
    // Live salinity (DJ, Dec 8, option 2): a zone with its own NOAA gauge (o.liveSalinity = {ppt, ...}, 24 h mean) reads it
    // today and fades to the TPWD monthly normal over the 5-day plan (weight 1, 0.8 .. 0.2, then 0). Other zones: normal.
    const liveSal = (d, month) => {
      const ls = o.liveSalinity;
      if (!ls || ls.ppt == null || !Number.isFinite(ls.ppt)) return {};
      const w = Math.max(0, 1 - d / LIVE_SAL_FADE_DAYS);
      if (w <= 0) return {};
      const row = o.zone && S18.salMonth[o.zone], norm = row && month ? row[month - 1] : null;
      const ppt = norm == null ? (w === 1 ? ls.ppt : null) : w * ls.ppt + (1 - w) * norm;
      return ppt == null ? {} : { salinityPpt: Math.round(ppt * 10) / 10, salinityLiveWeight: norm == null ? 1 : w, salinityNormal: norm };
    };
    for (let d = 0; d < nDays; d++) {
      const dayHours = hourly.slice(d * 24, d * 24 + 24);
      const day = { index: d, windows: {} };
      // Research-rule context (Dec 5): calendar date, sunset hour, tide changes, sunny warm days since the last front.
      let month = null, dom = null, iso = null, setH = null;
      if (sd) {
        const dt = new Date(Date.UTC(sd[0], sd[1] - 1, sd[2] + d));
        month = dt.getUTCMonth() + 1; dom = dt.getUTCDate(); iso = dt.toISOString().slice(0, 10);
        if (o.center) setH = (sunTimes(dt.getTime(), o.center[0], o.center[1]).setMs - dt.getTime()) / 3600000 + utcOff;
      }
      const td = tideDay(tides, d, fishWin, dayHours);
      const frontDay = fronts.some((f) => f >= d * 24 && f < d * 24 + 24);
      const lightHrs = dayHours.filter((_, i) => i >= 8 && i <= 17);
      const sunnyWarm = Math.max(...dayHours.map((x) => x.airF)) >= 70 && mean(lightHrs.map((x) => x.cloud)) < 0.35;
      sunnyRun = frontDay ? 0 : sunnyWarm ? sunnyRun + 1 : 0;
      let run = 'unknown';
      if (o.flounderRun && iso) {
        const r = o.flounderRun.date;
        if (!r) run = month >= 10 || month === 1 ? 'off' : 'unknown';
        else run = iso >= r && iso <= (Number(r.slice(0, 4)) + 1) + '-01-31' ? 'on' : 'off';
      }
      const condFor = (name, a, b) => {
        const hrs = hourly.slice(d * 24 + a, d * 24 + b + 1);
        let moonLight = null, moonUp = null;
        if (name === 'night' && sd && o.center) {
          const base = Date.UTC(sd[0], sd[1] - 1, sd[2]) + (d * 24 - utcOff) * 3600000, ls = [], ups = [];
          for (let k = a; k <= b; k++) { const ms = base + (k + 0.5) * 3600000, alt = moonAltitude(ms, o.center[0], o.center[1]), cl = hourly[d * 24 + k] ? hourly[d * 24 + k].cloud : 0;
            ups.push(alt > 0 ? 1 : 0); ls.push(alt > 0 ? moonPhase(ms).illum * Math.min(1, Math.sin(rad(alt)) * 2) * (1 - 0.7 * clamp(cl || 0)) : 0); }
          moonLight = mean(ls); moonUp = mean(ups);
        }
        const t = d * 24 + (a + b) / 2;
        const ts = tideAt(t, tides);
        const before = hourly[Math.max(0, d * 24 + a - 6)];
        const pa = hourly[d * 24 + a].pressure, pb = before.pressure;
        const dp = pa == null || pb == null ? 0 : pa - pb; // no pressure data: trend reads steady, not guessed
        const lastFront = fronts.filter((f) => f <= t).pop();
        const nextFront = fronts.find((f) => f > t);
        const sinceFront = lastFront != null && t - lastFront <= 96 ? t - lastFront : null;
        const toFront = nextFront != null && nextFront - t <= 24 ? nextFront - t : null;
        const w = mean(hrs.map((x) => x.windMph));
        return {
          day: d, window: name,
          windMph: w,
          // NWS gridpoint gust forecast (DJ, Dec 8: the real number, never invented). Null when NWS gives none.
          gustMph: (() => { const g = hrs.map((x) => x.gustMph).filter((v) => v != null && Number.isFinite(v)); return g.length ? Math.max(...g) : null; })(),
          windFromDeg: vecMeanDeg(hrs.map((x) => x.windFrom), hrs.map((x) => x.windMph)),
          airF: mean(hrs.map((x) => x.airF)),
          cloud: mean(hrs.map((x) => x.cloud)),
          waterF: waterF[Math.min(d, waterF.length - 1)],
          tideStage: ts.stage, tideRangeFt: ts.rangeFt,
          pressureTrend: dp <= -1.5 ? 'falling' : dp >= 1.5 ? 'rising' : 'steady',
          hoursSinceFront: sinceFront, hoursToFront: toFront,
          phase: frontPhase(sinceFront, toFront),
          horizonDays: d,
          month, dom, zone: o.zone || null, riverHigh: !!o.riverHigh,
          ...liveSal(d, month),
          duskOverlap: setH != null && a < setH + 2 && b + 1 > setH - 1,
          tideChanges: td ? td.changes : null,
          sunnyWarmDays: sunnyRun,
          flounderRun: run,
          night: name === 'night', moonLight, moonUp
        };
      };
      Object.entries(WINDOWS).forEach(([name, [a, b]]) => { day.windows[name] = condFor(name, a, b); });
      // Hourly bite curve (DJ, Dec 6): the same conditions for each single hour 06:00-20:00. The window name is the
      // one the hour falls in, so time-of-day rules (sun heating, dusk) apply the same way.
      day.hours = {};
      for (let h = HOUR_FIRST; h <= HOUR_LAST; h++) {
        if (d * 24 + h >= hourly.length) break;
        const wn = Object.keys(WINDOWS).find((k) => h >= WINDOWS[k][0] && h <= WINDOWS[k][1]) || (h < WINDOWS.dawn[0] ? 'dawn' : 'evening');
        day.hours[h] = condFor(wn, h, h);
      }
      // Night 20-06: needs the next morning's forecast, so the last forecast day has none.
      if (d * 24 + NIGHT[1] < hourly.length) {
        day.windows.night = condFor('night', NIGHT[0], NIGHT[1]);
        day.night = {};
        for (let h = NIGHT[0]; h <= NIGHT[1]; h++) day.night[h] = condFor('night', h, h);
      }
      const winds = dayHours.filter((_, i) => i >= 6 && i <= 17);
      const dirs = winds.map((x) => x.windFrom), spd = winds.map((x) => x.windMph);
      day.summary = {
        windMaxMph: Math.max(...spd), windAvgMph: mean(spd), windFromDeg: vecMeanDeg(dirs, spd),
        hiF: Math.max(...dayHours.map((x) => x.airF)), loF: Math.min(...dayHours.map((x) => x.airF)),
        waterF: waterF[Math.min(d, waterF.length - 1)],
        frontToday: frontDay,
        tide: td,
        // DJ, Dec 5: boat status uses the AVERAGE sustained wind across the fishing window, not the peak hour or gusts.
        boat: boatStatus(mean(spd), opts && opts.boat ? opts.boat : DEFAULT_CONFIG.boat),
        // Borderline tag (DJ, Dec 8): 0-3 mph over either limit. A tag only; the go/caution/stay limits do not move.
        boatBorderline: boatBorderline(mean(spd), opts && opts.boat ? opts.boat : DEFAULT_CONFIG.boat)
      };
      days.push(day);
    }
    return { days, fronts };
  }

  /* ---------- Tide-day highlight (added Dec 5, 2026; rule decided by DJ) ----------
   * Highlight days with two highs and two lows (four tide changes) in the NOAA hilo predictions.
   * The tag leads with the number of changes and the hours of moving water in the fishing window;
   * the day's largest high-to-low range is shown second. No score weight: tide movement (18) already covers it.
   * tides: [{h, type: 'H'|'L', ft}], h = hours from forecast start. Returns null when no tide data. */
  const SLACK_HRS = 0.75;
  function tideDay(tides, d, fishWin, dayHours) {
    if (!tides || !tides.length) return null;
    const t0 = d * 24, t1 = t0 + 24;
    const events = tides.filter((e) => e.h >= t0 && e.h < t1);
    // Without a prediction on both sides of the day we cannot measure it fully.
    const covered = tides[0].h <= t0 && tides[tides.length - 1].h >= t1;
    if (!events.length && !covered) return null;
    const highs = events.filter((e) => e.type === 'H').length, lows = events.length - highs;
    // Largest high-to-low swing between turns inside the day. With fewer than two turns in the day,
    // use the swings into and out of it.
    let rangeFt = 0;
    const swing = (i) => Math.abs(tides[i + 1].ft - tides[i].ft);
    if (events.length >= 2) {
      const i0 = tides.indexOf(events[0]);
      for (let i = i0; i < i0 + events.length - 1; i++) rangeFt = Math.max(rangeFt, swing(i));
    } else {
      const k = tides.findIndex((e) => e.h >= t0);
      for (let i = Math.max(0, k - 1); i <= Math.min(tides.length - 2, k + events.length - 1); i++) rangeFt = Math.max(rangeFt, swing(i));
    }
    rangeFt = Math.round(rangeFt * 100) / 100;
    // Hours of moving water in the fishing window: each hour whose midpoint is more than 45 min from a turn.
    const [a, b] = fishWin;
    let moving = 0;
    for (let hr = a; hr <= b; hr++) {
      const t = t0 + hr + 0.5;
      const near = tides.some((e) => Math.abs(e.h - t) < SLACK_HRS);
      const inside = tides[0].h <= t && tides[tides.length - 1].h >= t;
      if (inside && !near) moving += 1;
    }
    // Strong northerly wind (front) can push water out and erase predicted movement. Rule of thumb, not a measured offset.
    let northBlow = false;
    if (dayHours && dayHours.length) {
      const strongN = dayHours.filter((x) => (x.windFrom >= 290 || x.windFrom <= 70) && x.windMph >= 15).length;
      northBlow = strongN >= 6;
    }
    return {
      changes: events.length, highs, lows, rangeFt,
      movingHrs: moving, windowHrs: b - a + 1,
      fourTide: highs >= 2 && lows >= 2,
      northBlow
    };
  }

  function frontPhase(sinceFront, toFront) {
    if (toFront != null && toFront <= 18) return 'pre';
    if (sinceFront != null && sinceFront < 24) return 'post';
    if (sinceFront != null && sinceFront < 72) return 'warming';
    return 'stable';
  }

  // Borderline (DJ, Dec 8): NWS wind ran ~3 mph high in the Dec 4-7 check, so a forecast just over a limit may really
  // be under it. Tag only the 3 mph just above each limit (15-18 and 20-23 by default); the limits do not move.
  const BORDERLINE_MPH = 3;
  function boatBorderline(windMph, boat) {
    const band = boat.borderlineMph != null ? boat.borderlineMph : BORDERLINE_MPH;
    return windMph != null && [boat.greenMph, boat.amberMph].some((lim) => windMph > lim && windMph <= lim + band);
  }
  function boatStatus(windMph, boat) {
    if (windMph <= boat.greenMph) return 'go';
    if (windMph <= boat.amberMph) return 'caution';
    return 'stay';
  }

  /* ---------- Scoring ---------- */
  const TIDE_RESPONSE = {
    drain_mouth: { falling: 1.0, rising: 0.4, slack: 0.25 },
    cut:         { falling: 0.9, rising: 0.9, slack: 0.3 },
    shell_edge:  { falling: 0.8, rising: 0.8, slack: 0.45 },
    point:       { falling: 0.8, rising: 0.8, slack: 0.4 },
    flat_edge:   { falling: 0.6, rising: 0.85, slack: 0.4 },
    lee_pocket:  { falling: 0.6, rising: 0.6, slack: 0.5 },
    structure:   { falling: 0.85, rising: 0.85, slack: 0.4 }
  };
  /* W1 (DJ, Dec 7; research pt 3): open-bay tides run about a foot, so the
   * tide factor carries full weight only where the tide is squeezed into current: cuts, drain mouths, jetties and other
   * hard structure, and anything within 1 mi of a Gulf pass. Open-bay reefs, flats, points and pockets keep 35% of the
   * tide weight; the weighted average hands the rest to the other factors. 0.35 is a pick, not sourced. */
  const TIDE_FULL = { cut: 1, drain_mouth: 1, structure: 1 };
  const TIDE_OPEN_WATER = 0.35;
  function tideWeight(spot) {
    return TIDE_FULL[spot.type] || (spot.passMi != null && spot.passMi <= 1) ? 1 : TIDE_OPEN_WATER;
  }
  // Phase 1 zones (Espiritu Santo, San Antonio, Guadalupe, Mesquite; research pt 4). Galveston-only rules (Q3 tide-type
  // bay choice, Q9 white-shrimp bays) name their own zones, so they never fire here (R1).
  const MID_ZONES = ['espiritu_santo', 'san_antonio', 'guadalupe', 'mesquite'];
  // Phase 2 zones (research pt 5). Sabine is the freshest bay on the coast: salinity, not tide or season, moves trout.
  const SABINE_ZONES = ['sabine_north', 'sabine_south', 'sabine_pass'];

  // S18 (DJ picked "all three from the data", Dec 8 2026): TPWD gill nets 1976-2019 (BCO-DMO 828794 + HARC), bag
  // seines 1982-2016 (BCO-DMO 773137). analysis/s18 fits catch vs salinity and turbidity per region with a same-place
  // (6-mi cell) model; multipliers are vs the region's median water. R0 Galveston, R1 Matagorda/San Antonio, R2 Sabine.
  // salMonth / ntuMonth: per-zone monthly medians (all gears, all years). sal: species salinity curves [ppt, mult]
  // (p<0.05 only). clar: species multipliers at clarNtu (clear, normal, stained, muddy). Regenerate with
  // analysis/s18/to-engine.py; do not hand-edit.
  // S18-DATA-START
  const S18 = {"zoneRegion":{"bolivar_east":"R0","lower_gb":"R0","upper_gb":"R0","trinity":"R0","west_bay":"R0","san_luis":"R0","christmas":"R0","east_mat":"R1","mat_east":"R1","mat_west":"R1","tres_palacios":"R1","lavaca":"R1","espiritu_santo":"R1","san_antonio":"R1","guadalupe":"R1","mesquite":"R1","sabine_north":"R2","sabine_south":"R2","sabine_pass":"R2"},"salMonth":{"bolivar_east":[12.0,13.0,12.0,11.0,13.0,13.2,12.9,15.0,16.0,15.4,16.0,15.0],"lower_gb":[18.7,18.0,20.0,17.4,18.0,16.0,20.5,22.8,21.0,20.2,19.2,18.9],"upper_gb":[11.6,7.2,7.8,9.0,11.0,6.0,10.0,17.0,16.0,15.6,14.5,12.6],"trinity":[6.0,5.0,5.0,2.0,5.0,5.0,5.0,6.0,10.0,11.4,10.0,5.0],"west_bay":[20.0,20.4,20.0,21.0,21.2,23.0,25.0,28.6,26.4,24.0,22.9,22.0],"san_luis":[25.1,24.8,24.4,25.0,26.0,26.5,31.1,32.0,28.7,26.9,25.2,24.8],"christmas":[19.4,20.0,22.0,21.9,21.4,21.0,24.9,26.6,26.0,22.2,20.6,22.0],"east_mat":[16.7,14.5,16.8,18.0,20.0,15.0,13.0,16.5,11.5,19.0,19.0,18.0],"mat_east":[17.0,19.0,20.0,20.8,21.2,21.2,22.4,24.0,25.0,23.7,21.8,20.0],"mat_west":[26.8,27.0,26.2,27.0,27.0,26.0,26.6,29.1,29.0,27.0,27.0,26.7],"tres_palacios":[21.1,22.0,22.2,20.2,20.0,20.0,18.0,22.0,22.0,23.0,20.6,20.0],"lavaca":[18.0,20.0,20.0,18.6,18.0,15.0,15.0,17.0,18.0,20.0,20.0,20.3],"espiritu_santo":[27.8,28.0,26.9,27.0,26.6,24.0,20.0,25.0,30.0,28.0,27.8,27.3],"san_antonio":[20.0,18.2,21.6,19.6,18.0,14.5,15.0,15.0,20.0,20.0,19.0,18.0],"guadalupe":[6.0,6.6,5.0,4.0,6.0,0.6,1.9,2.0,5.6,6.0,6.0,8.6],"mesquite":[17.5,19.0,21.6,20.5,18.7,22.0,21.0,23.0,20.0,23.0,20.3,16.0],"sabine_north":[5.0,3.0,3.0,3.0,5.4,6.0,5.9,8.0,10.0,10.0,9.7,8.0],"sabine_south":[5.0,3.0,3.0,3.0,5.4,6.0,5.9,8.0,10.0,10.0,9.7,8.0],"sabine_pass":[5.0,3.0,3.0,3.0,5.4,6.0,5.9,8.0,10.0,10.0,9.7,8.0]},"ntuMonth":{"bolivar_east":[31,24,30,24,24,22,28,20,15,17,16,16],"lower_gb":[18,16,17,20,22,19,24,19,16,15,18,18],"upper_gb":[32,25,38,30,24,32,27,20,20,14,20,22],"trinity":[24,29,37,36,28,30,26,27,16,16,23,20],"west_bay":[10,10,15,15,17,16,16,15,16,13,10,8],"san_luis":[8,10,12,17,15,16,16,16,14,14,8,12],"christmas":[16,19,22,24,21,22,27,22,18,18,14,17],"east_mat":[14,17,22,26,29,28,26,24,23,19,16,13],"mat_east":[15,19,24,24,27,28,30,25,23,19,18,13],"mat_west":[9,8,10,12,15,17,12,11,12,10,11,9],"tres_palacios":[13,19,26,36,42,36,46,34,24,21,18,17],"lavaca":[18,18,24,26,30,38,25,24,23,22,16,11],"espiritu_santo":[7,6,7,9,12,15,12,12,9,6,7,9],"san_antonio":[8,10,8,14,15,20,19,17,11,9,10,9],"guadalupe":[14,22,33,37,36,40,44,33,24,21,18,14],"mesquite":[8,10,10,15,11,18,23,23,13,14,12,10],"sabine_north":[22,29,30,26,23,20,22,19,13,13,14,20],"sabine_south":[22,29,30,26,23,20,22,19,13,13,14,20],"sabine_pass":[22,29,30,26,23,20,22,19,13,13,14,20]},"sal":{"R0":{"trout":[[2.0,0.62],[5.0,0.75],[8.0,0.88],[10.0,0.95],[12.0,1.0],[15.0,1.02],[20.0,0.96],[25.0,0.9],[30.0,0.94]],"redfish":[[2.0,0.84],[5.0,0.92],[8.0,0.98],[10.0,1.01],[12.0,1.02],[15.0,1.02],[20.0,0.96],[25.0,0.92],[30.0,0.93]],"drum":[[2.0,0.66],[5.0,0.79],[8.0,0.92],[10.0,0.99],[12.0,1.03],[15.0,1.03],[20.0,0.94],[25.0,0.87],[30.0,0.9]],"flounder":[[2.0,0.91],[5.0,0.89],[8.0,0.88],[10.0,0.89],[12.0,0.91],[15.0,0.95],[20.0,1.09],[25.0,1.25],[30.0,1.43]]},"R1":{"trout":[[2.0,0.49],[5.0,0.6],[8.0,0.71],[10.0,0.78],[12.0,0.85],[15.0,0.94],[20.0,1.0],[25.0,0.95],[30.0,0.82],[35.0,0.64]],"redfish":[[2.0,1.17],[5.0,1.14],[8.0,1.12],[10.0,1.1],[12.0,1.09],[15.0,1.06],[20.0,1.01],[25.0,0.98],[30.0,0.97],[35.0,1.0]],"drum":[[2.0,0.77],[5.0,0.88],[8.0,0.99],[10.0,1.05],[12.0,1.1],[15.0,1.11],[20.0,1.03],[25.0,0.94],[30.0,0.96],[35.0,1.1]],"flounder":[[2.0,0.6],[5.0,0.69],[8.0,0.79],[10.0,0.85],[12.0,0.9],[15.0,0.96],[20.0,1.0],[25.0,1.0],[30.0,1.01],[35.0,1.06]],"sheepshead":[[2.0,0.65],[5.0,0.73],[8.0,0.82],[10.0,0.87],[12.0,0.92],[15.0,0.97],[20.0,1.0],[25.0,0.97],[30.0,0.91],[35.0,0.83]]},"R2":{"trout":[[2.0,0.79],[5.0,0.91],[8.0,1.01],[10.0,1.04],[12.0,1.05],[15.0,1.05],[20.0,1.14]],"redfish":[[2.0,0.92],[5.0,0.96],[8.0,1.01],[10.0,1.04],[12.0,1.07],[15.0,1.1],[20.0,1.11]],"drum":[[2.0,0.65],[5.0,0.84],[8.0,1.02],[10.0,1.11],[12.0,1.17],[15.0,1.18],[20.0,1.1]],"sheepshead":[[2.0,1.21],[5.0,1.08],[8.0,0.99],[10.0,0.94],[12.0,0.91],[15.0,0.89],[20.0,0.94]]}},"clarNtu":[4,20,60,100],"clar":{"R0":{"trout":[0.89,1.0,0.86,0.76],"drum":[1.2,0.96,0.8,0.74]},"R1":{"trout":[0.98,1.0,0.9,0.83],"redfish":[1.15,0.99,0.98,1.02],"drum":[1.21,0.99,0.92,0.93],"sheepshead":[1.09,0.99,0.82,0.73]},"R2":{"redfish":[1.07,0.98,0.87,0.83],"drum":[1.27,0.97,0.85,0.8]}}};
  // S18-DATA-END
  const S18_SPECIES = { trout: 'trout', redfish: 'redfish', drum: 'black drum', flounder: 'flounder', sheepshead: 'sheepshead' };
  const S18_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function interp(pts, xv) {
    if (xv <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (xv <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + (vb - va) * (xv - a) / (b - a); }
    return pts[pts.length - 1][1];
  }
  // Salinity for a zone and month: a live reading (c.salinityPpt) when the collector has one, else the TPWD normal.
  function s18Salinity(c) {
    if (c.salinityPpt != null) return { ppt: c.salinityPpt, live: true, weight: c.salinityLiveWeight != null ? c.salinityLiveWeight : 1 };
    const row = c.zone && S18.salMonth[c.zone];
    return row && c.month ? { ppt: row[c.month - 1], live: false } : null;
  }
  // Salinity multiplier on species fit (S3-S5, S7, R2 replaced by fitted curves). Clamped 0.6-1.25; under 3% ignored.
  function s18SalinityRule(species, c) {
    const reg = c.zone && S18.zoneRegion[c.zone], curve = reg && S18.sal[reg] && S18.sal[reg][species], s = s18Salinity(c);
    if (!curve || !s || s.ppt == null) return null;
    const m = Math.min(1.25, Math.max(0.6, interp(curve, s.ppt)));
    if (Math.abs(m - 1) < 0.03) return null;
    const pct = Math.round(Math.abs(m - 1) * 100), name = S18_SPECIES[species];
    const src = s.live ? (s.weight >= 1 ? `Salinity here is ${s.ppt.toFixed(0)} ppt (NOAA gauge, 24 h mean)` : `Salinity here is about ${s.ppt.toFixed(0)} ppt (today's gauge reading blending back to the monthly normal)`) : `${S18_MONTHS[c.month - 1]} salinity here is usually about ${Math.round(s.ppt)} ppt`;
    return { mult: m, why: `${src}: TPWD nets catch ${pct}% ${m < 1 ? 'fewer' : 'more'} ${name} in water like that than in typical water for this bay.` };
  }
  // Clarity (S12/S13/R17): zone-month normal NTU, stirred up by onshore wind over soft bottom (x5 at full wind on mud;
  // a pick, to be tuned against the forecast-check and catch log), scored on the species' fitted curve relative to its
  // best water. null = zone outside the fitted regions; 1 = no measured clarity effect (both score as neutral).
  function s18Clarity(species, c, dirt, soft, x) {
    const reg = c.zone && S18.zoneRegion[c.zone], row = c.zone && S18.ntuMonth[c.zone];
    if (!reg || !row || !c.month) return null;
    const ntu = row[c.month - 1] * (1 + 4 * dirt * soft);
    x.ntu = Math.round(ntu);
    const v = S18.clar[reg] && S18.clar[reg][species];
    if (!v) return 1;
    const pts = S18.clarNtu.map((n, i) => [Math.log(n), v[i]]);
    const m = interp(pts, Math.log(Math.max(1, ntu)));
    x.clarityMult = m;
    return clamp(m / Math.max(...v));
  }
  // Enclosed water: no more than 1.5 mi of open water in any direction (back lakes, coves). A pick, not sourced.
  function enclosed(spot) { return Array.isArray(spot.fetchByDir) && spot.fetchByDir.length === 16 && Math.max(...spot.fetchByDir) <= 1.5; }
  // R8 low water: 15+ mph north wind a day or more after the front. Stands in for "2+ days of north wind" until wind
  // history is passed in. Guide rule (Gray, mid-coast columns), confirmed for this region only.
  function northBlowout(c) { return c.phase === 'post' && c.hoursSinceFront != null && c.hoursSinceFront >= 24 && c.windMph >= 15 && (c.windFromDeg >= 290 || c.windFromDeg <= 70); }
  const FORAGE_BASE = { drain_mouth: 0.9, shell_edge: 0.8, cut: 0.75, point: 0.7, flat_edge: 0.65, lee_pocket: 0.6, structure: 0.7 };
  const FRONT_FIT = {
    pre:     { shell_edge: 0.9, point: 0.85, flat_edge: 0.85, drain_mouth: 0.8, cut: 0.7, lee_pocket: 0.4 },
    post:    { lee_pocket: 1.0, cut: 0.8, shell_edge: 0.7, drain_mouth: 0.6, point: 0.5, flat_edge: 0.3 },
    warming: { flat_edge: 0.9, shell_edge: 0.85, point: 0.8, drain_mouth: 0.7, cut: 0.7, lee_pocket: 0.5 },
    stable:  { flat_edge: 0.8, shell_edge: 0.8, point: 0.75, drain_mouth: 0.75, cut: 0.65, lee_pocket: 0.5 }
  };
  const BOTTOM_HEAT = { mud: 1, sand: 0.6, mixed: 0.6, shell: 0.45, grass: 0.45 };
  const WINDOW_HEAT = { dawn: 0.2, midday: 0.8, afternoon: 1, evening: 0.6, night: 0.2 }; // night: no sun, water as cool as at dawn
  const TYPE_LABEL = {
    drain_mouth: 'Drain mouth', cut: 'Cut / gut', shell_edge: 'Shell edge', point: 'Point',
    flat_edge: 'Flat edge', lee_pocket: 'Lee pocket', structure: 'Hard structure'
  };

  function depthTarget(waterF, config, phase) {
    const targets = speciesOf(config).depthTargets;
    const row = targets.find(([max]) => waterF <= max) || targets[targets.length - 1];
    return row[1] + (phase === 'post' ? 1 : 0);
  }

  /* Species fit as a gate (DJ, Dec 5: "not every spot can have all 5 fish"). Same fit the score uses (feature type
   * 65%, bottom 35%, cold gate applied); a spot is suggested for a species only at FIT_MIN or above.
   * FIT_MIN 0.65 is a judgment call: it keeps redfish/trout/drum/sheepshead on shell, redfish/trout on grass
   * (trout drops off grass under 50F), and keeps flounder off reefs and grass flats. */
  const FIT_MIN = 0.65;
  // Mid-bay reef: shell well off the shoreline (at least 0.5 mi of open water every way, deep side 4 ft or more).
  function midBay(spot) {
    return spot.type === 'shell_edge' && Array.isArray(spot.fetchByDir) && spot.fetchByDir.length === 16 &&
      Math.min(...spot.fetchByDir) >= 0.5 && spot.depthDeepFt >= 4;
  }
  // Feature-type and bottom weights with the research splits applied (part 1 P3, part 2 Q5).
  function affinityOf(species, spot, waterF) {
    const sp = SPECIES[species]; let a = sp.affinity[spot.type];
    if (a == null) return null;
    if (species === 'trout' && waterF != null && waterF > 65) { if (spot.type === 'flat_edge') a = 0.9; if (spot.type === 'shell_edge') a = 0.85; }
    if (species === 'drum' && spot.type === 'shell_edge') a = midBay(spot) ? 0.95 : 0.85;
    return a;
  }
  function bottomFitOf(species, spot, waterF) {
    const sp = SPECIES[species]; let b = sp.bottomFit[spot.bottom] ?? 0.5;
    if (species === 'trout' && spot.bottom === 'mud' && waterF != null && waterF < 58) b = 0.9;
    return b;
  }
  function speciesFit(spot, species, waterF) {
    const sp = SPECIES[species];
    if (!sp || sp.affinity[spot.type] == null) return 0;
    let fit = clamp(0.65 * affinityOf(species, spot, waterF) + 0.35 * bottomFitOf(species, spot, waterF));
    if (sp.coldGate && waterF != null && waterF < sp.coldGate.below && sp.coldGate.types.indexOf(spot.type) >= 0) fit = clamp(fit * sp.coldGate.mult);
    return fit;
  }
  // Harvest closure note for a species on a date (month 1-12, day), or null. Never changes the score.
  // Sabine Lake and Sabine Pass are shared with Louisiana, whose waters close flounder Oct 15-Nov 30 (LDWF). The
  // release-only tag there covers both states' dates (DJ: tag only, never hidden, no separate closure display).
  const BORDER_SEASON = { flounder: { from: [10, 15], to: [12, 14], note: 'Closed season: release only (Louisiana waters Oct 15 to Nov 30, Texas waters Nov 1 to Dec 14).' } };
  /* Bait line (DJ, Dec 9: "suggest plastic or live etc. based off what we already know", plus weight from water depth and
   * fish depth; "it's guidance"). Bait class = the top-2 classes TPWD weekly reports named with each species at that water
   * temp (reports that state a temp, coast-data/tpwd-lures-tables.md; bands <=55, 56-65, 66-75, >75; the <=55 band is
   * thin, n 25-181). Mentions, not catch rates. Drum lead with cut crab (drum-only sentences: 71% cut bait/crab).
   * Review (Dec 9) dropped topwater-at-dawn, a muddy-water add and "slow": no source backs them.
   * Weight is mechanics, not fish data (a pick): fish depth = the shallower of the spot's deep side and the engine's
   * target depth (species x water temp, +1 ft post-front); jighead or sinker 1/16 under 3 ft, 1/8 to under 6, 1/4 at 6+;
   * one size heavier at 15+ mph (06-17 average) or where the tide runs full (cuts, drains, structure, within 1 mi of a pass)
   * and is rising or falling at the hour the card uses (best window start, else 13:00). Bottom rigs only: jighead for plastic on the jig scale, sinker for bait on a heavier scale (1/8, 1/4, 1/2, 3/4, 1 oz by the
   * same tiers); cork rigs show only a leader
   * of fish depth - 1 ft, 1.5-4 ft. Depth unknown = "1/8-1/4 oz"; CUDEM/coarse depth is marked interpolated. All cut points are picks. */
  const BAIT_BANDS = {
    trout: [[55, 'shrimp or plastic', 'bottom'], [65, 'shrimp or plastic', 'bottom'], [75, 'shrimp under a cork', 'cork'], [999, 'shrimp or croaker under a cork', 'cork']],
    redfish: [[55, 'shrimp or cut bait', 'bottom'], [65, 'shrimp or plastic', 'bottom'], [75, 'shrimp under a cork, or plastic', 'cork'], [999, 'shrimp or finfish under a cork', 'cork']],
    flounder: [[999, 'shrimp or mud minnow/mullet', 'bottom']],
    drum: [[999, 'cut crab or shrimp', 'bottom']],
    sheepshead: [[999, 'shrimp on structure, or under a cork', 'cork']]
  };
  const JIG_OZ = ['1/16', '1/8', '1/4', '3/8', '1/2'];
  // Bait on the bottom (shrimp, cut bait, crab) gets its own heavier sinker scale (DJ, Dec 9 "go"): a pick, like the jig cuts.
  const SINKER_OZ = ['1/8', '1/4', '1/2', '3/4', '1'];
  function baitLine(spot, c, config, opt) {
    const cfg = config || DEFAULT_CONFIG, sp = (cfg && cfg.species) || 'redfish', o = opt || {};
    if (c == null || c.waterF == null || !BAIT_BANDS[sp]) return null;
    const row = BAIT_BANDS[sp].find(([max]) => c.waterF <= max);
    const bait = row[1], rig = row[2];
    const { x } = factors(spot, c, cfg);
    const q = spot.depthQuality, known = q != null && q !== 'none' && spot.depthDeepFt != null;
    const measured = q === 'bluetopo' || q === 'chart';
    // Round to the 0.5 ft the card prints first, then cut, so the shown depth and the weight always agree.
    const fishFt = known ? Math.round(Math.min(spot.depthDeepFt, x.target) * 2) / 2 : null;
    const windAvg = o.windAvgMph != null ? o.windAvgMph : c.windMph;
    // Current only where the tide runs full AND it is moving that hour (a drain at slack has no current).
    const current = tideWeight(spot) === 1 && (c.tideStage === 'rising' || c.tideStage === 'falling');
    const heavy = windAvg >= 15 || current;
    const tier = fishFt == null ? null : (fishFt < 3 ? 0 : fishFt < 6 ? 1 : 2) + (heavy ? 1 : 0);
    const jig = tier == null ? '1/8-1/4 oz' : JIG_OZ[Math.min(JIG_OZ.length - 1, tier)] + ' oz';
    const sinker = tier == null ? '1/4-1/2 oz' : SINKER_OZ[Math.min(SINKER_OZ.length - 1, tier)] + ' oz';
    const hasPlastic = /plastic/.test(bait), hasBait = /shrimp|crab|cut bait|minnow|mullet/.test(bait);
    const weight = hasPlastic ? jig : sinker;
    const parts = [bait];
    if (rig === 'cork') { if (fishFt != null) parts.push(Math.min(4, Math.max(1.5, Math.round((fishFt - 1) * 2) / 2)) + ' ft leader'); }
    else if (hasPlastic && hasBait) parts.push(jig + ' jighead (bait: ' + sinker + ' sinker)');
    else parts.push(hasPlastic ? jig + ' jighead' : sinker + ' sinker');
    const ft = fishFt;
    const depthTxt = ft != null ? ' \u00b7 fish ~' + ft + ' ft' + (measured ? '' : ', depth interpolated') : '';
    return { text: parts.join(', ') + depthTxt, fishFt, weight, jig, sinker, heavy, current, bait, rig };
  }
  function seasonNote(species, month, day, zone) {
    const cs = (zone && SABINE_ZONES.indexOf(zone) >= 0 && BORDER_SEASON[species]) || (SPECIES[species] && SPECIES[species].closedSeason); if (!cs) return null;
    const v = month * 100 + day, a = cs.from[0] * 100 + cs.from[1], b = cs.to[0] * 100 + cs.to[1];
    return (a <= b ? v >= a && v <= b : v >= a || v <= b) ? cs.note : null;
  }
  function fitsSpecies(spot, species, waterF) { return speciesFit(spot, species, waterF) >= FIT_MIN; }

  function factors(spot, c, config) {
    const cfg = config || DEFAULT_CONFIG;
    const f = {};
    const x = {}; // intermediate values for explanations

    // depth
    const target = depthTarget(c.waterF, cfg, c.phase);
    const fit = Math.exp(-Math.pow((spot.depthDeepFt - target) / 2.2, 2));
    const grad = clamp((spot.depthDeepFt - spot.depthShallowFt) / 3);
    f.depth = 0.7 * fit + 0.3 * grad;
    x.target = target;

    // shelter. With a measured shoreline (spot.fetchByDir, 16 compass points, miles of open water looking upwind)
    // the upwind fetch replaces the hand-entered orientation and fetch: any open water past 0.5 mi upwind counts as
    // fully exposed, and the 4 mi fetch scale is the same as before. Without it, the hand-entered values are used.
    let onshore, ff;
    if (Array.isArray(spot.fetchByDir) && spot.fetchByDir.length === 16) {
      const up = spot.fetchByDir[Math.round((((c.windFromDeg % 360) + 360) % 360) / 22.5) % 16];
      onshore = clamp(up / 0.5); ff = clamp(up / 4); x.upwindMi = up;
    } else {
      onshore = Math.max(0, Math.cos(rad(angDiff(c.windFromDeg, spot.orientationDeg))));
      ff = clamp(spot.fetchMi / 4);
    }
    const sp = speciesOf(cfg);
    // Wind shelter (DJ, Dec 8; TPWD wind test, analysis/windtest): at 8-15 mph nets on wind-blown and sheltered shores
    // caught the same, so shelter is neutral below 15 mph and ramps in from 15 to full at 20 (boat: good to 15, home
    // above 20). No wind-side bonus (nets showed none). Flounder keep a mild shelter preference from 8 mph (they were
    // the one species with fewer fish on the wind-blown shore, 0.74x): up to 30% of the full penalty by 15 mph.
    let windF = clamp((c.windMph - SHELTER_FROM_MPH) / (SHELTER_FULL_MPH - SHELTER_FROM_MPH));
    if (((cfg && cfg.species) || 'redfish') === 'flounder') windF = Math.max(windF, FLOUNDER_MILD_SHELTER * clamp((c.windMph - 8) / (SHELTER_FROM_MPH - 8)));
    const exposure = onshore * windF * (0.4 + 0.6 * ff) * sp.exposureMult;
    f.shelter = 1 - exposure;
    x.onshore = onshore;

    // tide
    if (c.tideStage === 'unknown') f.tide = null; // no tide data loaded: left out of the score, not guessed
    else {
      const resp = TIDE_RESPONSE[spot.type][c.tideStage];
      const rangeF = 0.5 + 0.5 * clamp(c.tideRangeFt / 1.5);
      const drainBoost = spot.type === 'drain_mouth' || spot.type === 'cut' ? 0.8 + 0.2 * (spot.drain || 0) : 1;
      let tm = 1; const spk = (cfg && cfg.species) || 'redfish';
      // Research P4 (agency summary and guide lore; values are starting points).
      if (spk === 'flounder' && c.tideStage === 'rising') { tm = 1.15; x.tideNote = 'Rising tide: flounder move up onto the flats and drain edges to feed.'; }
      if (spk === 'redfish' && spot.type === 'lee_pocket' && c.tideStage === 'rising' && (c.phase === 'post' || c.phase === 'warming')) { tm = 1.2; x.tideNote = 'Rising push-up after a norther refills back lakes and bayous, and redfish follow it in.'; }
      if (spk === 'trout' && c.tideStage === 'slack') tm = 0.8;
      f.tide = clamp(resp * rangeF * drainBoost * tm);
    }

    // thermal
    if (c.waterF >= 64) f.thermal = 0.5;
    else {
      const sun = 1 - clamp(c.cloud);
      const shallow = spot.depthShallowFt <= 3 ? 1 : 0.5;
      f.thermal = clamp(BOTTOM_HEAT[spot.bottom] * sun * shallow * WINDOW_HEAT[c.window]);
    }

    // clarity
    const dirt = onshore * clamp(c.windMph / 18);
    const soft = spot.bottom === 'mud' ? 1 : spot.bottom === 'sand' || spot.bottom === 'mixed' ? 0.7 : 0.3;
    const s18c = s18Clarity((cfg && cfg.species) || 'redfish', c, dirt, soft, x);
    f.clarity = s18c != null ? s18c : 1;

    // species fit: feature type plus bottom, for the chosen species
    const spKey = (cfg && cfg.species) || 'redfish';
    f.species = clamp(0.65 * affinityOf(spKey, spot, c.waterF) + 0.35 * bottomFitOf(spKey, spot, c.waterF));
    x.coldGated = false;
    if (sp.coldGate && c.waterF < sp.coldGate.below && sp.coldGate.types.indexOf(spot.type) >= 0) { f.species = clamp(f.species * sp.coldGate.mult); x.coldGated = true; }

    // forage
    f.forage = clamp(sp.forage[spot.type] + (spot.bottom === 'grass' ? 0.1 : 0) + (spot.bottom === 'shell' ? 0.05 : 0));

    // front
    f.front = sp.frontFit[c.phase][spot.type];


    return { f, x };
  }

  // log entries: [{spotType, result}] result 0 none, 1 fish, 2 good
  function typeBias(log, species) {
    const out = {};
    (log || []).filter((e) => !species || !e.species || e.species === species).forEach((e) => {
      const b = out[e.spotType] || (out[e.spotType] = { trips: 0, hits: 0 });
      b.trips += 1; if (e.result >= 1) b.hits += 1;
    });
    Object.values(out).forEach((b) => {
      b.rate = (b.hits + 1) / (b.trips + 2);
      b.mult = clamp(1 + 0.3 * (b.rate - 0.5), 0.85, 1.15);
    });
    return out;
  }

  /* ---------- Research rules (Dec 5, 2026; DJ approved part 1 P1-P4, P6-P8 and part 2 Q1-Q10) ----------
   * Sources and confidence are in the Claude Docs "01 Fishing - Bay Planner species research" parts 1 and 2.
   * Each rule is a multiplier on the score with a plain-English note. Exact values are starting points for the
   * catch log to correct ("my pick" in the docs), not sourced numbers. P5 (four-tide day) is unchanged: no weight.
   * Context on the window (from buildDays): month, dom, duskOverlap, tideChanges, sunnyWarmDays, zone,
   * flounderRun ('on' | 'off' | 'unknown'). On the spot: passMi (miles to the nearest Gulf pass), fetchByDir. */
  const inRange = (m, d, a, b) => { const v = m * 100 + d, lo = a[0] * 100 + a[1], hi = b[0] * 100 + b[1]; return lo <= hi ? v >= lo && v <= hi : v >= lo || v <= hi; };
  // P2: month x feature type, from the five seasonal tables (upper coast). Months 1-12.
  const SEASON = {
    trout: [
      { months: [12, 1, 2], mult: { cut: 1.15, lee_pocket: 1.1, shell_edge: 1.05, flat_edge: 0.85 }, why: 'Winter: trout hold in deep guts, channels and deep mud and shell.' },
      { months: [3], mult: { flat_edge: 1.05, point: 1.05, shell_edge: 1.05 }, why: 'March: trout move back toward shorelines and shallows as water warms.' },
      { months: [4, 5, 6, 7, 8], mult: { flat_edge: 1.1, shell_edge: 1.05, point: 1.05 }, why: 'Spawning season: shallow grass and reef edges early and late.' },
      { months: [9, 10, 11], mult: { lee_pocket: 1.1, cut: 1.05 }, why: 'Fall: first cool weather pushes trout into deeper bayous and bay water.' }
    ],
    redfish: [
      { months: [3, 4, 5], mult: { flat_edge: 1.1, shell_edge: 1.05 }, why: 'Spring: redfish back on the flats, grass and shell edges.' },
      { months: [6, 7], mult: { flat_edge: 1.05, point: 1.05 }, why: 'Summer: shallow edges, feeding early, late and at night.' },
      { months: [8, 9, 10, 11], mult: { drain_mouth: 1.05, structure: 1.1 }, why: 'Late summer and fall: slot fish on edges and drains; bull reds stage at passes and jetties.' }
    ],
    flounder: [
      { months: [1, 2], mult: { cut: 1.1 }, why: 'Winter residents hold in deep holes and channels.' },
      { months: [3, 4, 5], mult: { drain_mouth: 1.1, point: 1.05 }, why: 'Spring: flounder return through the passes to drains, bayou mouths and mud shorelines.' },
      { months: [6, 7, 8, 9], mult: { drain_mouth: 1.05, lee_pocket: 1.05 }, why: 'Summer: spread through back bays, mud flats and drains.' }
    ],
    drum: [
      { months: [12, 1, 2, 3], mult: { cut: 1.15, structure: 1.15 }, why: 'Winter to March: big drum in channels, ship-channel edges and around jetties before the spawn.' },
      { months: [4, 5], mult: { flat_edge: 1.05 }, why: 'After the spawn drum spread back to flats and sloughs.' },
      { months: [6, 7, 8, 9], mult: { flat_edge: 1.05, lee_pocket: 1.05 }, why: 'Summer: small schools on shallow flats and muddy sloughs.' },
      { months: [10, 11], mult: { cut: 1.05 }, why: 'Fall: drum spread toward deeper water as it cools.' }
    ],
    sheepshead: [
      { months: [12, 1], mult: { structure: 1.1, shell_edge: 1.05 }, why: 'Winter: ship-channel pilings, jetties and deeper reefs.' },
      { months: [2, 3, 4], mult: { structure: 1.15 }, why: 'Peak season: jetties and passes before and during the spawn.' },
      { months: [5, 6, 7, 8, 9], mult: { structure: 1.05 }, why: 'Summer: docks, marinas, canals and bay reefs.' },
      { months: [10, 11], mult: { shell_edge: 1.05 }, why: 'Fall: back on bay reefs and pilings (inference, no source).' }
    ]
  };
  function research(spot, c, species) {
    // Each rule names the factor it is about (DJ, Dec 7: fold the bonuses into the factors instead of multiplying the
    // total). adj[factor] collects the rule strengths; scoreSpot applies them with adjustFactor. mult is the old
    // product, kept only as a summary of the rules' net push.
    const notes = [], adj = {}; let m = 1;
    const add = (factor, mult, t) => { if (mult === 1) return; m *= mult; (adj[factor] = adj[factor] || []).push(mult); notes.push({ k: 'research', t, neg: mult < 1, factor }); };
    if (!c.month) return { mult: 1, adj, notes };
    const mo = c.month, dom = c.dom || 1, type = spot.type, pass = spot.passMi;
    const deep = spot.depthDeepFt || 0, nearPass = (mi) => pass != null && pass <= mi;
    // P2 season
    const row = (SEASON[species] || []).find((r) => r.months.indexOf(mo) >= 0);
    if (row && row.mult[type]) add('species', row.mult[type], row.why);
    const sal = s18SalinityRule(species, c);
    if (sal) add('species', sal.mult, sal.why);
    if (species === 'trout') {
      // Q1 dusk spawn window, Apr-Sep: deep channel edges and deep grass-bed edges.
      if (mo >= 4 && mo <= 9 && c.duskOverlap && ((type === 'cut' && deep >= 6) || (type === 'flat_edge' && spot.bottom === 'grass' && deep >= 4))) add('species', 1.15, 'Dusk spawn window: trout gather on deep channel and grass-bed edges from an hour before sunset.');
      // Q2 front timing
      const sse = c.windFromDeg >= 90 && c.windFromDeg <= 200;
      if (c.hoursToFront != null && c.hoursToFront <= 24 && sse && c.windMph >= 8 && c.pressureTrend === 'falling') add('front', 1.1, 'Ahead of the front: south wind building and pressure falling, a strong trout bite window.');
      else if (c.hoursSinceFront != null && c.hoursSinceFront <= 48 && !(c.hoursSinceFront > 24 && c.pressureTrend === 'steady' && c.tideStage === 'rising')) {
        if (type === 'flat_edge') add('front', 0.85, 'Day 1-2 after the front: open flats go slow.');
        else if ((type === 'cut' || type === 'lee_pocket' || type === 'shell_edge') && deep >= 5) add('front', 1.05, 'Day 1-2 after the front: deep dark edges next to shallow warm-up water.');
      }
    }
    if (species === 'redfish') {
      // P8 below 59 F: weight shifts from flats to drains, bayou bends and lee pockets.
      if (c.waterF != null && c.waterF < 59) {
        if (type === 'flat_edge') add('species', 0.9, 'Water under 59 F: redfish leave the open flats for deeper refuge.');
        if (type === 'drain_mouth' || type === 'lee_pocket' || type === 'cut') add('species', 1.1, 'Water under 59 F: redfish move to drains, bayou bends and lee pockets.');
      }
      // Q4 winter warm-up and blowout
      if (c.sunnyWarmDays >= 3 && (type === 'flat_edge' || type === 'lee_pocket') && (spot.bottom === 'mud' || spot.bottom === 'grass')) add('thermal', 1.1, `${c.sunnyWarmDays} sunny days in the 70s since the front: redfish slide onto dark mud and grass flats.`);
      if (c.phase === 'post' && c.windMph >= 18 && (c.windFromDeg >= 290 || c.windFromDeg <= 70)) {
        if (type === 'cut' || type === 'lee_pocket') add('depth', 1.1, 'Hard-front blowout: guts and deep bayou shelves.');
        if (type === 'flat_edge') add('depth', 0.9, 'Hard-front blowout: flats drain out.');
      }
      // Q6 bull reds Sep-Oct at dusk; slot reds on flats late Oct
      if ((mo === 9 || mo === 10) && c.duskOverlap && (type === 'structure' || ((type === 'cut' || type === 'point') && nearPass(5)))) add('species', 1.15, 'Bull red dusk window at the jetties and pass channels (Sep-Oct).');
      if (mo === 10 && dom >= 15 && type === 'flat_edge') add('forage', 1.05, 'Late October: slot reds on flats along shrimp and mullet routes out of marsh drains.');
    }
    if (species === 'flounder' && (type === 'cut' || type === 'structure')) {
      // P1 + Q7: fall run from the first front with a 7 F water drop after Oct 1, through Jan 31; closer to a pass ranks higher.
      if (c.flounderRun === 'on' && pass != null) add('species', 1 + 0.25 * clamp(1 - pass / 15), `Fall run is on: flounder funnel through channels toward the passes (${pass.toFixed(1)} mi to the nearest pass).`);
    }
    if (species === 'drum') {
      // Q5: extra mid-bay reef weight Mar-Jun (P6's Feb-Mar channel and jetty boost is in the season table).
      if (mo >= 3 && mo <= 6 && midBay(spot)) add('species', 1.1, 'Mar-Jun: black drum work mid-bay oyster reefs.');
    }
    if (species === 'sheepshead' && mo >= 2 && mo <= 4) {
      // P7 jetty and pass boost; Q10 three days after an early-spring warm front.
      if (type === 'cut' && nearPass(3)) add('species', 1.1, 'Feb-Apr: sheepshead gather at the passes to spawn.');
      if ((type === 'structure' || nearPass(3)) && c.phase === 'warming') add('front', 1.1, 'Days after an early-spring warm-up: sheepshead stack on the jetties.');
    }
    if (c.zone && MID_ZONES.indexOf(c.zone) >= 0) {
      // R6 back lakes stay clear and calm on windy and post-front days: the north-wind fallback (Gray columns).
      if (enclosed(spot) && (c.windMph >= 15 || c.phase === 'post')) add('clarity', 1.1, 'Back lake: stays clearer than the open bay on a windy or post-front day.');
      // R8 wind over tide: blown-out water, fish stay deep until the tide returns (score drops tide; see scoreSpot).
      if (northBlowout(c)) {
        if ((type === 'cut' || type === 'drain_mouth') && deep >= 4) add('depth', 1.1, 'North wind has blown the water out: fish hold in the deep drains and cuts into the back lakes.');
        if (type === 'flat_edge') add('depth', 0.9, 'North wind has blown the water out: flats are too shallow.');
      }
    }
    if (c.zone && SABINE_ZONES.indexOf(c.zone) >= 0 && species === 'trout') {
      // SB1 fresh-water flag (Sabine or Neches at or above its 90th flow percentile): trout leave the north end and the
      // rivers for the saltier south-end reefs, ship channel and jetties. Reds and flounder barely change (Colburn columns).
      if (c.riverHigh) {
        if (c.zone === 'sabine_north') add('species', 0.85, 'River running high: fresh water pushes trout out of the north end of Sabine Lake.');
        else if (type === 'shell_edge' || type === 'cut' || type === 'structure') add('species', 1.1, 'River running high: trout stack on the saltier south-end reefs, ship channel and jetties.');
        // SB2: an incoming tide brings salt water and bait in during a fresh spell (one guide; low weight).
        if (c.zone !== 'sabine_north' && c.tideStage === 'rising') add('tide', 1.05, 'Incoming tide during a fresh spell brings saltier water and bait in from the Gulf.');
      }
      // SB4: summer trout bite moves from the lake to the pass channel and jetties (TPWD Sabine Lake Marine Lab creel).
      if (mo >= 6 && mo <= 8 && c.zone === 'sabine_pass' && (type === 'cut' || type === 'structure')) add('species', 1.1, 'Summer: the Sabine trout bite moves to the ship channel and jetties.');
    }
    // Q3 Galveston bay choice by tide type (zone preference only; P5 highlight unchanged).
    if (c.tideChanges != null && c.zone) {
      if (c.tideChanges >= 4 && ['west_bay', 'bolivar_east', 'lower_gb'].indexOf(c.zone) >= 0) add('tide', 1.05, 'Four-tide day: a guide rule favors West Bay, East Bay and the lower bay.');
      if (c.tideChanges === 2 && c.zone === 'upper_gb') add('tide', 1.05, 'Two-tide day: a guide rule favors the upper bay.');
      if (c.tideChanges <= 1 && c.zone === 'trinity') add('tide', 1.05, 'One long tide: a guide rule favors Trinity Bay.');
    }
    // Q9 bait calendar (light nudge; not for sheepshead, which graze structure).
    if (species !== 'sheepshead') {
      if (inRange(mo, dom, [5, 20], [7, 31]) && (type === 'drain_mouth' || type === 'cut') && c.tideStage === 'falling') add('forage', 1.05, 'Brown shrimp run: falling tide pulls them out of the marsh drains.');
      if (inRange(mo, dom, [10, 15], [11, 25]) && (c.zone === 'bolivar_east' || c.zone === 'trinity') && type === 'cut' && (c.phase === 'post' || c.phase === 'warming')) add('forage', 1.05, 'White shrimp leave the marsh after fronts: open bay off the marsh cuts.');
      if (inRange(mo, dom, [10, 20], [12, 31]) && (type === 'point' || type === 'structure' || (type === 'cut' && nearPass(5)))) add('forage', 1.05, 'Mullet run: shorelines and passes.');
    }
    // N1-N3 night rules (DJ picked Dec 8; starting values, low confidence until the catch log has night trips).
    if (c.night) {
      const dark = c.moonLight != null && c.moonLight < 0.3, calm = c.windMph < 10, bare = spot.bottom !== 'grass';
      // N1 trout: Aransas telemetry (Moulton et al. 2017) shows trout moving about 3.6x more at night and using bare bottom.
      if (species === 'trout') add('species', bare ? 1.05 : 0.9, bare ? 'Night: trout roam and feed over bare bottom (Aransas telemetry).' : 'Night: trout leave grass beds for bare bottom (Aransas telemetry).');
      // N2 flounder: dark, calm nights put flounder on the shallow edges (TPWD gig survey; gig guides).
      if (species === 'flounder' && (spot.depthShallowFt || 0) <= 3) {
        if (dark && calm) add('species', 1.15, 'Dark, calm night: flounder lie up in the shallows to feed.');
        else if (c.moonLight != null && c.moonLight >= 0.6) add('species', 0.95, 'Bright moon: flounder are spookier in the shallows.');
      }
      // N3 moon: bright moonlight spreads trout and reds out; dark nights concentrate them on moving water.
      if ((species === 'trout' || species === 'redfish') && dark && c.tideStage !== 'slack' && (type === 'cut' || type === 'drain_mouth' || type === 'point')) add('tide', 1.05, 'Dark night with moving water: fish hold where current funnels bait.');
    }
    return { mult: m, adj, notes };
  }

  // Q8 flounder gigging night check for 20:00-23:00: dark, calm and the water not blown in.
  // hours: hourly rows for 20-23; illum 0-1; levelOffsetFt: measured minus predicted (today only, else null).
  function gigNight(hours, illum, levelOffsetFt) {
    if (!hours || !hours.length) return null;
    const w = mean(hours.map((h) => h.windMph));
    const dark = illum < 0.3, calm = w < 10, level = levelOffsetFt == null ? null : levelOffsetFt <= 0.5;
    return { ok: dark && calm && level !== false, dark, calm, level, windMph: w, illum };
  }

  /* A rule boost closes part of the factor's gap to 1: the share is 2x the old bonus (a 1.15 rule closes 30% of
   * the gap, capped at all of it). A penalty scales the factor down (0.9 -> x0.9). The factor stays in 0-1, so the
   * weighted total can never pass 100 and nothing is cut off. */
  function adjustFactor(v, mult) {
    if (v == null) return v;
    if (mult >= 1) return clamp(v + (1 - v) * Math.min(1, 2 * (mult - 1)));
    return clamp(v * mult);
  }

  // Catch log: fish count -> the 0/1/2 result the ranking learns from (0 skunked, 1 fish, 2 five or more; judgment call).
  function catchResult(count) { return count >= 5 ? 2 : count >= 1 ? 1 : 0; }
  // Side fished vs the wind (DJ's "windward / lee" pick): the side whose face points within 67.5 deg of where the wind
  // comes from is windward (wind blows onto it); within 67.5 deg of where it goes is lee; else crosswind.
  const SIDE_DEG = { N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 };
  function sideVsWind(side, windFromDeg, windMph) {
    if (!side || SIDE_DEG[side] == null || windFromDeg == null || !(windMph >= 3)) return null;
    const d = angDiff(SIDE_DEG[side], windFromDeg);
    return d <= 67.5 ? 'windward' : d >= 112.5 ? 'lee' : 'crosswind';
  }
  function catchCsv(log, spotName) {
    // Forecast columns = what the page predicted at logging; meas* = what the NOAA gauges read (filled in by the hourly run).
    const cols = ['fishedAt', 'hoursFished', 'spot', 'spotType', 'zone', 'lat', 'lng', 'species', 'count', 'stoppedNoFish', 'kept', 'biggestIn', 'lure', 'notes', 'sideFished', 'sideSuggested', 'sideBackup', 'sideRule', 'sideMatch', 'sideVsWind', 'measSideVsWind',
      'windMph', 'windFromDeg', 'waterF', 'tideStage', 'pressureTrend', 'frontPhase', 'score',
      'measWindMph', 'measWindFromDeg', 'measGustMph', 'measWaterF', 'measTideStage', 'measTideChangeFt', 'measStations'];
    const q = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const rows = (log || []).map((e) => {
      const c = e.conditions || {}, m = e.measured || {}, mw = m.wind || {}, mt = m.tide || {}, mf = m.water || {};
      const v = { fishedAt: e.fishedAt || e.at, spot: e.spotName || (spotName ? spotName(e.spotId) : '') || e.spotId, spotType: e.spotType, zone: e.zone, species: e.species,
        count: e.count != null ? e.count : '', kept: e.kept, biggestIn: e.biggestIn, lure: e.lure, notes: e.notes,
        hoursFished: e.hoursFished, lat: e.lat, lng: e.lng, stoppedNoFish: e.stoppedNoFish ? 'yes' : '', sideFished: e.sideFished, sideSuggested: e.sideSuggested, sideBackup: e.sideBackup, sideRule: e.sideRule, sideMatch: e.sideMatch, sideVsWind: e.sideVsWind, measSideVsWind: m.sideVsWind,
        windMph: c.windMph, windFromDeg: c.windFromDeg, waterF: c.waterF, tideStage: c.tideStage, pressureTrend: c.pressureTrend, frontPhase: c.frontPhase, score: c.score,
        measWindMph: mw.mph, measWindFromDeg: mw.fromDeg, measGustMph: mw.gustMph, measWaterF: mf.f, measTideStage: mt.stage, measTideChangeFt: mt.changeFt,
        measStations: [mw.station, mf.station, mt.station].filter(Boolean).join(' ') };
      return cols.map((k) => q(v[k])).join(',');
    });
    return [cols.join(',')].concat(rows).join('\n') + '\n';
  }

  function scoreSpot(spot, cond, config, bias) {
    const cfg = config || DEFAULT_CONFIG;
    const { f, x } = factors(spot, cond, cfg);
    const rs0 = research(spot, cond, cfg.species || 'redfish');
    const adj = Object.assign({}, rs0.adj);
    // Your fished-it results and logged catches by spot type (typeBias, 0.85-1.15) move species fit like a rule does.
    if (bias && bias[spot.type] && bias[spot.type].mult !== 1) adj.species = (adj.species || []).concat([bias[spot.type].mult]);
    const before = Object.assign({}, f);
    Object.keys(adj).forEach((k) => { if (f[k] != null) f[k] = adj[k].reduce((v, mm) => adjustFactor(v, mm), f[k]); });
    x.adjusted = Object.keys(adj).filter((k) => before[k] != null).map((k) => ({ factor: k, from: before[k], to: f[k] }));
    // R8: after a north blowout the tide table doesn't say where the water is, so tide is left out of the score.
    if (f.tide != null && cond.zone && MID_ZONES.indexOf(cond.zone) >= 0 && northBlowout(cond)) { f.tide = null; x.tideOff = true; }
    const W = Object.assign({}, cfg.weights);
    if (W.tide != null) W.tide *= tideWeight(spot);
    const used = Object.keys(W).filter((k) => f[k] != null);
    const sumW = used.reduce((s, k) => s + W[k], 0) || 1;
    let raw = 0;
    const parts = {};
    Object.keys(W).forEach((k) => {
      if (f[k] == null) { parts[k] = { value: null, weight: 0, points: 0, missing: true, off: k === 'tide' && !!x.tideOff }; return; }
      parts[k] = { value: f[k], weight: W[k], points: (W[k] * f[k] / sumW) * 100 };
      raw += parts[k].points;
    });
    const rs = rs0;
    const mult = 1; // no multiplier on the total any more; rules and your results move their factor instead
    const score = clamp(raw / 100) * 100;
    // Data age in years. Survey layers carry their year; rebuilt-weekly sources ("weekly", "current") are age 0.
    // (344 of 499 spots carried those words, so this was NaN and every one of them showed Low.)
    const vint = Number(spot.vintage);
    const age = Number.isFinite(vint) && vint > 1900 ? Math.max(0, (cfg.year || new Date().getFullYear()) - vint) : 0;
    const conf = clamp(1 - 0.08 * cond.horizonDays - 0.07 * age) * (cond.night ? 0.6 : 1); // night model is new
    // Found spots nobody has checked (status "unverified") top out at Medium (Fable review, Dec 8): only claim what the data backs.
    let confidence = conf >= 0.75 ? 'High' : conf >= 0.55 ? 'Medium' : 'Low';
    if (confidence === 'High' && spot.status === 'unverified') confidence = 'Medium';
    return {
      spot, score, raw, mult, parts,
      confidence,
      confidenceValue: conf, dataAgeYears: age,
      why: explain(spot, cond, f, x, cfg).concat(rs.notes), researchMult: rs.mult,
      warn: warnings(spot, cond, x, cfg)
    };
  }

  function explain(spot, c, f, x, cfg) {
    const out = [];
    const wind = `${Math.round(c.windMph)} mph ${dirName(c.windFromDeg)}`;
    const faces = dirName(spot.orientationDeg);
    if (x.upwindMi != null) {
      const up = x.upwindMi >= 15 ? '15+' : x.upwindMi < 0.1 ? 'under 0.1' : x.upwindMi.toFixed(1);
      if (c.windMph >= SHELTER_FROM_MPH && f.shelter >= 0.75) out.push({ k: 'shelter', t: `Sheltered from the ${wind} wind: ${up} mi of open water upwind (measured from the shoreline).` });
      if (f.shelter < 0.45) out.push({ k: 'shelter', t: `Exposed: ${up} mi of open water upwind of the ${wind} wind.`, neg: true });
    } else {
      if (c.windMph >= SHELTER_FROM_MPH && f.shelter >= 0.75) out.push({ k: 'shelter', t: `Sheltered from the ${wind} wind; its open water faces ${faces}.` });
      if (f.shelter < 0.45) out.push({ k: 'shelter', t: `Exposed. Open water faces ${faces}, into the ${wind} wind.`, neg: true });
    }
    const spn = speciesOf(cfg);
    if (x.coldGated) out.push({ k: 'species', t: spn.coldGate.text, neg: true });
    if (f.tide == null) { if (x.tideOff) out.push({ k: 'tide', t: 'Tide left out: the north wind has blown the water out, so the tide table does not say where the water is.' }); }
    else if (f.tide >= 0.75) {
      const t = spot.type === 'drain_mouth' ? (c.tideStage === 'falling' ? 'Falling tide pulls bait out of the drain.' : 'Moving water at the drain mouth.')
        : spot.type === 'cut' ? 'Moving water funnels bait through the cut.'
        : `${c.tideStage === 'rising' ? 'Rising' : 'Falling'} tide keeps bait moving along the edge.`;
      out.push({ k: 'tide', t });
    } else if (f.tide < 0.4 && tideWeight(spot) === 1) out.push({ k: 'tide', t: 'Slack or weak tide here; expect a slow bite.', neg: true });
    if (f.depth >= 0.75) out.push({ k: 'depth', t: `${spot.depthDeepFt} ft on the deep side next to ${spot.depthShallowFt} ft shallows, a good fit for ${Math.round(c.waterF)}°F water.` });
    else if (f.depth < 0.4) out.push({ k: 'depth', t: `Depth is a poor match for ${Math.round(c.waterF)}°F water (model prefers about ${x.target} ft on the deep side).`, neg: true });
    if (c.waterF < 64 && f.thermal >= 0.55) out.push({ k: 'thermal', t: `Dark ${spot.bottom} bottom in shallow water warms first in the sun.` });
    if (x.ntu != null) {
      const state = x.ntu < 10 ? 'clear' : x.ntu < 35 ? 'normal' : x.ntu < 80 ? 'stained' : 'muddy';
      const name = S18_SPECIES[(cfg && cfg.species) || 'redfish'];
      if (f.clarity < 0.85) out.push({ k: 'clarity', t: `Water likely ${state} here (about ${x.ntu} NTU): TPWD nets catch fewer ${name} in water this ${x.ntu < 15 ? 'clear' : 'dirty'}.`, neg: true });
      else if (x.clarityMult >= 1.1) out.push({ k: 'clarity', t: `Water likely ${state} here (about ${x.ntu} NTU): TPWD nets catch more ${name} in water like that.` });
    }
    const ph = { pre: 'Pre-front feeding window.', post: 'Right after a front: fish tend to hold deep and sheltered.', warming: 'Warming trend after a front: shallow edges next to deep water.', stable: 'Stable pattern; edges and flats are fair game.' }[c.phase];
    if (f.front >= 0.8 || f.front <= 0.4) out.push({ k: 'front', t: ph, neg: f.front <= 0.4 });
    // order: positives first, keep 4
    const pos = out.filter((o) => !o.neg), neg = out.filter((o) => o.neg);
    return pos.slice(0, 3).concat(neg.slice(0, 2));
  }

  function warnings(spot, c, x, cfg) {
    const w = [];
    const s = boatStatus(c.windMph, cfg.boat);
    if (s === 'stay') w.push(`Wind at ${Math.round(c.windMph)} mph is above your stay-home line (${cfg.boat.amberMph} mph).`);
    return w;
  }

  function rankSpots(spots, cond, config, bias, n) {
    const cfg = config || DEFAULT_CONFIG;
    const scored = spots.map((s) => scoreSpot(s, cond, cfg, bias));
    scored.sort((a, b) => b.score - a.score);
    return typeof n === 'number' ? scored.slice(0, n) : scored;
  }

  /* ---------- Fetch from the shoreline (added Dec 5, 2026) ----------
   * lines: [[[lat, lng], ...], ...] shoreline polylines. Casts 16 rays (N, NNE, ...) from the spot and returns the
   * miles of open water to the first shoreline crossing, capped at maxMi. Flat-earth projection, fine at bay scale. */
  function fetchByDir(lat, lng, lines, maxMi) {
    const cap = maxMi || 15;
    const kx = 69.17 * Math.cos(rad(lat)), ky = 69.05;
    const segs = [];
    (lines || []).forEach((l) => {
      for (let i = 0; i < l.length - 1; i++) {
        const ax = (l[i][1] - lng) * kx, ay = (l[i][0] - lat) * ky, bx = (l[i + 1][1] - lng) * kx, by = (l[i + 1][0] - lat) * ky;
        if (Math.min(ax, bx) > cap || Math.max(ax, bx) < -cap || Math.min(ay, by) > cap || Math.max(ay, by) < -cap) continue;
        segs.push([ax, ay, bx, by]);
      }
    });
    const out = [];
    for (let k = 0; k < 16; k++) {
      const dx = Math.sin(rad(k * 22.5)), dy = Math.cos(rad(k * 22.5));
      let best = cap;
      for (const [ax, ay, bx, by] of segs) {
        const ex = bx - ax, ey = by - ay, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = (ax * ey - ay * ex) / den, u = (ax * dy - ay * dx) / den;
        if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
      }
      out.push(Math.round(best * 100) / 100);
    }
    return out;
  }

  /* ---------- Pressure check on detected fronts (display only) ----------
   * For each front hour, the pressure change from 6 h before to 12 h after (hPa). A real cold front usually
   * shows a trough then a sharp rise; null when pressure is missing. */
  function frontChecks(hourly, fronts, past) {
    const p = Array.isArray(past) ? past : [], all = p.concat(hourly || []);
    return (fronts || []).map((h) => {
      const i = h + p.length; // fronts before day 0 have negative hours
      const before = all.slice(Math.max(0, i - 6), i + 1).map((x) => x.pressure).filter((v) => v != null);
      const after = all.slice(Math.max(0, i), i + 13).map((x) => x.pressure).filter((v) => v != null);
      if (!before.length || !after.length) return { h, riseHpa: null, confirmed: null };
      const rise = Math.max(...after) - Math.min(...before);
      return { h, riseHpa: Math.round(rise * 10) / 10, confirmed: rise >= 3 };
    });
  }

  /* ---------- Sun and moon (display only) ----------
   * Sunrise/sunset: NOAA solar position equations (about 1 min accuracy). Moon: age from the mean synodic month
   * since the 2000-01-06 18:14 UTC new moon (about half a day accuracy), illumination from the age. */
  function sunTimes(dateUtcMidnightMs, lat, lng) {
    const jd = dateUtcMidnightMs / 86400000 + 2440587.5 + 0.5, T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360, M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289;
    const om = 125.04 - 1934.136 * T, lam = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(om));
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60, eps = eps0 + 0.00256 * Math.cos(rad(om));
    const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lam)));
    const y = Math.tan(rad(eps / 2)) ** 2;
    const eqt = 4 * (180 / Math.PI) * (y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M)) + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0)) - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M)));
    const ha = Math.acos(Math.cos(rad(90.833)) / (Math.cos(rad(lat)) * Math.cos(decl)) - Math.tan(rad(lat)) * Math.tan(decl)) * 180 / Math.PI;
    const noonMin = 720 - 4 * lng - eqt;
    return { riseMs: dateUtcMidnightMs + (noonMin - 4 * ha) * 60000, setMs: dateUtcMidnightMs + (noonMin + 4 * ha) * 60000 };
  }
  // Moon altitude in degrees (low-precision lunar position, about 1 degree; same approach as the SunCalc library).
  function moonAltitude(ms, lat, lng) {
    const dd = ms / 86400000 - 10957.5, L = rad(218.316 + 13.176396 * dd), M = rad(134.963 + 13.064993 * dd), F = rad(93.272 + 13.229350 * dd);
    const l = L + rad(6.289) * Math.sin(M), b = rad(5.128) * Math.sin(F), e = rad(23.4397);
    const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l));
    const dec = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
    const H = rad(280.16 + 360.9856235 * dd) + rad(lng) - ra, phi = rad(lat);
    return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)) * 180 / Math.PI;
  }
  function moonPhase(ms) {
    const SYN = 29.530588853, age = ((((ms - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % SYN) + SYN) % SYN;
    const illum = (1 - Math.cos((2 * Math.PI * age) / SYN)) / 2;
    const name = age < 1.85 ? 'New' : age < 5.54 ? 'Waxing crescent' : age < 9.23 ? 'First quarter' : age < 12.92 ? 'Waxing gibbous'
      : age < 16.61 ? 'Full' : age < 20.3 ? 'Waning gibbous' : age < 23.99 ? 'Last quarter' : age < 27.68 ? 'Waning crescent' : 'New';
    return { ageDays: Math.round(age * 10) / 10, illum: Math.round(illum * 100) / 100, name };
  }

  /* Where to fish on a spot's saved outline (DJ, Dec 8). Pure geometry in miles, no map or zoom involved.
   * pin {lat, lng}; shape = { pts, closed, in } or { lines }; opts: brightDeg (compass direction the lit face looks
   * toward), dimDeg (optional second face, drawn dim), maxMi (0.3: nothing farther from the pin is lit, so the fish
   * always sits by its number).
   *  - Patch outlines (reef, grass) carry in: 'R' = interior on the right walking the points. A segment faces a
   *    direction when its outward normal is within 70 degrees of it.
   *  - Open lines (channel edges, banks, jetties) have no inside: a point counts when it lies within 70 degrees of
   *    the direction as seen from the pin.
   * The run nearest the pin wins. Returns { bright, dim, fish, onEdge }: runs are [[lat, lng], ...] or null; fish is
   * the middle of the bright run, or a point 150 ft off the pin toward brightDeg when no stretch qualifies. */
  function zoneGlow(pin, shape, opts) {
    const o = opts || {}, maxMi = (o.maxMi || 0.3) * 0.98, kx = 69.17 * Math.cos(rad(pin.lat)), ky = 69.05;
    const toXY = (q) => [(q[1] - pin.lng) * kx, (q[0] - pin.lat) * ky], toLL = (p) => [pin.lat + p[1] / ky, pin.lng + p[0] / kx];
    const gap = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
    const lenOf = (r) => { let n = 0; for (let i = 1; i < r.length; i++) n += Math.hypot(r[i][0] - r[i - 1][0], r[i][1] - r[i - 1][1]); return n; };
    const nearOf = (r) => { let d = Infinity; for (let i = 1; i < r.length; i++) d = Math.min(d, segDist(r[i - 1], r[i])); return d; };
    function segDist(a, b) { const ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey, t = L ? Math.max(0, Math.min(1, -(a[0] * ex + a[1] * ey) / L)) : 0; return Math.hypot(a[0] + ex * t, a[1] + ey * t); }
    // Cut a segment to the part inside the maxMi circle around the pin (null when it lies outside).
    function clip(a, b) {
      const ex = b[0] - a[0], ey = b[1] - a[1], A = ex * ex + ey * ey; if (!A) return Math.hypot(a[0], a[1]) <= maxMi ? [a, b] : null;
      const B = 2 * (a[0] * ex + a[1] * ey), C = a[0] * a[0] + a[1] * a[1] - maxMi * maxMi, D = B * B - 4 * A * C; if (D < 0) return null;
      const q = Math.sqrt(D), t0 = Math.max(0, (-B - q) / (2 * A)), t1 = Math.min(1, (-B + q) / (2 * A)); if (t1 <= t0) return null;
      return [[a[0] + ex * t0, a[1] + ey * t0], [a[0] + ex * t1, a[1] + ey * t1]];
    }
    let deg0 = 0; const bearing = (x, y) => (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
    const parts = !shape ? [] : (shape.lines || (shape.pts && shape.pts.length > 1 ? [shape.pts] : [])).map((l) => l.map(toXY));
    const patch = !!(shape && shape.in === 'R' && !shape.lines);
    function runsFacing() {
      const runs = [];
      parts.forEach((px) => {
        let run = null;
        for (let i = 1; i < px.length; i++) {
          const a = px[i - 1], b = px[i], ex = b[0] - a[0], ey = b[1] - a[1];
          let ok;
          if (patch) ok = gap(bearing(-ey, ex), deg0) <= 70; // outward normal = left of travel (inside is on the right)
          else { const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; ok = Math.hypot(mx, my) < 0.01 || gap(bearing(mx, my), deg0) <= 70; }
          const c = ok ? clip(a, b) : null;
          if (c) { if (run && Math.hypot(run[run.length - 1][0] - c[0][0], run[run.length - 1][1] - c[0][1]) < 1e-9) run.push(c[1]); else { if (run) runs.push(run); run = [c[0], c[1]]; } }
          else if (run) { runs.push(run); run = null; }
        }
        if (run) runs.push(run);
      });
      return runs.filter((r) => lenOf(r) >= 0.01);
    }
    function pick(d) {
      if (d == null) return null; deg0 = d;
      let best = null, bd = Infinity, bl = 0;
      runsFacing().forEach((r) => { const n = nearOf(r), l = lenOf(r); if (n < bd - 0.01 || (Math.abs(n - bd) <= 0.01 && l > bl)) { best = r; bd = n; bl = l; } });
      return best;
    }
    // No side picked (brightDeg null) and nearMi given: the stretch of outline within nearMi of the pin, nearest run
    // first. It marks the edge the pin was scored on, without claiming a side (DJ, Dec 9).
    function nearest(rMi) {
      const runs = [];
      parts.forEach((px) => {
        let run = null;
        for (let i = 1; i < px.length; i++) {
          const a = px[i - 1], b = px[i], ex = b[0] - a[0], ey = b[1] - a[1], A = ex * ex + ey * ey; let c = null;
          if (A) { const B = 2 * (a[0] * ex + a[1] * ey), C = a[0] * a[0] + a[1] * a[1] - rMi * rMi, D = B * B - 4 * A * C;
            if (D >= 0) { const q = Math.sqrt(D), t0 = Math.max(0, (-B - q) / (2 * A)), t1 = Math.min(1, (-B + q) / (2 * A)); if (t1 > t0) c = [[a[0] + ex * t0, a[1] + ey * t0], [a[0] + ex * t1, a[1] + ey * t1]]; } }
          if (c) { if (run && Math.hypot(run[run.length - 1][0] - c[0][0], run[run.length - 1][1] - c[0][1]) < 1e-9) run.push(c[1]); else { if (run) runs.push(run); run = [c[0], c[1]]; } }
          else if (run) { runs.push(run); run = null; }
        }
        if (run) runs.push(run);
      });
      let best = null, bd = Infinity;
      runs.filter((r) => lenOf(r) >= 0.01).forEach((r) => { const n = nearOf(r); if (n < bd) { best = r; bd = n; } });
      return best;
    }
    const near = o.brightDeg == null && o.nearMi ? nearest(Math.min(o.nearMi, maxMi)) : null;
    const bright = near || pick(o.brightDeg), dim = o.dimDeg != null ? pick(o.dimDeg) : null;
    let fish;
    if (near) { // the fish goes on the point of that stretch closest to the pin
      let bd = Infinity; fish = near[0];
      for (let i = 1; i < near.length; i++) { const a = near[i - 1], b = near[i], ex = b[0] - a[0], ey = b[1] - a[1], L = ex * ex + ey * ey, t = L ? Math.max(0, Math.min(1, -(a[0] * ex + a[1] * ey) / L)) : 0, q = [a[0] + ex * t, a[1] + ey * t], d = Math.hypot(q[0], q[1]); if (d < bd) { bd = d; fish = q; } }
    } else if (bright) { const half = lenOf(bright) / 2; let n = 0; fish = bright[0]; for (let i = 1; i < bright.length; i++) { const d = Math.hypot(bright[i][0] - bright[i - 1][0], bright[i][1] - bright[i - 1][1]); if (n + d >= half) { const f = d ? (half - n) / d : 0; fish = [bright[i - 1][0] + (bright[i][0] - bright[i - 1][0]) * f, bright[i - 1][1] + (bright[i][1] - bright[i - 1][1]) * f]; break; } n += d; } }
    else { const r = rad(o.brightDeg || 0), off = o.brightDeg != null ? 0.03 : 0; fish = [Math.sin(r) * off, Math.cos(r) * off]; }
    return { bright: bright ? bright.map(toLL) : null, dim: dim ? dim.map(toLL) : null, fish: toLL(fish), onEdge: !!bright, near: !!near };
  }

  return {
    fetchByDir, zoneGlow, frontChecks, sunTimes, moonPhase, moonAltitude, NIGHT, gigNight, research, adjustFactor, catchResult, catchCsv, sideVsWind, speciesFit, fitsSpecies, FIT_MIN, seasonNote, baitLine,
    DEFAULT_CONFIG, FACTOR_LABELS, TYPE_LABEL, WINDOWS, SPECIES, SPECIES_LIST,
    detectFronts, tideAt, tideDay, buildDays, boatStatus, boatBorderline, typeBias,
    scoreSpot, rankSpots, dirName, vecMeanDeg, angDiff
  };
});
