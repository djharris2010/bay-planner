# Bay Spot Planner

Pre-trip spot ranking for 11 zones from Crystal Beach to Tres Palacios Bay, by species, day and time window, with the reasons shown. The full spec is in [SPEC.md](SPEC.md) (exported from the Claude Doc, which stays the master).

Live page: https://djharris2010.github.io/bay-planner/

**Copyright (c) 2026 djharris2010. All rights reserved.** This is not open source. No license is granted to copy, reuse, scrape, or train on any part of this repository or the live page; see [LICENSE](LICENSE). Leaflet (`site/vendor/leaflet/`) and the public data sources keep their own terms.

## How it works

```
GitHub Actions, hourly at :17
  collector/collect.mjs
    NWS gridded forecast (wind, gusts, direction, air temp, sky, rain)   per area
    NOAA CO-OPS high/low tide predictions (MLLW), one station per area
    NOAA CO-OPS latest water temperature, nearest gauge that answers
    NOAA CO-OPS station metadata -> stations within 30 mi of each area
  -> site/data/latest.json  (not committed; shipped with each deploy)
GitHub Pages serves site/  (static: index.html, js/engine.js, js/app.js)
```

- **Engine** (`site/js/engine.js`): the prototype engine, unchanged in scoring and score scale. Added: `tideDay()` for the tide-day highlight, and a null-pressure guard (no pressure data reads as a steady trend, never guessed).
- **Fails soft.** A source that is down shows as Missing on the page with the reason; tide drops out of the score and the other weights re-normalize, as in the prototype. If water temperature is missing, spots aren't ranked until you type a reading in.
- **Cost:** $0. Public repo, so Actions minutes are free. The code is still all rights reserved (see LICENSE).

### Tide-day highlight (decided Dec 5)
Each day card shows the number of tide changes, hours of moving water from 06:00 to 17:59 (each hour more than 45 min from a turn), and the day's largest high-to-low range. Days with **two highs and two lows** are highlighted as "4-tide day", including dimmed days 4-7. No score weight was added; the tide-movement factor (18) already covers it. If six or more hours that day have a northerly wind (290°-70°) of 15 mph or more, the card adds "North wind may drain the flats". That is a rule of thumb, not a measured wind-driven offset.

### Map-first layout (v2, Dec 5)
- **Coverage:** 11 zones from Crystal Beach to Tres Palacios (`site/config.json` → `areas`): East Bay/Bolivar, lower and upper Galveston Bay, Trinity Bay, West Bay, San Luis Pass, Christmas/Bastrop/Chocolate, East Matagorda, Matagorda Bay east and west, Tres Palacios Bay. Each gets its own NWS forecast, nearest tide station and water-temp gauge every hour. Zone centers are approximate.
- **Conditions follow the map:** the top bar and day strip show the zone nearest the map center; the list ranks spots inside the current map view, each scored with its own zone's conditions.
- **Base layers:** Esri World Imagery (default, display only) and NOAA nautical chart. USGS aerial is a hidden fallback when both fail (PR 16). Restrict the key to `https://djharris2010.github.io/`; it is visible in the page.
- **Scoring is fish behavior only** (DJ, Dec 5): the access/run-distance factor is gone; trout is the default species, then reds. The boat wind badge is information only.
- **Ramps:** each spot shows the nearest public ramp (straight line) from TPWD's public Boat Ramps layer (last edited Jul 2025; TPWD calls it a reference, not authoritative). Confirm the ramp is open.
- **Spots:** "+ Log a catch" (with "Save spot only") on the map; spots save in the browser. Export them from "My spots" and commit as `site/data/spots.json` (or send the file to Claude). The 16 invented prototype spots are gone.
- **Suggestions and feedback:** `site/data/candidates.json` holds generated candidate spots (empty until the generator is built). Candidates show as dashed pins tagged "Suggested, unverified". Every spot card has "Looks fishy / Skip it" and "Fished it: Nothing / Fish / Good day". A skip hides the candidate; results feed the ranking (same learning as the trip log) and export with your spots.

