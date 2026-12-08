# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 3 days (2026-12-05 to 2026-12-07), 88 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 22 | +3.1 mph | 3.7 mph | 36% | 12 | 2 | 1.9 F | +0.9 hPa | -0.1 F | 62 min | 0.38 ft | 0.48 ft | 0.20 ft | - |
| 1 | 33 | +3.3 mph | 3.7 mph | 36% | 19 | 2 | 2.1 F | +1.0 hPa | -0.9 F | 54 min | 0.47 ft | 0.54 ft | 0.36 ft | - |
| 2 | 22 | +2.8 mph | 3.2 mph | 32% | 12 | 3 | 2.1 F | -1.4 hPa | -0.9 F | 54 min | 0.33 ft | 0.44 ft | 0.40 ft | - |
| 3 | 11 | +1.9 mph | 2.7 mph | 27% | 5 | 3 | 1.7 F | -3.3 hPa | -0.6 F | 67 min | 0.05 ft | 0.26 ft | 0.26 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 3 | +1.3 mph | 2.1 mph | 67% |
| lower_gb | 3 | +5.7 mph | 5.7 mph | 0% |
| upper_gb | 3 | +3.5 mph | 3.5 mph | 0% |
| trinity | 3 | +3.2 mph | 3.2 mph | 33% |
| west_bay | 3 | +2.6 mph | 2.6 mph | 100% |
| san_luis | 3 | +3.9 mph | 3.9 mph | 33% |
| christmas | 3 | +0.9 mph | 2.7 mph | 67% |
| east_mat | 3 | +5.2 mph | 5.2 mph | 0% |
| mat_east | 3 | +6.1 mph | 6.1 mph | 0% |
| mat_west | 3 | +1.3 mph | 2.2 mph | 67% |
| tres_palacios | 3 | +2.8 mph | 3.4 mph | 33% |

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
