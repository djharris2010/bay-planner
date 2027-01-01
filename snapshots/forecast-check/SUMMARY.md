# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 27 days (2026-12-05 to 2026-12-31), 1892 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 275 | +1.8 mph | 2.6 mph | 87% | 29 | 6 | 2.2 F | +0.9 hPa | -0.7 F | 58 min | 0.38 ft | 0.49 ft | 0.20 ft | - |
| 1 | 297 | +2.1 mph | 2.8 mph | 86% | 37 | 5 | 2.3 F | +1.4 hPa | -0.1 F | 58 min | 0.40 ft | 0.51 ft | 0.31 ft | 0.9 |
| 2 | 286 | +1.9 mph | 2.9 mph | 85% | 33 | 10 | 2.4 F | +1.8 hPa | +0.2 F | 58 min | 0.39 ft | 0.50 ft | 0.48 ft | 1.2 |
| 3 | 275 | +2.1 mph | 3.3 mph | 83% | 32 | 13 | 2.4 F | -0.0 hPa | +0.5 F | 59 min | 0.38 ft | 0.50 ft | 0.50 ft | 1.4 |
| 4 | 264 | +1.7 mph | 3.1 mph | 89% | 22 | 6 | 2.7 F | +0.1 hPa | +0.8 F | 58 min | 0.40 ft | 0.51 ft | 0.51 ft | 1.5 |
| 5 | 253 | +1.3 mph | 3.4 mph | 80% | 33 | 18 | 2.9 F | -0.4 hPa | +1.1 F | 58 min | 0.40 ft | 0.51 ft | 0.51 ft | 1.7 |
| 6 | 242 | +1.5 mph | 3.8 mph | 76% | 36 | 21 | 3.2 F | -0.5 hPa | +1.4 F | 59 min | 0.39 ft | 0.51 ft | 0.51 ft | 1.8 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 26 | +0.2 mph | 1.8 mph | 96% |
| lower_gb | 27 | +4.1 mph | 4.4 mph | 74% |
| upper_gb | 26 | +3.1 mph | 3.1 mph | 81% |
| trinity | 26 | +2.7 mph | 3.0 mph | 85% |
| west_bay | 27 | +2.1 mph | 2.3 mph | 89% |
| san_luis | 27 | +2.0 mph | 2.5 mph | 85% |
| christmas | 27 | -0.6 mph | 2.0 mph | 96% |
| east_mat | 27 | +3.2 mph | 3.3 mph | 81% |
| mat_east | 27 | +3.7 mph | 3.9 mph | 78% |
| mat_west | 27 | +0.7 mph | 1.8 mph | 89% |
| tres_palacios | 27 | +1.4 mph | 2.3 mph | 89% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-27 east_mat: forecast 16.6 mph (caution), measured 13 mph (go)
- 2026-12-27 lower_gb: forecast 18.3 mph (caution), measured 10.3 mph (go)
- 2026-12-27 mat_east: forecast 18 mph (caution), measured 13 mph (go)
- 2026-12-27 san_luis: forecast 17 mph (caution), measured 14.5 mph (go)
- 2026-12-30 mat_west: forecast 12.2 mph (go), measured 15.9 mph (caution)
- 2026-12-30 tres_palacios: forecast 12.6 mph (go), measured 15.9 mph (caution)