### Live data and offline (PR B, Dec 5)

- **Water level now**: nearest CO-OPS gauge with a water-level feed, measured vs the same gauge's 6-minute prediction (MLLW), average of the last 10 readings. Shown for today only. How fast the gap fades depends on the weather, so later days don't use it.
- **Pressure**: Open-Meteo hourly `pressure_msl` (free, no key, non-commercial, CC BY 4.0; attribution on the page). Feeds the engine's 6 h pressure trend. Latest CO-OPS barometer reading is shown when a nearby gauge has one.
- **Front check**: computed front (wind shift + temperature drop) plus the pressure rise in the 12 h behind it (3 hPa or more reads as backing it up), plus the front sentences from the latest NWS Area Forecast Discussion for the forecast office (HGX).
- **Water temp**: labeled live gauge (with reading time) for today, estimate for later days.
- **Wind vs shoreline**: OpenStreetMap `natural=coastline` for the region (Overpass, refreshed weekly via the Actions cache, `collector/shoreline.mjs`). The page casts 16 rays from each spot; shelter and clarity use the open water upwind instead of the hand-entered facing and fetch. Any open water past 0.5 mi upwind counts as fully exposed; the 4 mi fetch scale is unchanged.
- **Sun, moon, sky**: sunrise/sunset (NOAA solar equations), moon phase and % lit (mean synodic month, about half a day accuracy), and window cloud cover from NWS. Display only, no score weight.
- **Offline**: installable (Add to Home Screen). `sw.js` caches the page and last data (network first), app files (cache first, versioned at deploy) and up to 600 recently viewed map tiles.

### Spot finder (suggested spots, Dec 5)

`collector/candidates.mjs` runs weekly in the deploy (cached like the shoreline) and writes `data/candidates.json`:

