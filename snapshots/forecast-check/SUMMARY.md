# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 22 days (2026-12-05 to 2026-12-26), 1507 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 220 | +2.1 mph | 2.8 mph | 87% | 25 | 4 | 2.2 F | +0.9 hPa | -0.6 F | 58 min | 0.42 ft | 0.52 ft | 0.21 ft | - |
| 1 | 242 | +2.4 mph | 3.0 mph | 85% | 33 | 3 | 2.2 F | +1.3 hPa | -0.1 F | 58 min | 0.45 ft | 0.54 ft | 0.32 ft | 1.0 |
| 2 | 231 | +2.6 mph | 3.1 mph | 84% | 32 | 5 | 2.3 F | +1.7 hPa | +0.3 F | 58 min | 0.44 ft | 0.53 ft | 0.50 ft | 1.4 |
| 3 | 220 | +2.9 mph | 3.5 mph | 83% | 31 | 6 | 2.4 F | -0.2 hPa | +0.7 F | 59 min | 0.43 ft | 0.53 ft | 0.53 ft | 1.4 |
| 4 | 209 | +2.3 mph | 3.4 mph | 89% | 19 | 3 | 2.6 F | +0.1 hPa | +0.9 F | 59 min | 0.45 ft | 0.54 ft | 0.54 ft | 1.7 |
| 5 | 198 | +1.7 mph | 3.8 mph | 77% | 31 | 14 | 3.0 F | -0.4 hPa | +1.2 F | 59 min | 0.45 ft | 0.55 ft | 0.55 ft | 1.9 |
| 6 | 187 | +1.9 mph | 4.2 mph | 73% | 36 | 13 | 3.4 F | -0.4 hPa | +1.5 F | 60 min | 0.44 ft | 0.55 ft | 0.55 ft | 2.0 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 21 | +0.6 mph | 1.8 mph | 95% |
| lower_gb | 22 | +4.5 mph | 4.7 mph | 73% |
| upper_gb | 21 | +3.3 mph | 3.4 mph | 76% |
| trinity | 21 | +3.0 mph | 3.2 mph | 81% |
| west_bay | 22 | +2.5 mph | 2.6 mph | 86% |
| san_luis | 22 | +2.4 mph | 2.6 mph | 86% |
| christmas | 22 | -0.3 mph | 1.9 mph | 95% |
| east_mat | 22 | +3.6 mph | 3.6 mph | 82% |
| mat_east | 22 | +4.1 mph | 4.3 mph | 77% |
| mat_west | 22 | +1.1 mph | 1.8 mph | 91% |
| tres_palacios | 22 | +1.8 mph | 2.3 mph | 91% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-23 east_mat: forecast 22.7 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 lower_gb: forecast 23.6 mph (stay), measured 11.8 mph (go)
- 2026-12-23 mat_east: forecast 23.5 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 trinity: forecast 23.6 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 upper_gb: forecast 23.3 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 west_bay: forecast 21.2 mph (stay), measured 15.8 mph (caution)
