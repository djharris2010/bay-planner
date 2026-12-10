# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 5 days (2026-12-05 to 2026-12-09), 209 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 44 | +2.1 mph | 2.6 mph | 68% | 12 | 2 | 1.9 F | +1.0 hPa | -0.2 F | 53 min | 0.41 ft | 0.47 ft | 0.18 ft | - |
| 1 | 55 | +2.6 mph | 3.0 mph | 62% | 19 | 2 | 2.0 F | +1.1 hPa | -0.2 F | 50 min | 0.46 ft | 0.50 ft | 0.33 ft | 1.5 |
| 2 | 44 | +2.8 mph | 3.1 mph | 57% | 16 | 3 | 1.9 F | +0.4 hPa | +0.6 F | 49 min | 0.39 ft | 0.45 ft | 0.40 ft | 2.4 |
| 3 | 33 | +2.1 mph | 2.6 mph | 67% | 8 | 3 | 2.0 F | -1.6 hPa | +1.6 F | 52 min | 0.32 ft | 0.39 ft | 0.39 ft | - |
| 4 | 22 | +2.6 mph | 2.8 mph | 82% | 4 | 0 | 2.1 F | -0.3 hPa | +2.2 F | 44 min | 0.45 ft | 0.45 ft | 0.45 ft | - |
| 5 | 11 | +2.9 mph | 3.2 mph | 64% | 4 | 0 | 2.0 F | +0.4 hPa | +1.7 F | 32 min | 0.53 ft | 0.53 ft | 0.53 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 5 | +1.1 mph | 1.6 mph | 80% |
| lower_gb | 5 | +4.8 mph | 4.8 mph | 40% |
| upper_gb | 5 | +3.2 mph | 3.2 mph | 40% |
| trinity | 5 | +2.8 mph | 2.8 mph | 60% |
| west_bay | 5 | +1.9 mph | 1.9 mph | 100% |
| san_luis | 5 | +2.7 mph | 2.9 mph | 60% |
| christmas | 5 | +0.2 mph | 2.0 mph | 80% |
| east_mat | 5 | +4.4 mph | 4.4 mph | 40% |
| mat_east | 5 | +5.4 mph | 5.4 mph | 40% |
| mat_west | 5 | +1.0 mph | 1.5 mph | 80% |
| tres_palacios | 5 | +1.6 mph | 2.2 mph | 60% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-05 east_mat: forecast 16.3 mph (caution), measured 9 mph (go)
- 2026-12-05 lower_gb: forecast 15.1 mph (caution), measured 10.1 mph (go)
- 2026-12-05 mat_east: forecast 16.6 mph (caution), measured 9 mph (go)
- 2026-12-05 mat_west: forecast 15.6 mph (caution), measured 12.4 mph (go)
- 2026-12-05 san_luis: forecast 15.7 mph (caution), measured 8.6 mph (go)
- 2026-12-05 tres_palacios: forecast 17.8 mph (caution), measured 12.4 mph (go)
- 2026-12-05 upper_gb: forecast 15.7 mph (caution), measured 11.6 mph (go)
- 2026-12-06 east_mat: forecast 15.2 mph (caution), measured 11.1 mph (go)
- 2026-12-06 lower_gb: forecast 15.1 mph (caution), measured 8.9 mph (go)
- 2026-12-06 mat_east: forecast 15.5 mph (caution), measured 11.1 mph (go)
- 2026-12-06 san_luis: forecast 15.7 mph (caution), measured 12.7 mph (go)
- 2026-12-06 tres_palacios: forecast 16 mph (caution), measured 12.3 mph (go)
- 2026-12-06 trinity: forecast 15.3 mph (caution), measured 9.8 mph (go)
- 2026-12-06 upper_gb: forecast 15.3 mph (caution), measured 9.8 mph (go)
- 2026-12-07 bolivar_east: forecast 14.1 mph (go), measured 15.3 mph (caution)
- 2026-12-07 christmas: forecast 12.6 mph (go), measured 15.3 mph (caution)
- 2026-12-07 east_mat: forecast 15.9 mph (caution), measured 11.8 mph (go)
- 2026-12-07 lower_gb: forecast 17.2 mph (caution), measured 11.2 mph (go)
- 2026-12-07 mat_east: forecast 18.2 mph (caution), measured 11.8 mph (go)
- 2026-12-07 trinity: forecast 15.4 mph (caution), measured 14.6 mph (go)
- 2026-12-07 upper_gb: forecast 15.7 mph (caution), measured 14.6 mph (go)
