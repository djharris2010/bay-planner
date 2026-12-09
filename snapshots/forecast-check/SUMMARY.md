# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 4 days (2026-12-05 to 2026-12-08), 143 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 33 | +2.4 mph | 3.0 mph | 58% | 12 | 2 | 2.0 F | +1.0 hPa | -0.4 F | 61 min | 0.38 ft | 0.45 ft | 0.19 ft | - |
| 1 | 44 | +3.0 mph | 3.3 mph | 52% | 19 | 2 | 2.1 F | +1.1 hPa | -0.4 F | 55 min | 0.44 ft | 0.49 ft | 0.35 ft | 1.8 |
| 2 | 33 | +2.5 mph | 2.8 mph | 55% | 12 | 3 | 2.0 F | -0.1 hPa | +0.3 F | 55 min | 0.34 ft | 0.42 ft | 0.36 ft | - |
| 3 | 22 | +2.0 mph | 2.5 mph | 64% | 5 | 3 | 1.9 F | -2.1 hPa | +1.0 F | 62 min | 0.21 ft | 0.31 ft | 0.31 ft | - |
| 4 | 11 | +2.2 mph | 2.2 mph | 100% | 0 | 0 | 2.1 F | -0.9 hPa | +1.7 F | 57 min | 0.37 ft | 0.37 ft | 0.37 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 4 | +1.3 mph | 1.9 mph | 75% |
| lower_gb | 4 | +4.9 mph | 4.9 mph | 25% |
| upper_gb | 4 | +3.5 mph | 3.5 mph | 25% |
| trinity | 4 | +3.0 mph | 3.0 mph | 50% |
| west_bay | 4 | +2.4 mph | 2.4 mph | 100% |
| san_luis | 4 | +3.5 mph | 3.5 mph | 50% |
| christmas | 4 | +0.5 mph | 2.1 mph | 75% |
| east_mat | 4 | +4.7 mph | 4.7 mph | 25% |
| mat_east | 4 | +5.8 mph | 5.8 mph | 25% |
| mat_west | 4 | +1.2 mph | 1.8 mph | 75% |
| tres_palacios | 4 | +2.1 mph | 2.6 mph | 50% |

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
