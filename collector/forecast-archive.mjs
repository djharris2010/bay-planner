// Forecast archive (DJ, Dec 7 2026): after each hourly collect on main, save a slim copy of what the page forecast,
// so the daily check (collector/forecast-check.mjs) can compare it with what actually happened. Saved as a GitHub
// Actions artifact (kept 35 days), not committed, so the repo does not grow. Runs through ARCHIVE_UNTIL, then stops.
// Kept per zone: NWS issue time, hourly wind/air/pressure (NWS-covered hours only), tide table, projected water temp,
// live water level vs table, and per day: 06-17 average wind, boat call, high/low air, and the day score
// (top-5 average of the zone's suggested spots, trout or redfish, best window) with the top spot.
// Usage: node collector/forecast-archive.mjs [outDir]   (default .cache/forecast-archive)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { prepareSpots, scoreBest, ALERT_SPECIES } from './alert.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const P = createRequire(import.meta.url)('../site/js/engine.js');
export const ARCHIVE_UNTIL = '2027-01-07';   // DJ: 30 days from Dec 7, 2026 (local date, inclusive of Jan 6)
const r1 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 10) / 10);

export function slimForecast({ config, data, candidates = [], shoreLines = null, dayScores = true }) {
  const prep = dayScores && candidates.length ? prepareSpots({ config, data, candidates, shoreLines }) : null;
  const off = prep ? prep.off : 0;
  const boat = config.boat || P.DEFAULT_CONFIG.boat;
  const out = { v: 1, generatedAt: data.generatedAt, startDate: data.startDate, boat: { greenMph: boat.greenMph, amberMph: boat.amberMph }, areas: {} };
  for (const a of config.areas) {
    const d = data.areas && data.areas[a.id];
    if (!d) continue;
    const src = d.sources || {};
    const z = {
      issued: (src.forecast && src.forecast.issued) || null,
      tideStation: (src.tides && src.tides.station) || null,
      waterTempStation: (src.waterTemp && src.waterTemp.station) || null,
      waterTempNowF: (src.waterTemp && src.waterTemp.f) ?? null,
      waterLevel: d.waterLevel ? { station: d.waterLevel.station, t: d.waterLevel.t, offsetFt: d.waterLevel.offsetFt } : null,
      tideOffset: d.tideOffset || null,
      // [hour from startDate 00:00 local, wind mph, wind from deg, air F, pressure hPa]; hours NWS did not cover are dropped.
      hourly: (d.hourly || []).filter((h) => h.known !== false).map((h) => [h.h, r1(h.windMph), h.windFrom ?? null, h.airF ?? null, r1(h.pressure)]),
      tides: (d.tides || []).map((t) => (t.ftTable != null ? [t.t, t.type, t.ft, t.ftTable] : [t.t, t.type, t.ft])),
      waterF: d.waterF || null,
      days: []
    };
    if (d.hourly) {
      const built = P.buildDays({ hourly: d.hourly, past: d.past || [], tides: d.tides || [], waterF: d.waterF || [null] },
        { boat, fishingWindow: config.fishingWindow, startDate: data.startDate, center: a.center, utcOffsetH: off, zone: a.id, riverHigh: (data.rivers || []).some((r) => (r.zones || []).includes(a.id) && r.pct != null && r.pct >= 90), flounderRun: d.flounderRun || null });
      const zoneSpots = prep ? prep.spots.filter((s) => s.area === a.id) : [];
      built.days.forEach((day, di) => {
        const row = { d: di, windAvg: r1(day.summary.windAvgMph), boat: day.summary.boat, hiF: day.summary.hiF, loF: day.summary.loF };
        if (zoneSpots.length) {
          const best = [];
          for (const s of zoneSpots) {
            let top = null;
            for (const win of Object.keys(P.WINDOWS)) {
              const c = day.windows[win];
              if (!c || c.waterF == null) continue;
              for (const sp of ALERT_SPECIES) {
                if (!P.fitsSpecies(s, sp, c.waterF)) continue;
                const r = scoreBest(s, c, { ...prep.cfg, species: sp }, prep.fetchFor, s.passMi);
                if (!top || r.score > top) top = r.score;
              }
            }
            if (top != null) best.push([s.id, top]);
          }
          best.sort((x, y) => y[1] - x[1]);
          const t5 = best.slice(0, 5);
          if (t5.length) { row.dayScore = r1(t5.reduce((t, x) => t + x[1], 0) / t5.length); row.topSpot = t5[0][0]; row.topScore = r1(t5[0][1]); }
        }
        z.days.push(row);
      });
    }
    out.areas[a.id] = z;
  }
  return out;
}

async function main() {
  const tz = 'America/Chicago';
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  if (today > ARCHIVE_UNTIL) { console.log(`forecast archive: past ${ARCHIVE_UNTIL}, not saving`); return; }
  const read = async (p) => JSON.parse(await readFile(resolve(ROOT, p), 'utf8'));
  const config = await read('site/config.json'), data = await read('site/data/latest.json');
  let candidates = []; try { candidates = (await read('site/data/candidates.json')).candidates || []; } catch { /* no day scores */ }
  let shoreLines = null; try { shoreLines = (await read('site/data/shoreline.json')).lines; } catch { /* exposure falls back */ }
  const t0 = Date.now();
  const slim = slimForecast({ config, data, candidates, shoreLines });
  const dir = resolve(ROOT, process.argv[2] || '.cache/forecast-archive');
  await mkdir(dir, { recursive: true });
  const name = `forecast-${data.generatedAt.replace(/[:.]/g, '-')}.json`;
  const body = JSON.stringify(slim);
  await writeFile(resolve(dir, name), body);
  console.log(`forecast archive: ${name}, ${(body.length / 1024).toFixed(0)} KB, ${Object.keys(slim.areas).length} zones, ${Date.now() - t0} ms`);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error('forecast archive: ' + e.message); process.exitCode = 1; });
