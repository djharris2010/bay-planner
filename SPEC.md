> Exported Dec 7, 2026 from the Claude Doc "01 Fishing - Bay Planner build spec" (https://claude.ai/artifact/WYpr5R7CL3jCZUF9mpvo4h). The doc is the master; re-export when it changes. README.md has the setup-level detail for each feature.

# 01 Fishing - Bay Planner build spec
2026-12-07 · DJ
This is the blueprint for the Bay Spot Planner, built in Claude Code from the `djharris2010/bay-planner` repo, where it lives as `SPEC.md`. It replaces the original "Bay Planner build spec" (Dec 4, 2026), which was lost. Updated Dec 7, 2026 to match the live build (PRs 1-34 merged): what is built, what changed from the Dec 4 plan, and what is still planned.

## Built so far (Dec 7, 2026)
Live at https://djharris2010.github.io/bay-planner/, refreshed hourly at :17 by GitHub Actions, $0. Every item below is merged to `main`.

| Area | What's live | PRs |
|---|---|---|
| Hosting and data pull | GitHub Actions collector, hourly; GitHub Pages; keep-alive workflow; stale-data GitHub issue alert (data older than 3 h); in-app old-data and Esri-fallback banners | 1, 18 |
| Coverage | 19 zones in 3 regions: Crystal Beach to Port O'Connor (12, incl. Lavaca Bay), Espiritu Santo to Cedar Bayou (4, Phase 1, Dec 8) and Sabine Lake / Sabine Pass (3, Phase 2, Dec 8); conditions follow the map center | 5 |
| Weather and water | NWS gridded forecast per zone; CO-OPS tides (auto-nearest station); live water temp; water level vs predicted; Open-Meteo pressure; front check vs NWS HGX discussion; sun and moon | 1, 6 |
| River flow | USGS gauges on the Trinity, San Jacinto, Brazos, San Bernard and Colorado: flow, percentile, 7-day trend. Display only | 16 |
| Pass currents | NOAA current predictions at Bolivar Roads, Galveston Causeway and Matagorda Entrance: max flood, max ebb, slack. Display only | 17 |
| Map | Esri World Imagery (default, display only), NOAA chart, Sentinel-2 latest-clear satellite layer, BlueTopo shaded depth layer; TPWD public boat ramps | 3, 5, 7-10, 16, 21, 29 |
| Boat wind badge | 15 mph good, stay home above 20 mph, sustained, averaged 06:00-17:00. Information only, not scored | 2 |
| Score | Fish behavior only; prototype engine and scale, access factor removed; species research rules and your feedback adjust the factor each is about, never the total; trout default then reds | 5, 19, 34 |
| Tide-day highlight | 4-tide days highlighted, hours of moving water, range, north-wind drain note | 1 |
| Spot finder | Weekly build of suggested spots: reef and grass edges, channel lips, drain mouths, passes, narrows (lake inlets, cuts between islands), jetties and piers, tidal back lakes. The count changes with each rebuild and photo check (406 expected after the Dec 9 pier and jetty drops, PR 95); `snapshots/SUMMARY.md` holds the latest complete list | 11-15, 19, 23, 25, 26, 28, 32, 33 |
| Depth | NOAA BlueTopo first (measured vs interpolated, survey and year on each spot), NCEI CUDEM fallback, NOAA chart bands last | 11, 15, 29 |
| Spots on the page | Top 10 suggestions per species and window, spread so no more than 2 suggestions sit inside any circle 1/6 of the map width (Dec 7); species fit gate; best side of each patch picked per window; flounder always suggested with a release-only tag Nov 1-Dec 14 | 12-14 |
| My spots and feedback | Drop-a-pin spots with main species and "also holds"; thumbs up or down; fished-it results and a quick trip log. All stored in the browser on that device | 5, 12 |
| Offline | Installable app; page and last data cached; map tiles never cached | 6, 8, 10 |
| Checks | Unit tests, live data run and headless browser smoke check in CI and after every deploy; CI also runs a phone-size gate (test/phone-gate.mjs, iPhone Pro Max 440 x 956 at 3x: pins, a fish by every numbered pin, the zone stays when zooming on the #1 fish, screenshots saved) | 14 |
| Snapshots | Each complete finder run commits `snapshots/` (JSON, CSV, summary by zone and type) when the spot list changes | 28 |
| Bite curve and alert | Spot card timeline (PR 42): spot score ring + rank, day score per day (zone, 0-10), one chart with tide curve, hourly bite bars (fixed 50-100 scale), sunrise/sunset, Basic/Detail views; best window named only when it beats the day by 5+ points, else "steady". Spot alert (GitHub issue, max one a day) is built but switched off until DJ sets the threshold | 31 |

- **Forecast accuracy check (Dec 7, 30 days to Jan 7, 2027).** Each hourly main run saves a slim copy of the forecast (per zone: NWS hourly wind/air/pressure, tide table, projected water temp, live water-level offset, and per day the 06-17 wind, boat call and day score = top-5 suggested-spot average with the top spot) as a `forecast-archive` Actions artifact kept 35 days, so the repo does not grow. A daily 05:30 job (`forecast-check.yml`) scores yesterday at each lead time (0 = forecast before 06:00 that day, 1 = last forecast the evening before, up to 6) against over-water NOAA gauges and coastal ASOS airports, and writes `snapshots/forecast-check/scorecard.csv` + `SUMMARY.md`: wind bias and miss, boat call right / too cautious / too optimistic, air high/low, pressure, water temp, tide timing and height (table alone vs table + live offset), and day-score drift vs lead 0. First manual check (Dec 4-7): NWS wind ran about 3 mph high, tide heights ran +0.6 ft over the table until the front.

**Planned, not live**
- **Account sync and catch log (live, PR 54 Dec 7; "+ Log a catch" PR 61).** Supabase sign-in, per-user pins, thumbs and results, and a fuller catch log (count, kept, biggest, lure, notes, conditions, CSV). Signed out, everything saves per device.
- **Catch log sides (DJ, Dec 8 "Match the map").** Each catch saves the side the map glow showed for that spot at the logged time: the glow's own side function (`fishSide`) run on the forecast window covering that time and on the station the score picked then (same best-station scoring and learned bias as the map). Saved: `sideSuggested` (16-point, plus `sideSuggestedDeg`), `sideBackup` (reefs: the dim face), and `sideRule`, one of sheltered (above 15 mph), tide (drain mouths, and passes and narrows with a saved flow direction, on a moving tide; a pass or narrows without one names no compass side, so `sideSuggested` is empty, and so do catches logged before the flow-direction build: that means no side was shown, not missing data) or patch-side (the reef or grass side the score picked). Catches logged before Dec 8 may also carry wind-blown or windward-reef, from the retired 8-15 mph wind side. With "Which side did you fish?" answered, `sideMatch` is suggested, backup or other (within 45 deg). No suggestion is saved for bare map pins, night hours or times outside the forecast (the map shows no glow then either). `sideVsWind` (windward / lee / crosswind) is saved by forecast wind and by measured gauge wind (PR 69). CSV carries all of these.
- Learned wind-driven tide offset for future days, the 3-day raw store and per-source error tally, and wind-source blending.
- Spot plans with lures and the regulations line, Basic and Advanced views, solunar factor.
- Imagery analysis (NAIP, Sentinel-2) in the finder; DJ's own Simrad sonar logs (.sl2/.sl3) as a depth source.
- iPhone app path (home-screen app now; App Store wrapper not decided).
- Salinity and clarity from 40 years of TPWD nets (S18, Dec 8; see Scoring).

## Settled rules (single source; DJ approved Dec 8, 2026)
This is the one rules page. Every thread reads it before building, and any PR that changes a rule changes this page in the same PR. Where a detail section further down disagrees with this page, this page wins, and the detail gets fixed. Each rule says how well it is backed: **Data** (measured in TPWD nets or guide reports), **DJ's rule** (his call, not yet proven), **DJ's pick** (a product choice he made), **Design**, or **Standing rule**. Source: the [Dec 8 project review](https://claude.ai/artifact/NrmD7xr3ibUST57Ab4aWSB). Lines updated after approval: the alert is off (PR 77); per-spot tide gauge (PR 76), gusts (PR 81), live salinity (PR 82) and pass/narrows flow (PR 80) added; and in the Dec 8 cleanup, DJ's two picks (thumbs only hide a pin; industrial channels stay out) and three rewordings from the full re-check. History that used to sit in this file is in docs/spec-history.md.

### Wind
| Rule | Backing |
|---|---|
| Under 15 mph, wind picks no side. The map shows the best-scoring side of a patch, the tide side at drain mouths, passes and narrows on a moving tide, or no side. With no side, the stretch of the outline nearest the pin glows (0.15 mi each way) and the fish sits beside the pin, never under its number; the popup says no side was picked and gives the depth at the pin (DJ, Dec 9, option A). | DJ's pick |
| RETIRED Dec 8 (DJ, "Drop it now"): the 8 to 15 mph wind-blown edge. The map no longer lights it, and wind shelter gives no bonus or penalty in this band. One wind effect stays: onshore wind over a soft bottom muddies the water, and the clarity factor can take up to about 2 points off for species that catch less in dirty water (trout, black drum). | Data. TPWD nets (7,405 sets) show no lift or loss on wind-blown shores; the clarity curves are from the TPWD net fit. |
| Flounder keep a mild shelter preference from 8 mph. | Data (0.74 catch ratio on wind-blown shores) |
| Above 15 mph the map flips to the sheltered side, and the score rewards shelter, starting at 15 and full at 20. | Data |
| On a reef above 15 mph, the lee face is bright with the fish marker and the windward face is dim, as the backup. RETIRED Dec 8 with the wind-blown edge: windward face bright at 8 to 15 mph. | Data (shelter above 15) |
| There is no wind bonus in the score. | Data |

### Tide
| Rule | Backing |
|---|---|
| Tide counts in full only at drain mouths, passes, jetties and cuts that funnel water, and at spots within 1 mi of a pass. Open water gets 0.35 of the tide weight. | DJ's rule, backed by tide-range research |
| At a drain mouth on a moving tide, the tide picks the side: falling lights the mouth, rising lights the inside end. At slack the wind rules apply. | DJ's rule |
| At passes and narrows on a moving tide, the tide picks the side too: falling lights the out end, rising lights the inside end. The out end is the way to the Gulf by water, saved by the finder as `flowOutDeg` (never `orientationDeg`, which is only the most open water). Where the finder cannot tell, the text says the tide decides and no side is lit. | DJ's pick (Dec 8). Direction = Design (water outline, not measured current) |
| Dredged channel edges are not funnels. They follow the wind rules (a side only above 15 mph). | Design |
| Each spot reads the NOAA tide gauge on its own water: the nearest gauge within 8 mi that it can see over water (Clear Lake pins read Clear Lake 8770933). A back lake or bayou with no gauge of its own reads the nearest gauge within 3 mi, else its zone's gauge, and its card says highs and lows inside usually come later with a smaller swing. Every card names its gauge. | DJ's pick (PR 76, Dec 8) |

### Map
| Rule | Backing |
|---|---|
| Only the top 10 spots on screen get a zone with a glow and a fish, and only if they score 70 or more. Zoomed out to the bay (below zoom 11) ranks 11 to 40 at 70 or more also show, as small dim marks in their score color with no number and no fish (DJ, Dec 9; replaces "glow only for the top 10" at bay zoom). A slow day leaves the map clear. | DJ's pick |
| The glow and fish marker stay within 0.3 mi of the pin that was scored. | DJ's pick |
| A spot stays ranked while its pin or its fish is on the visible map. | DJ's pick |
| Every map or scoring PR passes the phone-size gate (iPhone Pro Max size) before merge. | Standing rule |
| No fixed text on the page: labels, units and live data only. "If it's stagnant text, it needs to go." | DJ's pick (Dec 8) |
| Found spots carry no label ("suggested", "unverified" or any other). Only DJ's own spots are labeled, as "Your spots". | DJ's pick (Dec 8) |

### Boat and alert
| Rule | Backing |
|---|---|
| Boat wind is the sustained 06 to 17 average, not gusts. Good to 15 mph, home above 20. | DJ's rule |
| Gusts are the NWS gridpoint gust forecast, shown on the spot card's wind strip ("g18") only when NWS gives one. No gust is ever invented, and gusts never change the boat call. | DJ's pick (Dec 8) |
| 15 to 18 and 20 to 23 mph are tagged borderline. The numbers do not shift. | DJ's pick |
| The high-score alert is off (PR 77, Dec 8). When it is on, it fires at score 90, looks 5 days ahead, counts borderline-go days, and labels days 4 and 5 "early look". | DJ's pick |

### Spot finder
| Rule | Backing |
|---|---|
| A drain or cut counts only within 1 mi of open bay. Water 0.5 mi wide counts as bay, and tidal back lakes count. This beats "named drains are always kept". | DJ's pick. Merged as built on Dec 8. Marinas and canals are left to thumbs-down. |
| Finder math fixes (Dec 8, DJ "fix the math as the 1st priority"; scored on the photo set: 49 photo fails, 113 photo passes). (1) Open bay must be mapped water: the coastline's water side at any distance, a tidal back lake, or a bay-sized OSM water area (1000+ acres and roughly round, so river and bayou polygons don't count). A walk that runs out of search steps fails (it used to keep the spot). (2) The open-bay test runs again for drains and narrows, and the Gulf-surf test for drains, narrows and channel edges, after the water and depth checks move a pin. Channel edges get no open-bay test (ICW land cuts and Moses Lake channel are real water over 1 mi from open bay). (3) Texas City Industrial Canal and Newport Channel join the industrial channel names. (4) A narrows bank must be real land: a closed OSM coastline ring under 2 acres (spoil berm, sand sliver, platform, islet) is not a bank. Measured: 18 of the 49 photo fails caught by the math (11 by 1+2, 2 by 3, 5 by 4); 3 of the 113 photo passes lost (Buffalo Camp Bayou, 2 narrows). The rest of the photo fails (docks, marinas, subdivisions, ponds) need the land-use rule (PR 46) or a water test, and stay on `config.spotDrops`. Where no coastline lies within 25 mi (Sabine, mapped as lakes only), the coastline side can't say, so it counts as water there and Sabine keeps the old open-bay hole. A run whose shoreline has no bay-sized water list (older cache, failed water fetch) skips the mapped-water rule and says so under problems. | DJ's pick (Dec 8, "Yes" to Fable's plan). Thresholds (1000 ac, roundness 0.04, 2 ac) = Design, tuned on this one photo set (Galveston Bay complex), not proven elsewhere |
| Pins sit at least 35 ft off the bank. Cuts under 100 ft are skipped. | Design |
| Industrial channels stay out. Channel edges whose names match the industrial list (Bayport, Barbour, Exxon, Turning Basin and the others in `finderFilters.channel.excludeNamePatterns`) are dropped, and so is the Houston Ship Channel above Morgans Point. | DJ's pick (Dec 8, "Keep them out"; replaces the Dec 7 "allowed on edges" pick, which was never built) |
| No spot list change merges without DJ seeing the add and drop list. | Standing rule |
| Spots that fail a photo check are dropped by hand: `config.spotDrops` lists each one by id, point and reason. It is applied when the regions are joined, so no rebuild is needed. A spot of the same kind within 300 ft of a listed point is dropped too, so a rebuild cannot bring it back. Deleting an entry restores that spot. First use (Dec 8): 15 false narrows. 12 sit in open water, on a pier or bridge, or on an open beach (DJ found one in Christmas Bay: a canal between two awash spoil berms that OSM draws as islands), and 3 more were flagged by Fable (Kemah marina, West Bay residential canals, state park marsh terraces). Second use (Dec 8, DJ picked 34): a photo check of all 109 drains and channel edges from Sargent to Crystal Beach dropped 34. 29 failed: pins on land, docks, a container terminal, a refinery and tank farm, the Gulf surf, subdivisions, and creeks far up in the woods. Fable flagged 5 more on DJ's earlier picks (residential pond, bulkhead, canal bend with houses, Newport Channel industrial shore, Morgans Point barge lane). Third use (Dec 8, DJ picked 45): a photo sweep of the other 134 drains, channel edges and passes on the coast (Fable blind-read it) dropped 45: 27 at Sabine (woods, marsh, refineries, docks; Sabine has no OSM coastline, so the open-bay test there can't tell land from water), the rest on land, industrial or in marsh from Matagorda west to Mesquite Bay, plus Brown Cedar Cut (sanded shut). Fourth use (Dec 9): the math-fix rebuild (PR 93) added 8 spots; a photo check failed 5 (a Texas City industrial dock, a Dickinson residential yard, 3 narrows on marsh shoreline with no pinch), and they are dropped. Fifth use (Dec 9, DJ picked 32): a photo sweep of all 86 pier, jetty and breakwater pins dropped 32: industrial wharfs, marinas, residential canals, Gulf piers, pins on land or marsh, and pins with no structure on the photo. `config.spotPins` moves a pin by hand the same way (spot of that kind nearest the listed point within 600 ft, applied at the merge after the drops; the id stays): San Luis Pass (was on the sand flat by the bridge) and Cedar Bayou (was on the beach sand) now sit in the channel. Cedar Bayou's entry carries `keepIfDry` (DJ, Dec 9): the topobathy veto reads the inlet as 2+ ft above MLLW, but the photo and DJ say it is open, and old lidar is weakest on a moving sand inlet, so that one pin is kept with depth unknown. | DJ's pick (Dec 8, option A) |

### Score and species
| Rule | Backing |
|---|---|
| The score is fish behaviour only. It ignores run distance, access and draft. | Design |
| Trout is the default, then reds. Flounder are always suggested, with a release-only tag Nov 1 to Dec 14. | DJ's pick |
| Salinity and clarity curves come from the TPWD net fit. | Data |
| Live salinity only where a zone has its own NOAA gauge: Upper Galveston Bay reads Morgans Point 8770613 and Lower Galveston Bay reads Eagle Point 8771013 (24 h mean; readings over 12 h old or outside 0-40 ppt are ignored). Today uses the reading, and it fades to the TPWD monthly normal over the 5-day plan. The other 17 zones keep monthly normals, with no estimates. The spot card shows the gauge reading. | DJ's pick (Dec 8, option 2) |
| Water temperature today is the live NOAA gauge reading: the nearest gauge that reports, except two zones pinned to the gauge that best matched an in-bay sensor in Nov-Mar 2023-26: Trinity Bay reads Eagle Point 8771013 and Tres Palacios Bay reads Port Lavaca 8773259 (about 1 F truer than the nearer gauge). A pinned gauge that is down or over 12 h old falls back to the nearest one that reports. Later days are the gauge reading moved with the forecast air temperature (x0.3), labeled estimate. A 3-winter backtest using measured air (a perfect air forecast, so a best case) put that at about 1.7 F off at day 1, 2.5 F at day 2 and 3-4 F at days 3-6; the real NWS forecast adds error on top (the Dec 5-8 scorecard showed 2.9 F at day 2). The flounder fall-run trigger reads its history from the same gauge, so it also follows these pins. Rollover Pass stays as East Bay's gauge (DJ declined a swap). | DJ's pick (Dec 9) + Data (analysis/wt-swap) |
| Two trout rules are flagged "guide reports disagree" and are unchanged for now: summer depth (guides 8 ft, engine 4 ft) and post-front flats. | Open, decide before spring |
| No red tide, closure, cold-stun or small craft notes. | DJ's pick |
| No boat features: no offline mode beyond the installable page, no saved maps, no send to the chartplotter. | DJ's pick (Dec 9) |
| Spot card "Throw" line (Dec 9): bait class for the species at that day's water temp, as the top 2 classes TPWD weekly reports named (2019-2026 reports that state a temp; bands 55 or under, 56-65, 66-75, over 75; mentions, not catch rates; the 55-or-under band is thin). Trout: shrimp or plastic to 65, shrimp under a cork 66-75, shrimp or croaker under a cork over 75. Reds: shrimp or cut bait to 55, shrimp or plastic 56-65, shrimp under a cork or plastic 66-75, shrimp or finfish under a cork over 75. Flounder: shrimp or mud minnow/mullet. Black drum: cut crab or shrimp. Sheepshead: shrimp on structure or under a cork. No color, no topwater, no clarity add (not backed). | DJ's pick (Dec 9, "it's guidance"); data = mentions |
| Throw line weight: fish depth = the shallower of the spot's deep side and the engine's target depth (species table, +1 ft post-front). Bottom rigs: 1/16 oz under 3 ft, 1/8 oz 3 to under 6, 1/4 oz 6 and deeper; one size heavier (cap 1/2) at 15+ mph 06-17 average wind, or where the tide counts in full and is rising or falling at the hour the card uses (best window start, else 13:00; that hour only). Depth is rounded to 0.5 ft before the cut so the shown depth and weight agree. Bait on the bottom (shrimp, cut bait, crab) gets its own heavier sinker scale on the same tiers: 1/8, 1/4, 1/2 oz, one size up (to 3/4, cap 1 oz) in wind or current; "shrimp or plastic" shows both ("1/8 oz jighead (bait: 1/4 oz sinker)"); no depth = "1/4-1/2 oz" sinker (DJ "go", Dec 9). Jighead for plastic, sinker for bait. Cork rigs show a leader of fish depth minus 1 ft (1.5-4 ft) instead. No depth: "1/8-1/4 oz" and no fish depth; CUDEM/coarse depth says "depth interpolated". Every cut point is a pick for DJ to set. | Pick (mechanics, not fish data) |
| Thumbs only hide or keep a pin; they never change a score. Only fished-it results and logged catches teach the score: per spot type and species they move species fit by 0.85 to 1.15 (up to about 2 points). | DJ's pick (Dec 8) |

### Process
| Rule | Backing |
|---|---|
| A rule conflict goes to DJ the same day. It is never parked. | Standing rule |
| Fable second-reads all work before merge: code, data, docs and research. DJ's four review rules apply to every read: (1) every PR that adds or moves pins gets a random photo sample of those pins, chosen by the reviewer after the build; no photos means hold, not pass, (2) a bad/good pin gate (known-bad pins must stay out, known-good pins must stay in), (3) a blind read (the reviewer forms its own view before seeing the builder's conclusion), (4) whatever was not verified is listed first. | Standing rule (DJ, Dec 8 22:58 and 23:03 CT) |
| The feature pause (from Dec 8 11:13 CT) was lifted Dec 9 at 10:08 CT. Changes go ahead before the Dec 12-13 trip as long as they pass CI, the phone gate and Fable's read. | DJ's pick (Dec 9) |
| Unproven rules are marked as unproven on this rules page. The app itself carries no such labels. | Standing rule |

## Purpose and scope decisions
The planner narrows a pre-trip decision to a few spots for a chosen species, day and hour, with the reasons shown. It is built for one angler (DJ) and one boat (2023 Simmons Revolution 23, Mercury 450R). Coverage is 19 zones: 12 from Crystal Beach and the Galveston Bay complex west to Tres Palacios and Lavaca bays (DJ, Dec 5), plus the coast phases below. Coast expansion Phase 1 (Dec 8) adds Espiritu Santo, San Antonio, upper San Antonio/Guadalupe and Mesquite bays down to Cedar Bayou (NWS marine zone GMZ237), and splits Lavaca Bay out of Matagorda Bay west. Phase 2 (Dec 8) adds Sabine Lake north, Sabine Lake south and Sabine Pass / Keith Lake (NWS Lake Charles marine zone GMZ430). Sabine has no seagrass and no public oyster map, so its spots are drains, channel edges, jetties, narrows and the pass.

| Decision | What was settled |
|---|---|
| Use | Pre-trip planning at home, not an in-boat navigator. |
| Detail level | Spot level (structure features), not area-level calls. |
| Planning window | Rolling 5-day plan as the main view (DJ, Dec 7: a Thursday check covers the weekend); days 4-5 carry a "Firming up" tag; days 6-7 shown dimmed as an outlook so an incoming front is visible. Tides are reliable at any range. |
| Data shown | One blended value per variable. Individual sources stay hidden unless they disagree enough to matter. Live build uses NWS only for wind, so there is no blend yet. |
| Data kept | Planned: raw forecasts and observations for the last 3 days, plus a permanent error tally per source, variable, forecast distance and condition. Not built. |
| Hosting | GitHub Actions collector plus GitHub Pages, $0 (public repo). Live since Dec 5. |
| Species | Five, each scored separately: redfish (red), speckled trout (yellow), flounder (green), black drum (violet), sheepshead (orange). Trout is the default, then reds (DJ, Dec 5). |
| Score | Fish behavior only (DJ, Dec 5): the access and run-distance factor is removed. Wade or drift, run distance and draft are DJ's call, not scored. Scale unchanged from the prototype. |
| Scoring style | Rule-based, transparent weight table; no AI calls at runtime, so no running Claude cost. |
| Spots | Generated from structure data, not picked from a curated list. DJ's own spots rank only for the species he tags on them. |
| Boat wind | Information only, never scored. Small craft advisories and closure or cold-stun alerts are out (DJ, Dec 5). |

**Gem score.** Planned: each candidate gets a habitat-quality score and a fishing-pressure estimate. Not built.
**Out of scope.** No scraping of Facebook, Instagram or Salt Strong. Salt Strong comparison stays an informal, on-demand screenshot upload, not a build feature.

## Data sources and fusion
Blend where sources are interchangeable, take the authoritative source where one exists, and correct everything against observations. Weights start as reasoned guesses and become measured from the error tally.

| Variable | Live source (Dec 7) | Planned |
|---|---|---|
| Tide predictions | NOAA CO-OPS high/low, nearest station per zone | Same |
| Tide actually reached | Today only: nearest gauge measured vs its own prediction, last 10 readings | Learned wind-driven offset for later days |
| Wind speed and direction | NWS gridded forecast per zone | Blend with HRRR (first 48 hr) and one or two global models |
| Air temp, cloud, rain chance | NWS gridded forecast | Median of sources |
| Pressure and trend | Open-Meteo hourly `pressure_msl`; CO-OPS barometer shown when nearby | Same |
| Water temperature | Live CO-OPS gauge today, labeled estimate for later days | Same |
| Front timing | Computed wind shift and temp drop, backed by a 3 hPa pressure rise, plus front lines from the NWS HGX discussion | Same |
| River inflow | USGS Water Data OGC API: flow, percentile, 7-day trend. Display only | Score weight, if the trip log supports it |
| Pass currents | NOAA CO-OPS current predictions: Bolivar Roads, Galveston Causeway, Matagorda Entrance. None exist for San Luis Pass. Display only | Same |
| Shoreline and fetch | OSM coastline plus tidal back lakes, weekly; 16 rays per spot. Sabine: the coastline stops at the beach, so the lake, rivers and marsh join as whole water areas, up to 4 hops (config regions[].shoreline, PR 63) | Same |
| Sun, moon | Computed (NOAA solar equations, mean synodic month). Display only | Solunar as a small GUESS weight |

The marine text forecast for Galveston Bay is NWS zone GMZ335; Matagorda Bay is GMZ330. For go/stay decisions, NWS marine wind overrides consumer apps when they disagree. Whether San Luis Pass falls under GMZ335 is unverified.

### Gauge stations
The collector picks the nearest CO-OPS station that answers for each zone every hour, from NOAA's station metadata (stations within 30 mi). Stations can be pinned per zone in `site/config.json` (`tideStation`, `waterTempStation`; the water temperature pin may be a list, tried first, then the nearest gauges as fallback). Pinned (DJ, Dec 9): water temperature for Trinity Bay (Eagle Point 8771013) and Tres Palacios Bay (Port Lavaca 8773259), picked from 3 winters of USGS/TWDB in-bay sonde history (analysis/wt-swap). No tide pins.

**Tide gauge per spot (DJ, Dec 8).** Each spot reads the tide at the nearest NOAA prediction gauge it can see over open water (straight line to the gauge does not cross the shoreline, within 8 mi), so the pick follows which side of a restriction the pin is on: pins inside Clear Lake read Clear Lake 8770933, a bay-shore pin at Seabrook keeps the bay gauge. Gulf-side gauges are never picked (`tideGauges.exclude` plus names with Gulf or Pleasure Pier). The zone's weather and measured water-level offset still apply. A spot that sees no gauge over water (a back lake or bayou with no gauge of its own) reads the nearest gauge within 3 mi (the water it drains into, e.g. Taylor Lake and Robinson Bayou read Clear Lake), else its zone gauge, and its card says inside highs and lows usually come later with a smaller swing. Every spot card names the gauge its tide times come from. CI prints the list of spots that changed gauge.

| Feed | Station | Zones |
|---|---|---|
| River flow | Trinity Rv at Liberty 08067000 | Trinity, Upper GB, East Bay |
| River flow | San Jacinto Rv nr Sheldon 08072050 (flow only) | Upper and Lower GB |
| River flow | Brazos Rv nr Rosharon 08116650 | Christmas, San Luis Pass |
| River flow | San Bernard Rv nr Boling 08117500 | Christmas, East Matagorda |
| River flow | Colorado Rv nr Wadsworth 08162501 (no percentile) | East Matagorda, Matagorda east, Tres Palacios |
| Current | Bolivar Roads ACT8856 | Lower GB, East Bay, West Bay |
| Current | Galveston Causeway g05010 | West Bay, Lower GB |
| Current | Matagorda Entrance Channel mg0201 | Matagorda east and west, Tres Palacios |

**Gauge lookup.** For the selected spot or map center, show the nearest station's tide and water temperature with its name and distance. Water temperature is shown only as measured points, never as smooth bay-wide contours.
**Terms.** NWS, NOAA and USGS are free and public. Open-Meteo is free for non-commercial use (CC BY 4.0, credited on the page). Esri imagery is display only under its terms.

### Data contract (from the prototype engine)
- **Hourly forecast:** `{h, windMph, windFrom, airF, cloud, pressure}` with `h` = hours from start; `cloud` 0-1; `windFrom` in degrees.
- **Tide events:** `{h, type: 'H'|'L', ft}`. No tide data means tide is left out of the score and the other weights are re-normalized, never guessed.
- **Water temperature:** one value per day (`waterF[]`), measured or labeled estimate.
- **Spot:** `{id, area, name, type, orientationDeg, depthShallowFt, depthDeepFt, bottom, drain, fetchMi, launch:{id,name,miles}, vintage}`. `type` is one of drain_mouth, cut, shell_edge, point, flat_edge, lee_pocket; `bottom` is mud, shell, grass, mixed or sand; `vintage` is the survey year. Suggested spots also carry coordinates, up to 4 sides, depth source and basis (`data/candidates.json`).
- **Trip log entry:** spot, spot type, species, lure or bait, result (0 none, 1 fish, 2 good), with conditions attached automatically.

## Species profiles and rules
Each species is scored separately on the same spots. Rules are tagged **SOURCED** (stated by a source), **INFERRED** (follows from sources, but the number is ours) or **GUESS** (no source found). All numbers are starting values for DJ and the trip log to correct. Several sources describe the mid-coast, not Galveston Bay. Base rules and numbers below are from the planner engine (revised Dec 4, 2026).

| Species (color) | Habitat rule | Tag | Cold-water rule | Preferred deep-side depth, ft (by water temp) |
|---|---|---|---|---|
| Redfish (red) | 1-4 ft along grass and soft-mud edges, oyster reefs, shoreline breaks (coves, points, jetties, pilings, guts). In cold: deeper muddy holes, bayou bends, drain mouths. After a norther, hold along the bay shore near drains. | SOURCED (TPWD; TSF Magazine, Johnsons, mid-coast) | Flats under 50 °F rarely hold or feed reds: flat-edge fit x0.6 | 5.0 (≤50 °F), 4.0 (≤58), 3.0 (≤65), 2.5 (warmer) |
| Speckled trout (yellow) | Mud and shell lined guts and ledges; gather near live shell reefs as winter goes on; drop-offs around grass flats, channels, reefs; deep rivers and channels in very cold weather; best after a norther subsides. | SOURCED (TSF Magazine Dec 2025, Hillman, Galveston Bay; TPWD) | A drop into the mid to upper 40s pushes them deep; below ~50 °F flat-edge fit x0.5 | 6.5 (≤50), 5.5 (≤58), 5.0 (≤65), 4.0 |
| Flounder (green) | Silt and clay bottoms, ambush from mud; adults leave bays for the Gulf in fall (severe front triggers mass exit); best Oct-Dec in channels and passes; holdovers winter in deep holes and channels. In-bay December ranking is low confidence. | SOURCED (TPWD) | None | 6.5 (≤52), 6.0 (≤58), 4.5 (≤65), 3.5 |
| Black drum (violet) | Sand flats and muddy sloughs to deep Gulf water; drawn to freshwater runoff; bottom feeder (crabs, mollusks, worms); cold months in channels, slopes, open bays; big fish near channels and jetties before Feb-Apr spawn. Oyster-shell preference is a GUESS. | SOURCED except shell (GUESS) | None | 6.5 (≤52), 6.0 (≤58), 4.5 (≤65), 3.5 |
| Sheepshead (orange) | Hard structure: pilings, jetty rock, riprap, rock piles, reefs; old ship-channel pilings in cold months; spawn Feb-Mar near jetties and reefs. | SOURCED (TPWD; TSF Magazine) | None | 7.0 (≤52), 6.0 (≤58), 5.0 (≤65), 4.0 |

**Feature affinity (0-1) by species** *(INFERRED: the numbers are ours)*

| Feature type | Redfish | Trout | Flounder | Black drum | Sheepshead |
|---|---|---|---|---|---|
| Drain mouth | 1.0 | 0.6 | 0.75 | 0.85 | 0.3 |
| Cut / gut | 0.9 | 1.0 | 1.0 | 1.0 | 0.5 |
| Shell edge | 0.9 | 1.0 | 0.4 | 0.85 | 0.6 |
| Flat edge | 0.9 | 0.6 | 0.5 | 0.7 | 0.2 |
| Point | 0.85 | 0.8 | 0.65 | 0.7 | 0.6 |
| Lee pocket | 0.8 | 0.7 | 0.4 | 0.6 | 0.3 |

The engine also holds per-species bottom fit, forage, clarity sensitivity, wind-exposure multiplier and front-phase fit (pre, post, warming, stable) tables. Those are in `engine.js` and are not repeated here.
**Research rules (live Dec 5, PR 19).** DJ approved P1-P4, P6-P8 and Q1-Q10 from [01 Fishing - Bay Planner species research](https://claude.ai/artifact/GZKqJ5EoNhgwKPd1tiu2d9). Each rule moves the factor it is about (species fit, front, thermal, depth, forage or tide), never the total, so scores stay under 100 without ties (PR 34, Dec 7). Each has a note in the spot's reasons: flounder fall run (first front with a 7 °F water drop after Oct 1, through Jan 31, closer to a Gulf pass ranks higher); month-by-feature tables; tide rules; drum and sheepshead seasonal structure; redfish under 59 °F shift to drains, lee pockets and cuts; trout dusk spawn and front timing; bait calendar. The page adds a 17-20 window, a flounder gig-night line and a bait line.
**Species fit gate.** A suggested spot ranks only for species whose habitat fits it (cut-off 0.65, judgment call). Flounder always gets suggestions; on Nov 1-Dec 14 its cards say "Closed season: release only".
**Known limit.** Finer structure now comes from the finder (channel edges, drains, passes, jetties, piers), but it still maps onto the six engine feature types. Pilings, pipelines and platforms are not mapped.
**Species sources (as cited Dec 4; links not recovered except where shown):** TPWD species pages for red drum, spotted seatrout, southern flounder, black drum and sheepshead; TPWD flounder rules 2026-27; Texas Saltwater Fishing Magazine winter trout, winter reds and wintertime sheepshead articles; [TSF Magazine Reports & Forecasts, December 2025](https://www.texassaltwaterfishingmagazine.com/fishing/reports-forecasts-december-2025).

## Imagery, depth and map layers
The finder turns public structure and depth data into suggested spots. Imagery is display only today; depth comes from NOAA survey grids.

| Layer | Use | Source | Status (Dec 7) |
|---|---|---|---|
| NOAA BlueTopo | Finder depth, first choice; shaded depth map layer | NOAA BlueTopo (2-16 m cells, measured vs interpolated, survey and year) | Live, PR 29 |
| NCEI CUDEM | Finder depth where BlueTopo is only generalized fill | NOAA NCEI CUDEM 1/9 arc-second (2020-2021 tiles), NAVD88 converted to MLLW | Live, PR 15 |
| NOAA ENC chart | Depth bands (fallback), dredged channels, seabed bottom type | NOAA ENC Direct | Live, PR 11, 14 |
| NOAA chart | Map base layer | NOAA chart display WMS | Live |
| Esri World Imagery | Default map base layer, display only | Esri (DJ's referrer-locked key) | Live; Esri terms bar automated analysis |
| Sentinel-2 | Latest clear scene per zone, display only | Esri Sentinel-2 Views (L2A, 10 m) | Live, PR 21 |
| USGS aerial | Hidden fallback when Esri and chart both fail | USGS | Live, PR 16 |
| TPWD oyster habitat | Reef edge spots | TPWD (Galveston Bay 2008-2016, East Matagorda 2007, Lavaca/Tres Palacios 2020, Espiritu Santo 2017 sidescan). San Antonio Bay has no public oyster map yet | Live |
| TPWD oyster restoration sites (2021) | Reef edge spots (same as oyster habitat) and the Reefs map layer | TPWD TPWD_Oyster_Restoration_Sites_Mar2021 | Live (Dec 7) |
| TPWD seagrass | Grass edge spots | TPWD merged 2021 | Live |
| OSM coastline, waterways, jetties, piers, tidal lakes | Shoreline, fetch, drains, passes, hard structure, water check | OpenStreetMap via Overpass | Live |
| TPWD public boat ramps | Nearest ramp per spot | TPWD BoatRamps_Public | Live |
| Topobathy lidar dataset 9215, NAIP analysis | Finer depth and imagery-based structure | NOAA, TxGIO | Not used |
| TPWD reef closures 2024 | Closed reef areas | TPWD | Not used |

Google and Bing imagery are excluded; their terms generally don't allow automated analysis.

### Spot-finding pipeline
Runs weekly in the deploy (Actions cache). **OSM outages (DJ, Dec 7):** every OpenStreetMap answer (shoreline, back lakes, drains, passes, piers/jetties and any later OSM query) is saved per region as a last good copy; when Overpass still fails after its retries, the run uses that copy and lists it as "Stale OSM ...". A shoreline run missing its back lakes keeps last week's shoreline. **Spot check (DJ, Dec 8):** `collector/check-spots.mjs` checks the joined spot list: at least half of the passes and narrows must carry `flowOutDeg` (`flowGuard`; skipped when there are fewer than 5). On a PR a failure blocks the merge. In the deploy the page always ships, so wind, tide and water data never go stale over the spot list: a failing list is swapped for the spot list that is live at that moment when that one passes, otherwise it ships as built, and either way the run goes red after the deploy and live check. **Water temperature age (DJ, Dec 8):** a gauge reading older than `config.waterTemp.maxAgeH` (12 h) is skipped like a gauge with no reading, the next nearby gauge is tried, and with none the zone has no live water temperature that run (listed under problems). **Drop guard:** a rebuild that loses more than 30% of any spot type that had 8+ spots in the last good list keeps the last good list instead and logs "Guard: ..." (with no saved list yet, the committed `snapshots/candidates.json`, which only holds complete runs, stands in); the guard is off for one run when the finder version (the candidates cache key, FINDER_VERSION) is bumped, so intended drops go through. A run that used a stale copy or had a failed source (a partial run) that passes the guard is published and cached, and the rebuild is tried again 6 hours later instead of a week later (Dec 8: a version-bump rebuild that came out partial was published once, then the next run fell back to the older cached list). A run that trips the guard changes neither the cached list nor its version stamp, so the next hourly run retries. Since the region split (Dec 7) the weekly shoreline + spot rebuild runs once per region (`config.regions`), one Actions job each with its own 20 min limit and cache, one at a time; `collector/merge-regions.mjs` joins them into the page files. A region whose job fails falls back to its last cached copy, or is left out and listed as a problem, so it never blanks the others. CI rebuilds every region on a PR and prints spots added, removed and moved against `snapshots/candidates.json`. Regions (Dec 8): `upper` (Crystal Beach to Port O'Connor) and `mid` (Espiritu Santo to Cedar Bayou). Boxes may overlap; a spot belongs to the region of its nearest zone among the regions whose box holds it (`spotRegion` in collector/lib.mjs), so no spot is built twice.
1. **Structure:** TPWD reef and grass patches (1 acre or more, 0.75 mi apart, 12 per zone), NOAA dredged-channel edges, OSM drain mouths, a hand list of named passes (`namedPasses`) plus OSM passes, OSM jetties, groynes, breakwaters and piers, and narrows found from the water outline (Dec 7, DJ's option C after the Taylor Lake inlet at NASA Pkwy was missed): water 100-1200 ft wide that opens at both ends onto water at least 3x as wide and 1000 ft across, within 2600 ft each way. Dead-end canals and slips never open at both ends, so they don't count. Banks shared by two touching water polygons don't count as land. Only sharp pinches are kept (narrower end at least 5x the pinch width), 1 per 5-mile cell (DJ, Dec 7). They score as a cut, with current scaled by the pinch: 5x rates like a channel edge (drain 0.5), 15x and up like a pass (drain 1); the pin sits like a pass pin (150 ft off the nearer bank, or the middle when narrower), with none within 0.5 mi of a pass or in the Houston Ship Channel box. Drains, channel edges and structure are capped at 2 each per 5-mile cell so back lakes get spots.
2. **Water check (DJ, Dec 7):** every pin sits in bay water at least 35 ft off the bank, or slides up to 600 ft to pass, or is dropped. Channel pins sit on the lip about 30 ft outside the cut; cuts under 100 ft wide are skipped, and industrial channels stay out: names matching `finderFilters.channel.excludeNamePatterns` and the Houston Ship Channel above Morgans Point (DJ, Dec 8: "Keep them out"). Pass pins sit 150 ft off the nearer bank. Drains (named or not) and narrows need bay water within 1 mi by water (DJ, Dec 8: one open-water rule; it replaced the 0.3 mi unnamed-drain test and wins over "named drains always kept"). Bay water = a point on mapped water (coastline water side, tidal back lake or bay-sized water area) with 0.5+ mi of open water in 4 or more of 16 directions, or a tidal back lake; the walk moves in about 100 ft steps and a spot fails if the search budget runs out (Dec 8, math fix 1). The open-bay and Gulf-surf tests run again after the water and depth checks move a pin (math fix 2; channel edges: Gulf test only). Narrows banks must be real land: a closed coastline ring under 2 acres is not a bank (math fix 4). Topobathy veto (PR 33): a channel, drain, structure or pass pin that BlueTopo or CUDEM shows dry at MLLW moves to the nearest wet ring point (132-528 ft out) that also passes the water check, or is dropped; no topobathy data counts as unknown, not dry.
3. **Depth:** 65 samples per point (16 directions at 0.025-0.1 mi) from BlueTopo, then CUDEM, then chart bands, converted to feet below MLLW. Each spot shows its depth source, survey and year.
4. **Sides:** up to 4 sides per reef or grass patch (90° and 0.15 mi apart). The page scores each side per window and shows the best one, so the pin moves with wind and water temperature.
5. **Output:** `data/candidates.json`, tagged suggested and unverified in the data, with basis and sources. The page does not show the words "suggested" or "unverified" (DJ, Dec 8): cards show the basis as "Why here", and the map key and layer list just say "Spot" (only DJ's own spots get a label, "Your spots"). The data tag still caps confidence at Medium. Snapshots go to `snapshots/`.
Thresholds not set by DJ are judgment calls, listed in `candidates.json` `rules` and `site/config.json` `finderFilters`.

### Map layers
Live: suggested spots, DJ's spots, ramps (zoom 12+), reefs (TPWD in-bay oyster restoration site outlines, on by default; no Gulf reefs; the same layer feeds the finder as reef/shell; Dec 7), Esri imagery, NOAA chart, Sentinel-2 latest, BlueTopo shaded depth. Not built: full reef and seagrass polygon layers (heat zones show the pieces near hot spots), reef closures, depth contours, gauge station markers, radar, animated wind.

## Scoring and interface
Each spot gets a weighted score (0-100) per species, with the reasons and a confidence level. The scale is unchanged from the prototype.
**Factor weights (live):** wind shelter 20, depth fit 18, tide movement 18, species fit 14, warming 10, water clarity 10, front timing 10, bait habitat 8. Access (was 6) is removed (DJ, Dec 5). A missing factor (for example tide) drops out and the rest are re-normalized. **Wind first (W1, DJ Dec 7):** bay tides run about a foot, so tide keeps its full 18 only at cuts, drain mouths, jetties/structure and spots within 1 mi of a Gulf pass; open-bay reefs, flats, points and pockets use 35% of it (a pick, not sourced). **Mid-coast rules (research pt 4):** R6 enclosed water (1.5 mi or less of open water every way) gets a clarity nudge on 15+ mph or post-front days; R8 a 15+ mph north wind a day or more after a front leaves tide out of the score ("left out: wind over tide") and favors drains and cuts 4 ft+ over flats; R10 Cedar Bayou counts as a Gulf pass. **Sabine rules (research pt 5):** SB1 when the Sabine (Ruliff) or Neches (Evadale) gauge is at or above its 90th flow percentile of the past year, trout fit drops in Sabine Lake north and rises on south-end reefs, channel and jetty spots; SB2 an incoming tide adds a little during that fresh spell; SB4 Jun-Aug trout fit rises on Sabine Pass channel and jetty spots. The flounder release-only tag in Sabine zones covers Louisiana's Oct 15-Nov 30 closure as well as Texas's Nov 1-Dec 14. The Galveston-only rules (Q3 tide-type bay choice, Q9 white-shrimp bays) name Galveston zones and never fire elsewhere (R1). **Wind shelter (DJ, Dec 8, after a TPWD wind test):** 7,405 dated TPWD gill-net sets (Matagorda, San Antonio, Sabine 1976-2008) joined to airport wind over each soak and the measured open water upwind showed no catch difference between wind-blown and sheltered shores at 8-15 mph, and lower catch on wind-blown shores at 15-20+. So wind shelter is neutral below 15 mph and ramps in from 15 to full at 20; there is no wind-side bonus, so under 15 mph wind direction no longer changes the ranking (except flounder); flounder keep a mild shelter preference from 8 mph (30% of the full penalty by 15, a pick). The boat call gets a "borderline" tag when the 06-17 average is 0-3 mph over either limit (15-18, 20-23 mph) (NWS ran about 3 mph high in the Dec 4-7 check); the go/caution/stay limits do not move. Analysis in analysis/windtest. **S18 salinity and clarity (TPWD nets, DJ picked "all three from the data" Dec 8):** analysis/s18 fits TPWD gill-net catch (1976-2019) against salinity and turbidity per region (R0 Galveston, R1 Matagorda/San Antonio, R2 Sabine) with a same-place model. Salinity: each zone's monthly TPWD salinity normal (or a live reading in `salinityPpt` once the collector has one) sets a species-fit multiplier from the fitted curve for trout, redfish, black drum, flounder and sheepshead where the term was significant (p<0.05), clamped 0.6-1.25, ignored under 3%. It replaces S3-S5, S7 and R2. Clarity: the zone's monthly NTU normal (S13/R17 baseline), times up to 5 with onshore wind over soft bottom (a pick), is scored on the species' fitted clear/normal/stained/muddy curve relative to its best water (S12). Species with no measured effect in a region get no clarity term, and a zone outside the fitted regions scores clarity as neutral (every zone today has curves). Tarpon and snook had too few sets (S8 unchanged). Regenerate the embedded table with analysis/s18/to-engine.py. Research rules and DJ's feedback adjust individual factors before the weighted sum; the total is never multiplied (PR 34).
**Engine behavior to keep (from the prototype):**
- **Front detection:** prior 6 hr wind southerly, next 3 hr northerly, next-3-hr wind at least 12 mph, and air temp falling at least 6 °F within 12 hr. Phases: pre (front within 18 hr), post (under 24 hr after), warming (24-72 hr), stable. Post-front adds 1 ft to the target depth. Detection also reads the 96 hours before today (Open-Meteo past hours, model analysis), so a front that passed yesterday or overnight still makes this morning "post" or "warming" (Dec 8 review). The same past hours fill today's hours before the NWS forecast starts. Without them (Open-Meteo down) it falls back to forecast hours only. **Guide reports disagree (flagged, no change, DJ Dec 8):** the TPWD weekly report archive (8,311 reports 2001-Feb 2026, analysis/reports) does not back the post-front trout move off the flats (H4: flats mentioned slightly more in post-front weeks, not robust) or the 4 ft warm-water trout target (guides report a median 8 ft at 75 F+). The same check backed the cold-water trout and redfish rules, shelter at 15+ mph, and the flounder, sheepshead and drum seasons.
- **Confidence:** drops 8% per forecast day out and 7% per year of structure-data age. High at 0.75 and above, Medium at 0.55, else Low. Found spots still marked "unverified" top out at Medium (Dec 8 review).
- **Feedback bias:** fished-it results and logged catches per spot type and species adjust the species-fit factor (0.85-1.15 strength). Thumbs only hide or keep a pin (DJ, Dec 8).
- **Explanations:** up to three positives and two negatives per spot, in plain language.
**No fixed text on the page (DJ, Dec 8: "if it's stagnant text, it needs to go").** The page shows labels, units and live data only. What the NWS forecasters wrote about fronts (live) sits below the spot list under a closed "Notes" line. Removed: the fixed bait line, the species paragraph, the go/stay marine forecast line, the advisory footer, the "saved in this browser" and "log each trip" paragraphs, and the fixed sentences on the front tag, gig night line and "best side" line. Also removed: the boat wind threshold note, the "To log a catch" line, "Pin it once" and the station table note. The test (Dec 8 review): a line that reads the same on every spot every day goes; per-spot and per-date lines (gauge name, back-water note, measured vs interpolated depth, the flounder release-only tag in season), the collapsed map key and chart labels and units stay.

**Live interface:** on a phone the header is compact (DJ, Dec 8): title, zone picker and Sign in on one row, conditions as small chips with the boat call first, a slim best-bite line, and the data time shown there only when the data is stale; the bottom panel, closed, shows its handle and one line of day chips (DJ, Dec 8-9: boat dot, day, day score, wind range, and a front mark on a front day; temps, rain, the tide lines and the firming-up tag are on the full day cards in the open panel), with the map's buttons sitting on top of it; a tap on the handle or a swipe up opens it to species, time of day, the spot card and the list, and a tap or swipe down on the handle closes it; tapping a numbered pin or the best-bite line while it is closed opens it on that spot's card; windows dawn 06-09, midday 10-13, afternoon 14-17 and dusk 17-20; top 10 suggestions, spread across the view (at most 2 suggestions within a circle 1/6 of the map width; your own spots never held back); spot card for the open or top spot (DJ, Dec 7): spot score ring (its best 2 hours) and rank for the picked window; best 2-hour window named with a one-line why only when it beats the rest of the day's median by 5+ points, otherwise "Steady all day, lo-hi" with slack dips flagged; one chart 05-21 with tide curve and high/low times, night shaded, sunrise/sunset; Detail adds hourly bite bars on a fixed 50-100 scale (tap a bar for score, tide, wind) and a slim wind/pressure/air strip; Basic/Detail choice saved in the browser; the "Best bite" headline under the boat badge uses the same 5-point rule (tap opens the card); each day button shows a day score for the zone (average of the top 5 spots' best hours / 10); public ramps hidden below zoom 12; heat zones layer (DJ, Dec 7-8; on by default): only the numbered top 10 in view get a zone; below zoom 11 the next spots at the cutoff or better, ranks 11 to 40 (`UNDER_N`), are drawn under them as small dim marks in their score color (DJ, Dec 9): the same 0.3 mi stretch of structure the glow would use, or a dot when no stretch faces the side to fish, never a whole reef, with no number and no fish, and they are gone from zoom 11 up; those scoring config map.heatMin (70) or more are colored on the 70-90+ scale and trace the structure they were scored on (the reef or grass outline, or the channel's dredged edge, within 0.6 mi of the pin, saved by the finder as `shape`) as a thin outline, with a glow along the stretch on the side to fish (channels light only that stretch, not the whole edge) and a white fish at the middle of the glow (DJ, Dec 8: "potential fish location", replaces the pin chevrons). The glow is worked out in miles by engine `zoneGlow`, not on screen: every pin position (station) of a reef or grass patch carries its own outline piece (0.35 mi, wound clockwise, `shape.in = 'R'`), a stretch counts when its outward face looks toward the side to fish (patches) or lies on that side of the pin (channel edges, banks, jetties), the stretch nearest the pin wins, and nothing past 0.3 mi from the pin is lit, so the fish always sits by its number (test: every spot, every station, 16 winds). Drain mouths follow the tide while it is moving, at any wind, because the score gives the tide full weight there (falling: the open-water side; rising: the inside end). Passes and narrows do too (DJ, Dec 8): the finder saves `flowOutDeg`, the way the falling tide runs out, found as the way to the Gulf by water on the full-detail water outline (`collector/water.mjs` `gulfField` and `flowOut`: 1 km blocks that pass the open-Gulf test seed a flood on a 50 m grid that gives all bay water its distance to the Gulf; at the pin a 12 m flood follows that distance down and the bearing 0.25 mi along it is saved); falling lights that end, rising the opposite end, and a pass or narrows with no saved direction keeps the glow on the pin while the text names the down-current end. A tidal lake's polygon edge with water on both sides (the line OSM draws across its mouth) is not treated as a bank. CI screenshots every pass with its saved direction drawn on the imagery (`GATE_FLOW` in the phone gate), because the direction comes from the outline, not from measured current. Dredged channel edges follow the wind rules like banks. Above 15 mph everything else lights the sheltered side (reefs: lee bright, windward dim). Under 15 mph the wind picks no side (DJ, Dec 8: the 8-15 mph wind-blown edge is retired; the TPWD net-data wind test found no catch lift on wind-blown shores at 8-15 mph and less catch on exposed water above 15). No stretch facing that side within 0.3 mi means an oval glow just off the pin; a spot stays ranked while its pin or its fish is on the part of the map the panel does not cover, and the fish shows the rank number when its pin is not on screen; top-10 spots under 70 keep their numbered pin but get no glow and no fish (DJ, Dec 8: a slow day leaves the map clear); a wind box in the top corner shows the wind for the top spot's zone and the score scale; a my-location button above the zoom buttons (DJ, Dec 8): off on every load, a tap shows a blue dot with its accuracy circle that follows the phone while the page is open, a second tap removes it; it never moves or zooms the map, shows no heading, keeps no track, saves and sends nothing, and stops while the page is in the background; drains trace the last 0.3 mi of the creek plus the banks at its mouth, passes and narrows their banks near the pin, jetties and piers the structure line (DJ, Dec 7: the structure at every zoom, never a blob); zoomed out (below 11) the zones and fish stand alone, numbered pins appear from zoom 11; side rule: see Settled rules (Wind, Tide): a drain mouth, pass or narrows on a moving tide by the tide, above 15 mph the sheltered side, else the patch's best-scoring side or none; tapping a zone gives the side and the top 2 reasons; 5-day plan (days 4-5 tagged "Firming up") with days 6-7 dimmed; species selector with All.
**Alert:** an hourly job scores trout and redfish suggestions for the full 5-day plan, days 0-4 (`site/config.json` → `alert.days`, 5; DJ, Dec 7). A score at or above `alert.minScore` (90; DJ, Dec 8: 80 would fire most go-wind days) in a window on a go-wind day (average 06:00-17:00 at or under 15 mph) opens a GitHub issue labeled `spot-alert` with the top 5 spots, at most one a day. Off since Dec 8 08:02 CT (DJ: too many hits, about 36 over 5 days at 90); `alert.enabled` false, flip to true to resume. The hourly job still runs and logs what it would have sent. CI's dry run prints how often each threshold would fire.
**Still planned** *(from the Salt Strong screenshot review, Dec 4)*
- Time slider, best-hours banner per spot.
- Basic and Advanced views with the hourly strip (wind, rain, air temp, pressure, tide curve), each labeled verified or estimated.
- Solunar as a small-weight GUESS factor.
- Wind-driven tide offset for future days.
- All-species ring in the runner-up color when within 3 points.

### Tide-day highlight (added Dec 5)
DJ asked for days with high water movement to stand out in the day strip, since they're good days to fish. The Texas coast usually has one high and one low a day (diurnal), with semidiurnal days (two highs, two lows) a few times a month ([TxDOT Hydraulic Design Manual](https://www.txdot.gov/manuals/des/hyd/chapter-15--coastal-hydraulic-design/section-3--stillwater-levels/astronomical-tides.html)). Anglers use "two-tide" and "four-tide" for these, and guides note that more tide changes don't always mean more current ([McBride, TSF Magazine](https://www.texassaltwaterfishingmagazine.com/fishing/tips-tricks/miscellaneous/tides-tables-fishermen-fables); [Hillman, TSF Magazine](https://texassaltwaterfishingmagazine.com/fishing/current-strategies)).
- **Data:** NOAA CO-OPS high/low predictions (`interval=hilo`) for the zone's station, already pulled for tide scoring. No extra source.
- **Per-day label, every day:** count of tide changes (2-tide or 4-tide), the day's largest high-to-low range in ft, and hours of moving water in the fishing window (outside about 45 min either side of a turn).
- **Highlight rule:** *(**Decided by DJ,** Dec 5.)* Highlight days with two highs and two lows (four tide changes) in the predictions. The point is water moving, not the level change: the tag leads with the four changes and the hours of moving water in the fishing window, with range shown second.
- **Display:** a tide tag on the day card (like the front tag), shown on dimmed days 6-7 too, since tide predictions hold up at any range.
- **Score:** no new weight at first. The tide-movement factor (weight 18) already rises with range and moving water; the highlight explains it at the day level. The trip log tests whether highlighted days actually fish better.
- **Wind override:** if six or more hours that day have a northerly wind (290°-70°) of 15 mph or more, the card adds "North wind may drain the flats". That is a rule of thumb, not a measured offset.

### Spot plans
The bait part is built as the spot card's one "Throw" line (see Settled rules, Score and species; Dec 9). No source tags on the page (no fixed text rule). Backup lure, tide timing and reassess cue are not built. The bait rules come from the TPWD weekly report tables (coast-data/tpwd-lures-tables.md), not the older lure cheat sheet. Each plan ends with a **regulations line** per species (season, bag, size), and a closed fishery is never ranked as a harvest target.

### Boat wind status
Wind only, information only (not scored). Set by DJ Dec 5: sustained wind, not gusts, judged on the average hourly NWS wind from 06:00 to 17:00.

| Average sustained wind, 06:00-17:00 | Badge |
|---|---|
| 15 mph or less | Good to run |
| Over 15, up to 20 mph | Rough, be careful |
| Over 20 mph | Too windy, stay home |

Waves, wind direction and run length aren't included. Later, if wanted: limits by area or wind direction.

## Storage, hosting, learning and rules
**Storage (live).** No database. The hourly run ships `data/latest.json`, `candidates.json`, `satellite.json` and shoreline data with each deploy. The shoreline and candidates are cached weekly in Actions. `snapshots/` in the repo keeps the latest spot list. DJ's spots, thumbs, results and trip log live in the browser on each device (export from "My spots").
**Storage (live).** Supabase account sync (DJ decided Dec 5; live Dec 7, PR 54): sign-in, per-user pins, thumbs and results under row-level security, catch log, crew sharing later. The 3-day raw store and error tally are not built.
**Hosting.** GitHub Actions (hourly at :17) plus GitHub Pages, $0 on a public repo. A keep-alive workflow stops GitHub from switching off the schedule after 60 days, and opens a GitHub issue when data is over 3 h old.
**Learning loop.** Forecast, ranked picks with reasons, fish, log, better ranking. Live: fished-it results and logged catches adjust species fit by spot type and species (0.85-1.15); thumbs only hide or keep a pin (DJ, Dec 8). *(Reconstructed: not verified against the original)* plan:
- Quick trip log: about 10 seconds or three taps, spot and conditions auto-filled, misses logged as well as catches.
- Backfill 20-30 past trips from memory; historical weather and tide are free to join to them.
- Adjust weights a few at a time and only after a minimum number of trips; physics-based starting weights, not 40 learned weights from 30 trips.
- Explore vs. exploit: roughly one trip in three on an unverified candidate.
- Later: DJ's Simrad sonar logs (.sl2/.sl3) to verify candidates and overwrite depth. Navionics web API declined (DJ, Dec 7).
- Optional: an inbox for screenshots, links and notes DJ finds, tagged by date and place and weighted by age.
**Rules**
- **Screenshots are for comparison only.** Salt Strong screenshots DJ uploads are read to compare picks. No scraping, no copying their spot locations or ratings.
- **Official and public data only** for automated pulls (NOAA, NWS, USGS, TPWD, OpenStreetMap, Open-Meteo). Esri imagery is display only. No Facebook, Instagram or Salt Strong scraping.
- **Never invent data.** Missing inputs are shown as missing, estimates are labeled, and every feature shows its source and survey year.
- **Advisory only.** Boat status never replaces the NWS marine forecast. Candidates are not promises; unmarked pipelines, shell and shallows are real hazards on a first visit. Check access, private land and oyster leases.
- **Feedback first (DJ, Dec 5).** Each piece of DJ's feedback is validated with options before any code change.
**Regulations note.** Flounder harvest is closed Nov 1 to Dec 14 (TPWD 2026-27: bag 0; otherwise 5 fish, 15 in minimum). As read Dec 3, 2026: spotted seatrout 3/day, 15-20 in, one over 28 in with tag; red drum 3/day, 20-28 in slot, one over 28 in with tag ([TPWD seatrout](https://tpwd.texas.gov/regulations/outdoor-annual/fishing/saltwater-fishing/bag-length-limits/seatrout-bag-length-limits/), [TPWD drum](https://tpwd.texas.gov/regulations/outdoor-annual/fishing/saltwater-fishing/bag-length-limits/drum-bag-length-limits)). Black drum and sheepshead limits were not checked. Confirm before keeping fish.

## Open items
- [ ] Before spring (water nearing 75 F): summer trout depth by time of day (shallow at dawn/dusk, 7-8 ft midday), option card for DJ. Fishing report watch (monthly, PR 71) pings when TPWD weekly reports resume.
**DJ's inputs**
- [x] Boat wind limits: 15 / 20 mph sustained (Dec 5)
- [x] Launches: not needed, nearest public ramp shown per spot (Dec 5)
- [x] GitHub account and `bay-planner` repo (Dec 5)
- [x] Supabase project URL and publishable key (account sync and the catch log are live)
- [ ] Known spots (ranking test)
- [x] Station pick per zone (auto-nearest until pinned; tides now per spot, PR 76)
- [ ] Review each species' rules and depth targets against experience
- [ ] Success metric before the first logged trip (fish per hour, limits per trip, keepers over 20 in, or other)
- [x] Spot alert threshold (90, DJ Dec 7-8; then turned off by DJ Dec 8, PR 77)
- [ ] Esri key expiry date (`map.esriKeyExpires`) for the 30-day warning
- [ ] Finder thresholds that are still judgment calls (patch size, spacing, caps, side spacing)
**Unanswered build questions**
- [x] Network access: cloud session is blocked; live pulls run in GitHub Actions
- [x] Stations near West Bay and San Luis Pass: auto-picked from NOAA metadata
- [x] Depth datum and units: NAVD88 to MLLW via nearest CO-OPS datums, feet
- [x] Sentinel-2 access: Esri Sentinel-2 Views
- [x] Finer structure types: channel edges, drains, passes, jetties and piers from NOAA ENC and OSM
- [x] Public boat-ramp data: TPWD BoatRamps_Public
- [ ] Whether San Luis Pass falls under marine zone GMZ335
- [ ] What the 2024 TPWD reef-closure layer covers
- [ ] Black drum, sheepshead and flounder (after Dec 14) limits from TPWD
**Terms of use to check**
- [ ] Multi-model forecast services (terms, rate limits, keys), if wind blending is built
- [x] Esri: display only; Open-Meteo: non-commercial, CC BY 4.0
- [x] Hosting: public repo, Actions minutes free
- [ ] Reddit and YouTube APIs, if public reports are added later
**Not recovered from the original**
- The data pipeline diagram (providers, fuse, verification store, engine, page)
- The original sources table and any links it held beyond those cited above
- Exact wording and order of the original build steps 2, 3, 5 and later
- Any edits DJ made directly in the original doc
