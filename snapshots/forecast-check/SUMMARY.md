# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 20 days (2026-12-05 to 2026-12-24), 1353 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 198 | +2.0 mph | 2.8 mph | 85% | 25 | 4 | 2.2 F | +1.0 hPa | -0.5 F | 60 min | 0.45 ft | 0.54 ft | 0.21 ft | - |
| 1 | 220 | +2.4 mph | 3.0 mph | 83% | 33 | 3 | 2.2 F | +1.4 hPa | -0.2 F | 60 min | 0.48 ft | 0.56 ft | 0.33 ft | 1.0 |
| 2 | 209 | +2.6 mph | 3.2 mph | 82% | 32 | 5 | 2.3 F | +1.7 hPa | +0.1 F | 60 min | 0.47 ft | 0.55 ft | 0.52 ft | 1.4 |
| 3 | 198 | +2.7 mph | 3.4 mph | 81% | 31 | 6 | 2.3 F | -0.1 hPa | +0.4 F | 61 min | 0.46 ft | 0.55 ft | 0.55 ft | 1.5 |
| 4 | 187 | +2.2 mph | 3.5 mph | 88% | 19 | 3 | 2.6 F | +0.3 hPa | +0.7 F | 61 min | 0.48 ft | 0.57 ft | 0.57 ft | 1.8 |
| 5 | 176 | +1.7 mph | 4.1 mph | 74% | 31 | 14 | 3.0 F | -0.3 hPa | +1.1 F | 61 min | 0.49 ft | 0.58 ft | 0.58 ft | 2.0 |
| 6 | 165 | +2.0 mph | 4.5 mph | 70% | 36 | 13 | 3.4 F | -0.2 hPa | +1.5 F | 63 min | 0.49 ft | 0.58 ft | 0.58 ft | 2.1 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 19 | +0.4 mph | 1.8 mph | 95% |
| lower_gb | 20 | +4.8 mph | 5.0 mph | 70% |
| upper_gb | 19 | +3.3 mph | 3.4 mph | 74% |
| trinity | 19 | +3.0 mph | 3.2 mph | 79% |
| west_bay | 20 | +2.5 mph | 2.6 mph | 85% |
| san_luis | 20 | +2.2 mph | 2.5 mph | 85% |
| christmas | 20 | -0.4 mph | 1.9 mph | 95% |
| east_mat | 20 | +3.5 mph | 3.6 mph | 80% |
| mat_east | 20 | +4.1 mph | 4.3 mph | 75% |
| mat_west | 20 | +1.2 mph | 1.8 mph | 90% |
| tres_palacios | 20 | +1.9 mph | 2.3 mph | 90% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-23 east_mat: forecast 22.7 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 lower_gb: forecast 23.6 mph (stay), measured 11.8 mph (go)
- 2026-12-23 mat_east: forecast 23.5 mph (stay), measured 18.4 mph (caution)
- 2026-12-23 trinity: forecast 23.6 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 upper_gb: forecast 23.3 mph (stay), measured 19.9 mph (caution)
- 2026-12-23 west_bay: forecast 21.2 mph (stay), measured 15.8 mph (caution)
