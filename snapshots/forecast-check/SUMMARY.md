# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 21 days (2026-12-05 to 2026-12-25), 1430 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 209 | +2.0 mph | 2.7 mph | 86% | 25 | 4 | 2.2 F | +1.0 hPa | -0.5 F | 59 min | 0.42 ft | 0.52 ft | 0.21 ft | - |
| 1 | 231 | +2.3 mph | 2.9 mph | 84% | 33 | 3 | 2.2 F | +1.3 hPa | -0.1 F | 59 min | 0.45 ft | 0.55 ft | 0.32 ft | 1.0 |
| 2 | 220 | +2.5 mph | 3.1 mph | 83% | 32 | 5 | 2.3 F | +1.7 hPa | +0.2 F | 59 min | 0.44 ft | 0.54 ft | 0.50 ft | 1.4 |
| 3 | 209 | +2.7 mph | 3.4 mph | 82% | 31 | 6 | 2.4 F | -0.2 hPa | +0.5 F | 60 min | 0.43 ft | 0.53 ft | 0.53 ft | 1.5 |
| 4 | 198 | +2.2 mph | 3.3 mph | 89% | 19 | 3 | 2.7 F | +0.1 hPa | +0.8 F | 59 min | 0.45 ft | 0.55 ft | 0.55 ft | 1.7 |
| 5 | 187 | +1.6 mph | 3.9 mph | 76% | 31 | 14 | 3.0 F | -0.4 hPa | +1.1 F | 60 min | 0.45 ft | 0.56 ft | 0.56 ft | 1.9 |
| 6 | 176 | +1.8 mph | 4.3 mph | 72% | 36 | 13 | 3.4 F | -0.4 hPa | +1.5 F | 61 min | 0.45 ft | 0.56 ft | 0.56 ft | 2.0 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 20 | +0.4 mph | 1.7 mph | 95% |
| lower_gb | 21 | +4.6 mph | 4.8 mph | 71% |
| upper_gb | 20 | +3.2 mph | 3.3 mph | 75% |
| trinity | 20 | +2.9 mph | 3.1 mph | 80% |
| west_bay | 21 | +2.5 mph | 2.6 mph | 86% |
| san_luis | 21 | +2.2 mph | 2.5 mph | 86% |
| christmas | 21 | -0.4 mph | 1.9 mph | 95% |
| east_mat | 21 | +3.4 mph | 3.5 mph | 81% |
| mat_east | 21 | +4.0 mph | 4.2 mph | 76% |
| mat_west | 21 | +1.1 mph | 1.8 mph | 90% |
| tres_palacios | 21 | +1.7 mph | 2.2 mph | 90% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-23 east_mat: forecast 22.7 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 lower_gb: forecast 23.6 mph (stay), measured 11.8 mph (go)
- 2026-12-23 mat_east: forecast 23.5 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 trinity: forecast 23.6 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 upper_gb: forecast 23.3 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 west_bay: forecast 21.2 mph (stay), measured 15.8 mph (caution)
