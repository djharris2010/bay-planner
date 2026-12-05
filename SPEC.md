> Exported Dec 5, 2026 from the Claude Doc "01 Fishing - Bay Planner build spec" (https://claude.ai/artifact/WYpr5R7CL3jCZUF9mpvo4h). The doc is the master; re-export when it changes.

# 01 Fishing - Bay Planner build spec
2026-12-04 · DJ
This is the blueprint for building the Bay Spot Planner in Claude Code from a private GitHub repo; export it as `SPEC.md`. It replaces the original "Bay Planner build spec" (Dec 4, 2026), which was lost.

## How this was rebuilt
Rebuilt Dec 4, 2026 from three sources: the chat transcript where the spec was written (turns 112-221), the restored planner page ([01 Fishing - Bay Spot Planner](https://claude.ai/artifact/UcgBZtneWpWAMacugtEfYd), whose engine holds the species rules and data contracts), and the lure cheat sheet. The original's exact wording, its data pipeline diagram and its sources table could not be recovered.
- **Plain text:** stated in the transcript or read from the planner code.
- **Reconstructed:** marked *(Reconstructed: not verified against the original)*. The topic was in the original, but its exact content or order is my best reading.
- **Unverified:** anything the transcript itself said was unconfirmed (stations, coverage, terms) stays marked that way.
The prototype code in `bay-planner.zip` (engine, page, forecast template, README) is the reference implementation; where this spec and the code disagree on behavior, the code is what was tested.

## Purpose and scope decisions
The planner narrows a pre-trip decision to a few spots for a chosen species, day and hour, with the reasons shown. It is built for one angler (DJ), one boat (2023 Simmons Revolution 23, Mercury 450R) and three areas: Galveston West Bay, San Luis Pass and East Matagorda Bay.

| Decision | What was settled |
|---|---|
| Use | Pre-trip planning at home, not an in-boat navigator. |
| Detail level | Spot level (structure features), not area-level calls. |
| Planning window | Rolling 3-day plan as the main view; days 4-7 shown dimmed as an outlook so an incoming front is visible. Tides are the exception and are reliable beyond 3 days. |
| Data shown | One blended value per variable. Individual sources stay hidden unless they disagree enough to matter (for example, wind sources more than about 5 mph apart near the boat wind line). |
| Data kept | Raw forecasts and observations for the last 3 days only, plus a permanent error tally per source, variable, forecast distance and condition. |
| Hosting | Free first: GitHub scheduled job as the collector plus free static page hosting. Move to a roughly $4-6/month small server only if the free route misses pulls. Pricing not checked. |
| Species | Five, each scored separately: redfish (red), speckled trout (yellow), flounder (green), black drum (violet), sheepshead (orange). |
| Score | Unchanged from the prototype. DJ reviewed it and chose not to rescale it (Dec 4). |
| Scoring style | Rule-based, transparent weight table; no AI calls at runtime, so no running Claude cost. |
| Spots | Generated from structure data, not picked from a curated list. Spots DJ already knows can be marked so the gem score skips them. |

**Gem score.** Each candidate gets a habitat-quality score and a fishing-pressure estimate (distance by water from ramps, shallowness of the approach, presence on popular layers). High quality with low pressure ranks as a gem.
**Out of scope.** No scraping of Facebook, Instagram or Salt Strong. Salt Strong comparison stays an informal, on-demand screenshot upload, not a build feature.

## Build order
Start at step 1: it confirms the Claude Code cloud session can reach NWS and NOAA, which is the first thing that could block the build. Steps 1, 4 and 6 are as described in the transcript; the content of steps 2, 3, 5 and 7 is *(Reconstructed: not verified against the original)* from the transcript's statement that steps 1-3 cover real data in.
- **Network check and station metadata.** Confirm the session can reach the NWS API and NOAA CO-OPS. If blocked, raise the environment's network access level (which setting is needed was not verified). Pull NOAA's station metadata, list every station near the three areas with the sensors each reports (water level, water temperature, wind, pressure), and have DJ pick one per area.
- **Providers and fuse step.** One small module per source, each returning the same normalized hourly format (units, source name, issue time). Apply the fusion rules in the data sources section, reject outliers, fail soft when a source is down and say so on the page. Load NOAA tide predictions and gauge water temperature first; they are the biggest accuracy gains.
- **Real launches, known spots and verification store.** Replace the four sample launches with DJ's real ones. Load DJ's known spots (also used as the gem-score exclusion list). Start saving every pulled forecast and the matching observations (3-day raw store plus permanent error tally).
- **Imagery and depth coverage check.** Check NOAA Data Access Viewer dataset 9215 (2018-19 topobathy lidar) for West Bay, San Luis Pass and East Matagorda. Pull one test tile and report the share of "no bottom found" points. Run shape detection on that tile. **Pass test:** it finds a spot DJ already fishes.
- **Candidate spot generation.** Build one depth map (topobathy first, old DEM where no bottom return), add TPWD oyster and seagrass layers, detect candidate shapes by rule, output polygons tagged "unverified" with source, image date, confidence and best species.
- **Real map page (hosted).** Map with free chart or imagery tiles, spot polygons colored by species, rank numbers, wind arrow, gauge stations, layer toggles. Needs hosting; the published preview page cannot load map tiles.
- **Hourly scoring and interface upgrades.** Hourly scores with a time slider, best-hours banner, Basic and Advanced views, hourly strip with pressure trend, spot plans with lure suggestions and a regulations line, quick trip log with backfill.
**Weekend scope (from the grill-me review).** Keep the first deliverable small: five spots DJ knows well, real wind, tide and front data, and check the ranking against DJ's own judgment. If it can't match what he'd already say about known spots, don't trust it on unknown ones. Species and trip backfill first; gem hunting last.

## Data sources and fusion
Blend where sources are interchangeable, take the authoritative source where one exists, and correct everything against observations. Weights start as reasoned guesses and become measured from the error tally.

| Variable | Combine how | Source(s) |
|---|---|---|
| Tide predictions | One source per station, no averaging (harmonic predictions) | NOAA CO-OPS |
| Tide actually reached | Prediction plus a wind-driven offset learned from live gauge water levels | NOAA CO-OPS, TCOON gauges |
| Wind speed and direction | Weighted blend by forecast horizon; direction averaged as a vector | NWS gridded forecast, HRRR (first 48 hr), one or two global models beyond |
| Air temp, cloud, rain chance | Median of sources; rain amount handled with care, not averaged | Same as wind |
| Pressure and trend | Hourly value with rising, falling or steady arrow | NWS / NOAA |
| Water temperature | Gauge readings only, projected forward from air temp trend and labeled as an estimate | NOAA / TCOON gauges |
| Front timing | Derived from blended wind shift and temperature drop, checked against the NWS forecast discussion | Derived |
| River inflow | Freshwater push, especially Brazos and Trinity | USGS gauges |
| Sun, moon, solunar | Computed from astronomy formulas, no feed | Computed |

The marine text forecast for Galveston Bay is NWS zone GMZ335; Matagorda Bay is GMZ330. For go/stay decisions, NWS marine wind overrides consumer apps when they disagree.

### Candidate gauge stations (unconfirmed)
Found by page title on Dec 4, 2026. Sensors, exact locations and active status were **not** confirmed because NOAA station pages load data by script. No West Bay or San Luis Pass station was confirmed. Build step 1 replaces this list with NOAA's station metadata.

| Station | ID | Area it may serve | Status |
|---|---|---|---|
| Galveston Pier 21 | 8771450 | Galveston / West Bay east end | Page found, sensors unconfirmed |
| Eagle Point | 8771013 | Galveston Bay | Page found, sensors unconfirmed |
| Matagorda Bay PORTS | mg0101 | Matagorda Bay | Page found, sensors unconfirmed |
| East Matagorda (NDBC) | EMAT2 | East Matagorda | Page found, sensors unconfirmed |

**Gauge lookup.** For the selected spot or map center, show the nearest station's tide and water temperature with its name and distance (for example "Eagle Point, 9 mi"). Past a set distance, lower confidence on temperature-driven rules instead of treating the gauge as exact. Water temperature is shown only as measured points, never as smooth bay-wide contours.
**Terms.** NWS and NOAA are free and public. Terms, rate limits and keys for multi-model services were not checked.

### Data contract (from the prototype engine)
- **Hourly forecast:** `{h, windMph, windFrom, airF, cloud, pressure}` with `h` = hours from start; `cloud` 0-1; `windFrom` in degrees.
- **Tide events:** `{h, type: 'H'|'L', ft}`. No tide data means tide is left out of the score and the other weights are re-normalized, never guessed.
- **Water temperature:** one value per day (`waterF[]`), measured or labeled estimate.
- **Spot:** `{id, area, name, type, orientationDeg, depthShallowFt, depthDeepFt, bottom, drain, fetchMi, launch:{id,name,miles}, vintage}`. `type` is one of drain_mouth, cut, shell_edge, point, flat_edge, lee_pocket; `bottom` is mud, shell, grass, mixed or sand; `vintage` is the survey year. Real spots become polygons with coordinates.
- **Trip log entry:** spot, spot type, species, lure or bait, result (0 none, 1 fish, 2 good), with conditions attached automatically.

## Species profiles and rules
Each species is scored separately on the same spots. Rules are tagged **SOURCED** (stated by a source), **INFERRED** (follows from sources, but the number is ours) or **GUESS** (no source found). All numbers are starting values for DJ and the trip log to correct. Several sources describe the mid-coast, not Galveston Bay. Rules and numbers below are copied from the restored planner engine (revised Dec 4, 2026).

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
**Known limit.** With only six feature types, trout, black drum and sheepshead rank nearly the same spots. Real structure needs finer types: pilings, bulkheads, jetties, riprap, pipeline crossings, platforms and channel edges. Sheepshead rankings are not reliable until those exist.
**Species sources (as cited Dec 4; links not recovered except where shown):** TPWD species pages for red drum, spotted seatrout, southern flounder, black drum and sheepshead; TPWD flounder rules 2026-27; Texas Saltwater Fishing Magazine winter trout, winter reds and wintertime sheepshead articles; [TSF Magazine Reports & Forecasts, December 2025](https://www.texassaltwaterfishingmagazine.com/fishing/reports-forecasts-december-2025).

## Imagery, depth and map layers
The goal is for the build to scan free imagery and lidar for structure and turn it into candidate spots. Imagery shows shapes, not depth; depth comes from lidar where the laser saw the bottom.

| Layer | What it finds | Free source | Date / status |
|---|---|---|---|
| Topobathy lidar (green laser) | Real bottom depth where the laser reached it: holes, drop-offs, old channels | [NOAA NGS Topobathy Lidar, Galveston to Corpus Christi](https://www.fisheries.noaa.gov/inport/item/63297); [Data Access Viewer](https://coast.noaa.gov/dataviewer) dataset 9215; bulk on AWS | Flown Oct 22, 2018 to May 31, 2019. Main extent fits East Matagorda; West Bay and San Luis Pass coverage **unconfirmed**. Depth reach in murky water unknown. |
| Standard lidar (infrared, 1 m) | Marsh edges, shoreline cuts, drains above water. No bay-floor depth. | [BEG West and East Bays lidar report](https://www.beg.utexas.edu/files/content/beg/research/TSCPWest-EastBaysLIDARfinalreport.pdf); [NOAA lidar record](https://www.fisheries.noaa.gov/inport/item/57961) | 2018 |
| NAIP / StratMap aerial (1 m, color + infrared) | Visible shell, grass, mud/sand color changes, drains, shoreline structure | [TNRIS StratMap orthoimagery](https://geographic.texas.gov/stratmap/orthoimagery); [Texas GLO catalog](https://glo.texas.gov/land/gis-maps-and-data/aerial-imagery-lidar-data-2010-2019) | Latest statewide refresh 2022; tile terms not checked |
| NOAA post-storm aerial | Sometimes finer than NAIP | [NOAA Freeport 2024 4-band mosaic](https://www.fisheries.noaa.gov/inport/item/74807) | 2024; footprint not checked |
| Sentinel-2 (10 m) | Recent water color and clarity, large grass or bottom contrast in clear periods | Free | Revisit rate and access not confirmed; [a Baltic study](https://macau.uni-kiel.de/receive/macau_mods_00002720) suggests weak results in turbid water |
| Old bay-floor DEM | Rough big-picture depth only | [NOAA Galveston coastal DEM](https://catalog.data.gov/dataset/galveston-texas-coastal-digital-elevation-model) | Soundings 1897-2006 |
| TPWD oyster habitat | Shell reef polygons | [GalvestonBay_TPWDOysterHabitat_2008_2016](https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services/GalvestonBay_TPWDOysterHabitat_2008_2016/FeatureServer/0) | 2008-2016; may predate Harvey changes |
| TPWD oyster reef closures | Closed reef areas (regulation) | [TPWD_Oyster_Reef_Closures_2024_Galveston_Bay](https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services/TPWD_Oyster_Reef_Closures_2024_Galveston_Bay/FeatureServer/0) | 2024; contents not yet read |
| TPWD seagrass | Grass bed polygons | [TPWD Seagrass map service](https://tpwd.texas.gov/server/rest/services/GIS/Seagrass/MapServer); [West Galveston and Christmas Bay 2015](https://services1.arcgis.com/1mtXwieMId59thmg/ArcGIS/rest/services/SeagrassTPWD_2015_WGalvBay_ChristmasBay/FeatureServer/layers) | West Bay coverage 2015 |

Google and Bing imagery are excluded; their terms generally don't allow automated analysis.

### Spot-finding pipeline
- Download tiles for the three areas (all public; no scraping).
- Build one depth map: topobathy first, old DEM where there is no bottom return. Tag every cell with its source. "No bottom found" means unknown, not deep.
- Detect shapes by rule: holes on flats at least 1.5 ft deeper than surroundings, drop-offs and channel edges, drain and creek mouths, isolated shell or grass patches in NAIP, man-made structure.
- Compare dates: a feature seen in 2018-19 lidar and a later image is more believable; a missing one is flagged as changed.
- Output **polygons**, not pins, tagged "unverified" with source, image date, confidence and best species, until DJ has fished them. Sonar tracks and the trip log are the confirmation.
Convert datum and units (meters, NAVD88 vs mean tide) before anything is shown in feet.

### Map layers
Spots (polygons colored by species), oyster, seagrass, reef closures, depth contours, shaded relief, satellite or aerial imagery, NOAA chart, gauge stations, launches. Contours are drawn only where lidar saw the bottom, with the survey year shown, and DJ's sonar tracks can overwrite them; 1-ft contours elsewhere would imply precision the data doesn't have. Weather radar and animated wind are lower priority.

## Scoring and interface
Each spot gets a weighted score (0-100) per species, with the reasons and a confidence level. The scale and weights stay as in the prototype.
**Factor weights (prototype defaults, editable in the UI):** wind shelter 20, depth fit 18, tide movement 18, species fit 14, warming 10, water clarity 10, front timing 10, bait habitat 8, access 6. A missing factor (for example tide) drops out and the rest are re-normalized.
**Engine behavior to keep (from the prototype):**
- **Front detection:** prior 6 hr wind southerly, next 3 hr northerly, next-3-hr wind at least 12 mph, and air temp falling at least 6 °F within 12 hr. Phases: pre (front within 18 hr), post (under 24 hr after), warming (24-72 hr), stable. Post-front adds 1 ft to the target depth.
- **Confidence:** drops 8% per forecast day out and 7% per year of structure-data age. High at 0.75 and above, Medium at 0.55, else Low.
- **Trip-log bias:** per spot type and species, capped at ±15%.
- **Explanations:** up to three positives and two negatives per spot, in plain language.
**Additions for the build** *(from the Salt Strong screenshot review, Dec 4)*
- **Hourly scoring** with a time slider, replacing the three windows (dawn 06-09, midday 10-13, afternoon 14-17).
- **Best-hours banner** per spot and species, with the reason.
- **Basic and Advanced views.** Basic: ranked spots and best window. Advanced adds the hourly strip: wind with direction, rain, air temp, pressure with trend arrow, tide curve with the hourly score behind it, each labeled verified or estimated.
- **Solunar** as a small-weight factor tagged GUESS, shown in the explanation like any other factor. The trip log tests it; its weight drops toward zero if catches don't line up.
- **Wind-driven tide offset** in tide scoring (north wind after a front can drain the flats below the table).
- **Day display:** 3-day plan, days 4-7 dimmed.
- **Species views:** single species, or All species where each polygon takes the color of its best species, with a ring in the runner-up color if within 3 points.
- **Phone-first layout,** large tap targets, readable in sunlight.

### Tide-day highlight (added Dec 5)
DJ asked for days with high water movement to stand out in the day strip, since they're good days to fish. The Texas coast usually has one high and one low a day (diurnal), with semidiurnal days (two highs, two lows) a few times a month ([TxDOT Hydraulic Design Manual](https://www.txdot.gov/manuals/des/hyd/chapter-15--coastal-hydraulic-design/section-3--stillwater-levels/astronomical-tides.html)). Anglers use "two-tide" and "four-tide" for these, and guides note that more tide changes don't always mean more current ([McBride, TSF Magazine](https://www.texassaltwaterfishingmagazine.com/fishing/tips-tricks/miscellaneous/tides-tables-fishermen-fables); [Hillman, TSF Magazine](https://texassaltwaterfishingmagazine.com/fishing/current-strategies)).
- **Data:** NOAA CO-OPS high/low predictions (`interval=hilo`) for the area's chosen station, already pulled for tide scoring. No extra source.
- **Per-day label, every day:** count of tide changes (2-tide or 4-tide), the day's largest high-to-low range in ft, and hours of moving water in the fishing window (outside about 45 min either side of a turn).
- **Highlight rule:** *(**Decided by DJ,** Dec 5.)* Highlight days with two highs and two lows (four tide changes) in the predictions. The point is water moving, not the level change: the tag leads with the four changes and the hours of moving water in the fishing window, with range shown second.
- **Display:** a tide tag on the day card (like the front tag), shown on dimmed days 4-7 too, since tide predictions hold up beyond 3 days.
- **Score:** no new weight at first. The tide-movement factor (weight 18) already rises with range and moving water; the highlight explains it at the day level. The trip log tests whether highlighted days actually fish better.
- **Wind override:** predicted movement can be erased by a strong north wind after a front. When the wind-driven offset is large, the tag says so.

### Spot plans
Each ranked spot gets a short plan: first lure, backup, tide timing and a reassess cue (for example at slack). It uses the real tide stage and water temperature, and lure suggestions are tagged SOURCED, INFERRED or GUESS. The lure cheat sheet ([01 Fishing - Redfish and trout lure cheat sheet](https://claude.ai/artifact/RbNy8aDP2CPNGT7BRVCWGh)) is the starting rule set. Each plan ends with a **regulations line** per species (season, bag, size), and a closed fishery is never ranked as a harvest target.

### Boat wind status
Wind only, using the strongest hourly wind in the day's fishing window. The 12 and 18 mph values are placeholders, not safety guidance; DJ sets the real ones.

| Input label | Default |
|---|---|
| Good boating wind, up to (mph) | 12 (placeholder) |
| Too windy, stay home above (mph) | 18 (placeholder) |

| Peak wind | Badge |
|---|---|
| At or below the first number | Good to run |
| Above the first, at or below the second | Rough, be careful |
| Above the second | Too windy, stay home |

A one-line note under the controls explains the two numbers and says that waves, wind direction and run length aren't included. Spot cards warn when wind is above the stay-home line, and on a rough day when the run is over 6 mi. Longer runs in stronger wind also lower the access score. Later: limits by area or wind direction, and fetch.

## Storage, hosting, learning and rules
**Storage.** One file-based database; no database server.

| Store | Size (rough) | Kept |
|---|---|---|
| Raw forecasts and observations | A few MB | Last 3 days |
| Error tally per source, variable, horizon, condition | Under 1 MB a year | Permanent |
| Trip log | Under 1 MB a year | Permanent |
| Spot database (coordinates, depth, structure, survey year) | A few MB | Permanent |
| Raw map layers | A few hundred MB | Optional; only processed spots need to live with the app |

**Hosting.** GitHub scheduled job (collector) plus free static page hosting, $0. Scheduled jobs can run a few minutes late and the free tier has a monthly minutes allowance; an hourly job should fit but check it. Fallback: small cloud server at roughly $4-6/month. Running on DJ's laptop leaves gaps when it sleeps. None of these prices were checked.
**Learning loop.** Forecast, ranked picks with reasons, fish, log, better ranking. *(Reconstructed: not verified against the original)* details:
- Quick trip log: about 10 seconds or three taps, spot and conditions auto-filled, misses logged as well as catches.
- Backfill 20-30 past trips from memory; historical weather and tide are free to join to them.
- Adjust weights a few at a time and only after a minimum number of trips; physics-based starting weights, not 40 learned weights from 30 trips.
- Explore vs. exploit: roughly one trip in three on an unverified candidate.
- Optional later: sonar and GPS track import (Garmin, Lowrance or Navionics) to verify candidates and overwrite depth.
- Optional: an inbox for screenshots, links and notes DJ finds, tagged by date and place and weighted by age.
**Rules**
- **Screenshots are for comparison only.** Salt Strong screenshots DJ uploads are read to compare picks. No scraping, no copying their spot locations or ratings.
- **Official and public data only** for automated pulls (NOAA, NWS, USGS, TPWD). No Facebook, Instagram or Salt Strong scraping.
- **Never invent data.** Missing inputs are shown as missing, estimates are labeled, and every feature shows its source and survey year.
- **Advisory only.** Boat status never replaces the NWS marine forecast. Candidates are not promises; unmarked pipelines, shell and shallows are real hazards on a first visit. Check access, private land and oyster leases.
**Regulations note.** Flounder harvest is closed Nov 1 to Dec 14 (TPWD 2026-27: bag 0; otherwise 5 fish, 15 in minimum). As read Dec 3, 2026: spotted seatrout 3/day, 15-20 in, one over 28 in with tag; red drum 3/day, 20-28 in slot, one over 28 in with tag ([TPWD seatrout](https://tpwd.texas.gov/regulations/outdoor-annual/fishing/saltwater-fishing/bag-length-limits/seatrout-bag-length-limits/), [TPWD drum](https://tpwd.texas.gov/regulations/outdoor-annual/fishing/saltwater-fishing/bag-length-limits/drum-bag-length-limits)). Black drum and sheepshead limits were not checked. The app pulls these from TPWD and shows the as-of date; confirm before keeping fish.

## Open items
**DJ's inputs**
- Real boat wind limits for "Good boating wind, up to" and "Too windy, stay home above" (replace 12 and 18 mph)
- Launches used in each area
- Known spots (for testing and gem-score exclusion)
- Station pick per area from build step 1
- Review each species' rules and depth targets against experience
- Success metric before the first logged trip (fish per hour, limits per trip, keepers over 20 in, or other)
- Create GitHub account and private `bay-planner` repo; upload `bay-planner.zip` contents and this spec as `SPEC.md`
**Unanswered build questions**
- Which network access setting lets the cloud session reach NWS and NOAA
- Which stations report water level and water temperature near West Bay and San Luis Pass
- Topobathy dataset 9215 coverage for West Bay and San Luis Pass, and share of "no bottom found" points
- Depth datum and unit conversion to feet
- Sentinel-2 access and revisit rate
- What the 2024 TPWD reef-closure layer covers
- Finer structure types (pilings, jetties, riprap, pipelines, platforms, channel edges) and where to source them
- Public boat-ramp data source
- Black drum, sheepshead and flounder (after Dec 14) limits from TPWD
**Terms of use to check**
- Multi-model forecast services (terms, rate limits, keys)
- Map layers and imagery tiles (NAIP/TNRIS, NOAA charts, USGS)
- Hosting free-tier limits (GitHub Actions minutes, static hosting)
- Reddit and YouTube APIs, if public reports are added later
**Not recovered from the original**
- The data pipeline diagram (providers, fuse, verification store, engine, page)
- The original sources table and any links it held beyond those cited above
- Exact wording and order of the original build steps 2, 3, 5 and later
- Any edits DJ made directly in the original doc
