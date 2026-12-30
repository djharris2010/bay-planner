# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 25 days (2026-12-05 to 2026-12-29), 1738 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 253 | +1.9 mph | 2.6 mph | 87% | 29 | 4 | 2.2 F | +0.9 hPa | -0.6 F | 58 min | 0.37 ft | 0.48 ft | 0.20 ft | - |
| 1 | 275 | +2.1 mph | 2.8 mph | 85% | 37 | 3 | 2.2 F | +1.3 hPa | -0.2 F | 58 min | 0.39 ft | 0.51 ft | 0.31 ft | 1.0 |
| 2 | 264 | +2.1 mph | 3.0 mph | 84% | 33 | 8 | 2.3 F | +1.8 hPa | +0.1 F | 58 min | 0.38 ft | 0.50 ft | 0.48 ft | 1.3 |
| 3 | 253 | +2.3 mph | 3.3 mph | 83% | 32 | 11 | 2.4 F | -0.1 hPa | +0.5 F | 59 min | 0.37 ft | 0.49 ft | 0.49 ft | 1.4 |
| 4 | 242 | +2.0 mph | 3.2 mph | 89% | 22 | 4 | 2.7 F | +0.1 hPa | +0.9 F | 59 min | 0.39 ft | 0.50 ft | 0.50 ft | 1.5 |
| 5 | 231 | +1.5 mph | 3.5 mph | 79% | 33 | 16 | 2.9 F | -0.4 hPa | +1.2 F | 59 min | 0.39 ft | 0.51 ft | 0.51 ft | 1.8 |
| 6 | 220 | +1.6 mph | 3.9 mph | 75% | 36 | 19 | 3.3 F | -0.4 hPa | +1.4 F | 60 min | 0.38 ft | 0.51 ft | 0.51 ft | 1.9 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 24 | +0.3 mph | 1.8 mph | 96% |
| lower_gb | 25 | +4.3 mph | 4.6 mph | 72% |
| upper_gb | 24 | +3.0 mph | 3.1 mph | 79% |
| trinity | 24 | +2.7 mph | 3.0 mph | 83% |
| west_bay | 25 | +2.1 mph | 2.4 mph | 88% |
| san_luis | 25 | +2.1 mph | 2.5 mph | 84% |
| christmas | 25 | -0.6 mph | 2.0 mph | 96% |
| east_mat | 25 | +3.3 mph | 3.4 mph | 80% |
| mat_east | 25 | +3.9 mph | 4.1 mph | 76% |
| mat_west | 25 | +0.9 mph | 1.7 mph | 92% |
| tres_palacios | 25 | +1.5 mph | 2.2 mph | 92% |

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