- **Habitat:** TPWD oyster reef polygons (Galveston Bay 2008-2016, East Matagorda 2007, Lavaca/Tres Palacios 2020) become *reef edge* spots. The TPWD merged 2021 seagrass map becomes *grass edge* spots.
- **Where on the patch:** the edge point with the most open water around it, measured from the OSM shoreline.
- **Depth:** NOAA ENC chart depth bands (`encdirect` Depth_Area). The shallow side is the band at the point. The deep side is the deepest band within about 0.25 mi. Coarse or missing chart depth is flagged in the spot's basis.
- **Thresholds:** patches of 1 acre or more, at least 0.75 mi apart, at most 12 per zone, largest first. These are judgment calls, not sourced.
- **On the page:** suggestions show as their own map layer ("Suggested spots"). Each card lists its basis and sources.
- **Feedback:** a thumbs-down hides a spot; thumbs never change a score (DJ, Dec 8). Fished-it results and logged catches adjust species fit by spot type and species (0.85-1.15 strength; PR 34).
- **Not yet used:** imagery is not analyzed. Esri is display only, and NAIP and Sentinel-2 analysis is a later step.
- **Named passes (Dec 7):** `site/config.json` → `namedPasses` is a hand list (Bolivar Roads, San Luis Pass, Cold Pass, Brown Cedar Cut, Matagorda Ship Channel, Pass Cavallo) at USGS GNIS points. They are always suggested, even when OpenStreetMap is down; one within 1 mi of an OSM pass is skipped as a duplicate. Rollover Pass is left out (closed by the GLO in 2020). Edit the list to add or drop a pass.
- **Water check (Dec 7):** every suggested pin (each side of a reef or grass patch too) has to sit in bay water at least 35 ft off the bank (DJ's number). The check uses the full-detail OSM coastline (water on the right of each way, OSM's rule) plus tidal back-lake outlines, kept in the build cache only. A pin that fails slides to the nearest passing point within 600 ft (judgment call), and its basis says how far it moved; otherwise it's dropped and listed under problems.
- **Finder filters (Dec 7, `site/config.json` → `finderFilters`):** channel-edge pins sit on the lip ~30 ft outside the dredged cut (30 ft inside the edge for cuts under 300 ft wide, where outside is often the bank), and cuts under 100 ft wide are skipped (DJ). Industrial channels (turning basins, Exxon/Todd docks, Alcoa, Brazosport, West Wye) and the Houston Ship Channel above Morgans Point are dropped. Drains and narrows are kept only with open bay water within 1 mi by water (DJ, Dec 8; replaced the 0.3 mi unnamed-drain test). Pass pins sit 150 ft off the nearer bank, not mid-channel, and passes are never thinned out by nearby pins.
- **Topobathy veto (Dec 7):** a channel, drain, structure or pass pin that NOAA BlueTopo or CUDEM has data for and shows at least 2 ft above MLLW (a levee or bank that OSM maps as water; older lidar stores bayou water about a foot above MLLW, so lower readings don't count) moves to the nearest point no higher than 1.5 ft above MLLW on its sampled ring (132-528 ft out) that also passes the water check, or is dropped. With no topobathy data at the point, the pin stays (unknown is not dry).
- **Snapshots (Dec 7):** after each complete finder run, the deploy commits `snapshots/candidates.json`, `snapshots/candidates.csv` and `snapshots/SUMMARY.md` (counts by zone and type) to `main`, only when the spot list changed. That lets the full list be reviewed from the repo. A failed snapshot never blocks the deploy.

## What DJ needs to set

Everything below runs on clearly marked placeholders today. The page shows a yellow "Placeholders in use" banner until they're replaced.

| # | Setting | Where | Placeholder now |
|---|---|---|---|
| 1 | ~~Boat wind limits~~ **Set Dec 5:** 15 mph sustained = good up to, above 20 mph sustained = stay home (not gusts) | `site/config.json` → `boat` | Done |
| 2 | ~~Launches~~ Not needed: nearest public ramp is shown per spot (DJ, Dec 5) | - | Done |
| 3 | Known spots (ranking test + gem-score exclusion list) | Drop pins on the map, export, commit to `site/data/spots.json` | None yet |
| 4 | Tide and water-temp station per area | `site/config.json` → `tideStation`, `waterTempStation` (station ID as a string) | `null` = auto-pick nearest. Use the "NOAA stations near each area" table at the bottom of the page or the CI run summary to choose. |
| 5 | Area center points | `site/config.json` → `center`, `forecastPoint` | Rough points I picked from the map; good enough for the forecast grid, but check them |
| 6 | Species rules and depth targets | `site/js/engine.js` → `SPECIES` | Prototype values (SOURCED/INFERRED/GUESS as tagged in SPEC.md) |
| 7 | Success metric before the first logged trip | SPEC.md open items | Not set |

Also unverified: whether San Luis Pass falls under marine zone GMZ335 (Galveston Bay) for the page's NWS link.

## Not built yet

See SPEC.md, "Built so far" and "Planned, not live". In short: account sync and catch log (parked in PR 30 until the Supabase keys arrive), learned wind-driven tide offset, 3-day raw store and error tally, wind-source blending, spot plans with lures and the regulations line, Basic/Advanced views, solunar, and imagery analysis in the finder.

## Run locally

```bash
npm test                 # unit tests (offline, synthetic fixtures)
npm run collect          # live pull -> site/data/latest.json (needs access to api.weather.gov and api.tidesandcurrents.noaa.gov)
npm run demo             # or: write SYNTHETIC demo data instead, for layout work offline
npm run serve            # http://localhost:8000
```

Times use America/Chicago. Day boundaries use wall-clock hours, so in the week of a DST change, times after the change are off by an hour.

Advisory only. The NWS marine forecast wins on go/stay. Nothing here is safety guidance.
