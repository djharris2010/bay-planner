# TPWD weekly report archive vs our rules: pre-registered criteria

Written Dec 8 2026 ~01:45 CT, before any report text was parsed or counted (thread "Use weekly fishing reports as a
signal"). Changes after results are read go in a dated "Amendments" section below, never edited in place.

## What is tested
Reports name a bay and a pattern, not a pin. So we test the engine's RULES (season, water temp, front phase, wind)
against the pattern guides reported for that bay and week, plus that week's measured weather. We do not compare
spot scores.

## Data
- TPWD weekly reports 2000 to Feb 2026, 14 water bodies in our zones (Bolivar, East/West/Galveston Bay, Texas City,
  Trinity, Freeport, East/West Matagorda, Port O'Connor, San Antonio, Sabine Lake, North/South Sabine).
- Unit = one report (water body + week). A report "mentions" a pattern if its text matches the term list in
  `tag.py` (frozen with this file). Species-specific tests use sentences that name the species.
- Water temp = the "NN degrees" in the report. Missing = excluded from temp tests.
- Weather = IEM ASOS hourly at the nearest station (GLS upper coast, LBX Freeport, PSX Matagorda/POC/SA, BPT Sabine).
  Front = the engine's detectFronts rule (S-to-N wind shift, 12+ mph after, 6 F+ drop in 12 h). Phase on the
  report date, same thresholds as engine.js: post <24 h since front, warming 24-72 h, else stable (pre not tested:
  reports look back, not ahead). Because a report covers the prior ~7 days, a second definition is also run:
  "front week" = any front in the 7 days before the report date.
- Wind = mean 06-17 sustained mph over the 7 days before the report date.
- Ratings (GOOD/FAIR/SLOW) are ignored: nearly all are good or fair.

## Hypotheses (engine rule -> prediction)
- H1 Trout cold gate (coldGate <50 F, depthTargets): trout sentences mention DEEP terms more and FLAT/SHALLOW terms less at <=55 F than at >=70 F.
- H2 Trout depth targets: reported trout depth (midpoint of "N-M feet") is deeper in colder bands; median per band (<55, 55-64, 65-74, 75+) within 1.5 ft of engine target (+1 ft engine post-front bump not tested).
- H3 Redfish cold: drain/bayou/marsh/back-lake terms more common at <=55 F than >=70 F; flats less.
- H4 Post-front trout: in post/warming weeks (front in prior 3 days) trout DEEP mentions higher, FLAT lower, than stable weeks.
- H5 Wind: at 7-day mean >=15 mph, PROTECTED terms (lee, protected, back lake, out of the wind, sheltered) more common than at 8-12 mph; WINDWARD terms (wind-blown, windward, "where the wind") reported share at 8-15 mph is the fish-the-wind check (descriptive, no prediction: DJ's rule is unproven).
- H6 Flounder: pass/channel/jetty/cut terms more common Oct-Dec than May-Aug.
- H7 Sheepshead: jetty/piling/rock terms: sheepshead mentions peak Feb-Apr (share of reports naming sheepshead Feb-Apr > rest of year).
- H8 Bull reds: jetty/pass/surf + redfish terms Aug-Nov > rest of year.
- H9 Trout shell: reef/shell share in trout sentences Dec-Feb > Jun-Aug.
- H10 Black drum: drum mention share Feb-Mar > rest of year.

## Match criteria
- SUPPORTS: direction as predicted, ratio >= 1.3 (or depth within criteria), Fisher exact p < 0.05, AND still same
  direction with ratio >= 1.15 after (a) leaving out the single most frequent report author, (b) weighting every
  author equally (cap at 30 reports per author per cell, random sample, seed 1).
- CONTRADICTS: opposite direction, p < 0.05, survives the same two checks.
- NO SIGNAL: anything else, or fewer than 30 reports in a compared cell.
- Back lakes are under-reported, so absence of back-lake mentions is never read as evidence against back lakes.
- Results are reported region by region (Galveston complex, Matagorda/POC/SA, Sabine) and pooled.

## What a result can change
Nothing automatically. Each SUPPORTS / CONTRADICTS goes to DJ as an option (keep rule, adjust, or flag as
guide-contradicted). No score change without his pick.

## Amendments
- A1 (Dec 8 ~02:05 CT, after seeing page format, before any counting): many weekly texts are copied verbatim from
  the prior week. Exact duplicate texts within a water body (case and whitespace folded) count once (first date).
- A2 (same time): early reports carry no "Report by" name. An unattributed report gets the pseudo-author
  "unattributed:<water body>" so the leave-one-author-out check is not just "drop all old reports".
- A3: Port O'Connor returned no reports from the archive form; Galveston Bay (6 yrs), Sabine Lake (8) and San
  Antonio Bay (3) are thin. Tests use what exists.
