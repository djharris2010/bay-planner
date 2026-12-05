# Bay Spot Planner

Pre-trip spot ranking for Galveston West Bay, San Luis Pass and East Matagorda Bay, by species, day and time window, with the reasons shown. The full spec is in [SPEC.md](SPEC.md) (exported from the Claude Doc, which stays the master).

Live page (after the first deploy from `main`): https://djharris2010.github.io/bay-planner/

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
- **Cost:** $0. Public repo, so Actions minutes are free.

### Tide-day highlight (decided Dec 5)
Each day card shows the number of tide changes, hours of moving water from 06:00 to 17:59 (each hour more than 45 min from a turn), and the day's largest high-to-low range. Days with **two highs and two lows** are highlighted as "4-tide day", including dimmed days 4-7. No score weight was added; the tide-movement factor (18) already covers it. If six or more hours that day have a northerly wind (290°-70°) of 15 mph or more, the card adds "North wind may drain the flats". That is a rule of thumb, not a measured wind-driven offset.

### Map (added Dec 5)
Leaflet map (vendored in `site/vendor/leaflet`, BSD-2) replaces the schematic. Base layers: **USGS aerial** (NAIP 1 m, public domain, default) and **NOAA nautical chart** (Office of Coast Survey chart display service, not for navigation). **Esri World Imagery** appears as a third option only when `map.esriApiKey` is set in `site/config.json` (ArcGIS Location Platform: 2M basemap tiles/month free, then $0.15 per 1,000; restrict the key to `https://djharris2010.github.io/` since it is visible in the page). Overlays: spots (species color, rank number), launches, NOAA stations (filled = in use; popup shows what it reports and the water temp reading), area labels. Pins and spot cards are linked both ways. Spots and launches only appear once they have `lat`/`lng` in `site/data/spots.json`; the invented samples have none and are not placed on real water.

## What DJ needs to set

Everything below runs on clearly marked placeholders today. The page shows a yellow "Placeholders in use" banner until they're replaced.

| # | Setting | Where | Placeholder now |
|---|---|---|---|
| 1 | ~~Boat wind limits~~ **Set Dec 5:** 15 mph sustained = good up to, above 20 mph sustained = stay home (not gusts) | `site/config.json` → `boat` | Done |
| 2 | Launches you use in each area (name, `lat`, `lng`) | `site/data/spots.json` → `launches` | Launch A-D (sample, no coordinates) |
| 3 | Known spots with `lat`/`lng` (ranking test + gem-score exclusion list) | `site/data/spots.json` → `spots` | 16 invented spots from the prototype, no coordinates |
| 4 | Tide and water-temp station per area | `site/config.json` → `tideStation`, `waterTempStation` (station ID as a string) | `null` = auto-pick nearest. Use the "NOAA stations near each area" table at the bottom of the page or the CI run summary to choose. |
| 5 | Area center points | `site/config.json` → `center`, `forecastPoint` | Rough points I picked from the map; good enough for the forecast grid, but check them |
| 6 | Species rules and depth targets | `site/js/engine.js` → `SPECIES` | Prototype values (SOURCED/INFERRED/GUESS as tagged in SPEC.md) |
| 7 | Success metric before the first logged trip | SPEC.md open items | Not set |

Also unverified: whether San Luis Pass falls under marine zone GMZ335 (Galveston Bay) for the page's NWS link.

## Not in this first build (next steps from the spec)

- Wind-driven tide offset learned from live gauge water levels (needs the verification store).
- 3-day raw store and per-source error tally (needs storage; plan is a data branch or Actions cache).
- Second wind source and blending (HRRR / global models): NWS only for now.
- Pressure trend (not in NWS gridded data; candidate: CO-OPS barometer observations).
- River inflow (USGS), solunar, regulations line, spot plans with lures.
- Hourly scoring with time slider; Basic/Advanced views.
- Real structure: lidar coverage check, candidate spot generation (build steps 4-5). Map layers still to add: TPWD oyster, seagrass, reef closures, depth contours.

## Run locally

```bash
npm test                 # unit tests (offline, synthetic fixtures)
npm run collect          # live pull -> site/data/latest.json (needs access to api.weather.gov and api.tidesandcurrents.noaa.gov)
npm run demo             # or: write SYNTHETIC demo data instead, for layout work offline
npm run serve            # http://localhost:8000
```

Times use America/Chicago. Day boundaries use wall-clock hours, so in the week of a DST change, times after the change are off by an hour.

Advisory only. The NWS marine forecast wins on go/stay. Nothing here is safety guidance.
