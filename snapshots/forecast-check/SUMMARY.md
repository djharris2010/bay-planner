# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 9 days (2026-12-05 to 2026-12-13), 517 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 88 | +2.4 mph | 3.2 mph | 77% | 18 | 2 | 2.2 F | +1.0 hPa | -0.4 F | 59 min | 0.49 ft | 0.54 ft | 0.20 ft | - |
| 1 | 99 | +2.8 mph | 3.3 mph | 73% | 25 | 2 | 2.2 F | +1.3 hPa | -0.4 F | 57 min | 0.51 ft | 0.55 ft | 0.34 ft | 1.0 |
| 2 | 88 | +2.7 mph | 3.3 mph | 76% | 17 | 4 | 2.3 F | +1.2 hPa | +0.3 F | 57 min | 0.48 ft | 0.53 ft | 0.49 ft | 1.5 |
| 3 | 77 | +2.6 mph | 3.2 mph | 78% | 13 | 4 | 2.5 F | -0.2 hPa | +1.2 F | 60 min | 0.46 ft | 0.52 ft | 0.52 ft | 1.7 |
| 4 | 66 | +2.6 mph | 3.7 mph | 91% | 5 | 1 | 2.9 F | +0.4 hPa | +2.1 F | 58 min | 0.52 ft | 0.56 ft | 0.56 ft | 2.0 |
| 5 | 55 | +2.5 mph | 4.5 mph | 76% | 12 | 1 | 3.4 F | +0.1 hPa | +2.7 F | 59 min | 0.55 ft | 0.60 ft | 0.60 ft | 2.5 |
| 6 | 44 | +1.6 mph | 4.8 mph | 91% | 3 | 1 | 4.3 F | +0.6 hPa | +3.1 F | 65 min | 0.56 ft | 0.62 ft | 0.62 ft | 3.5 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 9 | +0.6 mph | 2.1 mph | 89% |
| lower_gb | 9 | +4.4 mph | 4.8 mph | 56% |
| upper_gb | 9 | +3.3 mph | 3.5 mph | 56% |
| trinity | 9 | +3.0 mph | 3.4 mph | 67% |
| west_bay | 9 | +2.0 mph | 2.3 mph | 89% |
| san_luis | 9 | +2.8 mph | 3.1 mph | 67% |
| christmas | 9 | +0.3 mph | 1.9 mph | 89% |
| east_mat | 9 | +4.4 mph | 4.4 mph | 67% |
| mat_east | 9 | +5.1 mph | 5.1 mph | 56% |
| mat_west | 9 | +2.0 mph | 2.3 mph | 89% |
| tres_palacios | 9 | +2.6 mph | 2.9 mph | 78% |

## Boat-call misses, last 7 days (lead 1)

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
