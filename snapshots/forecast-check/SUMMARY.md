# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 7 days (2026-12-05 to 2026-12-11), 363 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 66 | +2.4 mph | 2.7 mph | 70% | 18 | 2 | 2.3 F | +0.9 hPa | -0.3 F | 56 min | 0.33 ft | 0.40 ft | 0.18 ft | - |
| 1 | 77 | +2.7 mph | 2.9 mph | 65% | 25 | 2 | 2.4 F | +1.2 hPa | -0.2 F | 53 min | 0.37 ft | 0.43 ft | 0.30 ft | 1.1 |
| 2 | 66 | +2.4 mph | 2.7 mph | 68% | 17 | 4 | 2.5 F | +1.0 hPa | +0.9 F | 53 min | 0.31 ft | 0.39 ft | 0.34 ft | 1.7 |
| 3 | 55 | +1.7 mph | 2.2 mph | 76% | 9 | 4 | 2.8 F | -0.9 hPa | +1.8 F | 55 min | 0.25 ft | 0.34 ft | 0.34 ft | 1.9 |
| 4 | 44 | +0.9 mph | 2.5 mph | 89% | 4 | 1 | 3.3 F | -0.0 hPa | +2.7 F | 52 min | 0.30 ft | 0.36 ft | 0.36 ft | 1.8 |
| 5 | 33 | -0.5 mph | 2.7 mph | 85% | 4 | 1 | 4.4 F | -0.1 hPa | +3.1 F | 51 min | 0.28 ft | 0.36 ft | 0.36 ft | - |
| 6 | 22 | -3.0 mph | 3.1 mph | 95% | 0 | 1 | 6.0 F | +0.1 hPa | +3.0 F | 60 min | 0.15 ft | 0.27 ft | 0.27 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 7 | +0.8 mph | 1.3 mph | 86% |
| lower_gb | 7 | +4.9 mph | 4.9 mph | 43% |
| upper_gb | 7 | +3.3 mph | 3.3 mph | 43% |
| trinity | 7 | +3.1 mph | 3.1 mph | 57% |
| west_bay | 7 | +2.1 mph | 2.1 mph | 86% |
| san_luis | 7 | +2.8 mph | 2.9 mph | 57% |
| christmas | 7 | +0.1 mph | 1.5 mph | 86% |
| east_mat | 7 | +4.1 mph | 4.1 mph | 57% |
| mat_east | 7 | +5.2 mph | 5.2 mph | 43% |
| mat_west | 7 | +1.4 mph | 1.7 mph | 86% |
| tres_palacios | 7 | +1.9 mph | 2.3 mph | 71% |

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
- 2026-12-10 lower_gb: forecast 18 mph (caution), measured 8.3 mph (go)
- 2026-12-10 mat_east: forecast 15.7 mph (caution), measured 11.8 mph (go)
- 2026-12-10 san_luis: forecast 16.1 mph (caution), measured 12.7 mph (go)
- 2026-12-10 trinity: forecast 18.9 mph (caution), measured 13 mph (go)
- 2026-12-10 upper_gb: forecast 17.8 mph (caution), measured 13 mph (go)
- 2026-12-10 west_bay: forecast 15.8 mph (caution), measured 12.9 mph (go)
