# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 23 days (2026-12-05 to 2026-12-27), 1584 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 231 | +2.1 mph | 2.7 mph | 86% | 29 | 4 | 2.2 F | +0.9 hPa | -0.6 F | 58 min | 0.40 ft | 0.51 ft | 0.21 ft | - |
| 1 | 253 | +2.4 mph | 2.9 mph | 84% | 37 | 3 | 2.2 F | +1.4 hPa | -0.1 F | 58 min | 0.42 ft | 0.53 ft | 0.33 ft | 1.0 |
| 2 | 242 | +2.4 mph | 3.1 mph | 83% | 33 | 8 | 2.3 F | +1.7 hPa | +0.2 F | 58 min | 0.41 ft | 0.52 ft | 0.49 ft | 1.4 |
| 3 | 231 | +2.7 mph | 3.5 mph | 81% | 32 | 11 | 2.4 F | -0.1 hPa | +0.7 F | 59 min | 0.40 ft | 0.52 ft | 0.52 ft | 1.5 |
| 4 | 220 | +2.2 mph | 3.3 mph | 88% | 22 | 4 | 2.6 F | +0.1 hPa | +0.9 F | 59 min | 0.42 ft | 0.53 ft | 0.53 ft | 1.6 |
| 5 | 209 | +1.6 mph | 3.7 mph | 76% | 33 | 16 | 2.9 F | -0.4 hPa | +1.2 F | 59 min | 0.42 ft | 0.54 ft | 0.54 ft | 1.9 |
| 6 | 198 | +1.6 mph | 4.1 mph | 72% | 36 | 19 | 3.3 F | -0.5 hPa | +1.4 F | 60 min | 0.41 ft | 0.54 ft | 0.54 ft | 2.0 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 22 | +0.5 mph | 1.8 mph | 95% |
| lower_gb | 23 | +4.7 mph | 4.8 mph | 70% |
| upper_gb | 22 | +3.2 mph | 3.3 mph | 77% |
| trinity | 22 | +2.9 mph | 3.1 mph | 82% |
| west_bay | 23 | +2.4 mph | 2.5 mph | 87% |
| san_luis | 23 | +2.4 mph | 2.6 mph | 83% |
| christmas | 23 | -0.3 mph | 1.9 mph | 96% |
| east_mat | 23 | +3.6 mph | 3.6 mph | 78% |
| mat_east | 23 | +4.2 mph | 4.4 mph | 74% |
| mat_west | 23 | +1.1 mph | 1.7 mph | 91% |
| tres_palacios | 23 | +1.7 mph | 2.2 mph | 91% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-23 east_mat: forecast 22.7 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 lower_gb: forecast 23.6 mph (stay), measured 11.8 mph (go)
- 2026-12-23 mat_east: forecast 23.5 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 trinity: forecast 23.6 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 upper_gb: forecast 23.3 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 west_bay: forecast 21.2 mph (stay), measured 15.8 mph (caution)
- 2026-12-27 east_mat: forecast 16.6 mph (caution), measured 13 mph (go)
- 2026-12-27 lower_gb: forecast 18.3 mph (caution), measured 10.3 mph (go)
- 2026-12-27 mat_east: forecast 18 mph (caution), measured 13 mph (go)
- 2026-12-27 san_luis: forecast 17 mph (caution), measured 14.5 mph (go)
