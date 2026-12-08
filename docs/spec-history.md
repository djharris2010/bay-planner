# Bay Planner spec history
Moved out of SPEC.md on Dec 8, 2026, so the spec holds only what is true now. Kept for the record; not current.

## How this was rebuilt
Rebuilt Dec 4, 2026 from three sources: the chat transcript where the spec was written (turns 112-221), the restored planner page ([01 Fishing - Bay Spot Planner](https://claude.ai/artifact/UcgBZtneWpWAMacugtEfYd), whose engine holds the species rules and data contracts), and the lure cheat sheet. The original's exact wording, its data pipeline diagram and its sources table could not be recovered.
- **Plain text:** stated in the transcript or read from the planner code.
- **Reconstructed:** marked *(Reconstructed: not verified against the original)*. The topic was in the original, but its exact content or order is my best reading.
- **Unverified:** anything the transcript itself said was unconfirmed (stations, coverage, terms) stays marked that way.
The repo code is now the reference implementation; where this spec and the code disagree on behavior, the code is what was tested.

## Build order
Steps as planned Dec 4, with status as of Dec 7.
1. **Network check and station metadata.** Done. Claude's cloud session can't reach NWS or NOAA, so all live pulls run in GitHub Actions. The collector auto-picks the nearest tide and water-temp station per zone from NOAA metadata.
2. **Providers and fuse step.** Partly done. One module per source, fail soft with a Missing note on the page. NWS is the only wind source, so no blending or outlier rejection yet.
3. **Real launches, known spots and verification store.** Launches replaced by the nearest TPWD public ramp per spot (DJ, Dec 5). Known spots: drop-a-pin, saved per device. Verification store not built.
4. **Imagery and depth coverage check.** Done another way: depth from NOAA BlueTopo and NCEI CUDEM instead of lidar dataset 9215.
5. **Candidate spot generation.** Done: the spot finder (see Spot-finding pipeline).
6. **Real map page (hosted).** Done.
7. **Hourly scoring and interface upgrades.** Partly done: hourly bite curve, spot card timeline with Basic and Detail views (PR 42). Time slider, spot plans and the trip-log backfill are not built.
**Weekend scope (from the grill-me review).** Keep the first deliverable small: five spots DJ knows well, real wind, tide and front data, and check the ranking against DJ's own judgment. If it can't match what he'd already say about known spots, don't trust it on unknown ones. Still open: DJ's known spots aren't loaded yet. Spot grading of the suggestions is running in its own thread.
