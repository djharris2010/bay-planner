# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 6 days (2026-12-05 to 2026-12-10), 286 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 55 | +2.5 mph | 2.8 mph | 64% | 18 | 2 | 2.0 F | +1.0 hPa | -0.2 F | 57 min | 0.37 ft | 0.43 ft | 0.18 ft | - |
| 1 | 66 | +2.8 mph | 3.1 mph | 59% | 25 | 2 | 2.0 F | +1.2 hPa | -0.2 F | 53 min | 0.41 ft | 0.47 ft | 0.31 ft | 1.3 |
| 2 | 55 | +2.6 mph | 2.9 mph | 62% | 17 | 4 | 2.1 F | +0.8 hPa | +0.7 F | 53 min | 0.35 ft | 0.41 ft | 0.37 ft | 2.2 |
| 3 | 44 | +2.0 mph | 2.5 mph | 70% | 9 | 4 | 2.4 F | -1.1 hPa | +1.7 F | 56 min | 0.28 ft | 0.36 ft | 0.36 ft | 2.4 |
| 4 | 33 | +2.0 mph | 2.4 mph | 85% | 4 | 1 | 2.8 F | -0.3 hPa | +2.5 F | 53 min | 0.36 ft | 0.40 ft | 0.40 ft | - |
| 5 | 22 | +0.8 mph | 2.5 mph | 77% | 4 | 1 | 3.7 F | +0.3 hPa | +2.3 F | 51 min | 0.36 ft | 0.41 ft | 0.41 ft | - |
| 6 | 11 | -2.3 mph | 2.5 mph | 91% | 0 | 1 | 4.9 F | +0.3 hPa | +2.1 F | 69 min | 0.18 ft | 0.29 ft | 0.29 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 6 | +1.0 mph | 1.4 mph | 83% |
| lower_gb | 6 | +5.6 mph | 5.6 mph | 33% |
| upper_gb | 6 | +3.4 mph | 3.4 mph | 33% |
| trinity | 6 | +3.3 mph | 3.3 mph | 50% |
| west_bay | 6 | +2.1 mph | 2.1 mph | 83% |
| san_luis | 6 | +2.8 mph | 3.0 mph | 50% |
| christmas | 6 | +0.2 mph | 1.7 mph | 83% |
| east_mat | 6 | +4.0 mph | 4.0 mph | 50% |
| mat_east | 6 | +5.2 mph | 5.2 mph | 33% |
| mat_west | 6 | +1.3 mph | 1.7 mph | 83% |
| tres_palacios | 6 | +1.9 mph | 2.4 mph | 67% |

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
