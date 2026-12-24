# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 19 days (2026-12-05 to 2026-12-23), 1276 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 187 | +2.2 mph | 2.8 mph | 84% | 25 | 4 | 2.2 F | +1.0 hPa | -0.5 F | 62 min | 0.49 ft | 0.55 ft | 0.21 ft | - |
| 1 | 209 | +2.5 mph | 3.0 mph | 83% | 33 | 3 | 2.2 F | +1.4 hPa | -0.3 F | 62 min | 0.52 ft | 0.57 ft | 0.33 ft | 1.1 |
| 2 | 198 | +2.7 mph | 3.3 mph | 81% | 32 | 5 | 2.3 F | +1.7 hPa | +0.0 F | 62 min | 0.51 ft | 0.57 ft | 0.52 ft | 1.5 |
| 3 | 187 | +2.8 mph | 3.5 mph | 80% | 31 | 6 | 2.3 F | -0.1 hPa | +0.4 F | 63 min | 0.50 ft | 0.56 ft | 0.56 ft | 1.6 |
| 4 | 176 | +2.4 mph | 3.6 mph | 87% | 19 | 3 | 2.7 F | +0.3 hPa | +0.8 F | 63 min | 0.53 ft | 0.58 ft | 0.58 ft | 1.9 |
| 5 | 165 | +1.5 mph | 4.1 mph | 78% | 21 | 14 | 3.0 F | -0.2 hPa | +1.1 F | 63 min | 0.54 ft | 0.60 ft | 0.60 ft | 2.1 |
| 6 | 154 | +1.9 mph | 4.5 mph | 74% | 27 | 13 | 3.5 F | +0.2 hPa | +1.6 F | 66 min | 0.54 ft | 0.60 ft | 0.60 ft | 2.2 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 18 | +0.6 mph | 1.8 mph | 94% |
| lower_gb | 19 | +4.8 mph | 5.0 mph | 68% |
| upper_gb | 18 | +3.4 mph | 3.6 mph | 72% |
| trinity | 18 | +3.1 mph | 3.4 mph | 78% |
| west_bay | 19 | +2.6 mph | 2.7 mph | 84% |
| san_luis | 19 | +2.4 mph | 2.6 mph | 84% |
| christmas | 19 | -0.3 mph | 1.8 mph | 95% |
| east_mat | 19 | +3.6 mph | 3.7 mph | 79% |
| mat_east | 19 | +4.3 mph | 4.5 mph | 74% |
| mat_west | 19 | +1.4 mph | 1.8 mph | 89% |
| tres_palacios | 19 | +2.0 mph | 2.3 mph | 89% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
- 2026-12-23 east_mat: forecast 22.7 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 lower_gb: forecast 23.6 mph (stay), measured 11.8 mph (go)
- 2026-12-23 mat_east: forecast 23.5 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 trinity: forecast 23.6 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 upper_gb: forecast 23.3 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 west_bay: forecast 21.2 mph (stay), measured 15.8 mph (caution)
