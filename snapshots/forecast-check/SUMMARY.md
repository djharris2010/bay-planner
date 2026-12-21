# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 16 days (2026-12-05 to 2026-12-20), 1045 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 154 | +2.2 mph | 2.8 mph | 85% | 19 | 3 | 2.2 F | +0.9 hPa | -0.6 F | 62 min | 0.42 ft | 0.48 ft | 0.20 ft | - |
| 1 | 176 | +2.4 mph | 2.9 mph | 83% | 27 | 3 | 2.2 F | +1.3 hPa | -0.2 F | 62 min | 0.46 ft | 0.52 ft | 0.32 ft | 0.9 |
| 2 | 165 | +2.6 mph | 3.2 mph | 81% | 26 | 5 | 2.3 F | +1.7 hPa | +0.3 F | 62 min | 0.44 ft | 0.51 ft | 0.47 ft | 1.3 |
| 3 | 154 | +2.7 mph | 3.3 mph | 84% | 19 | 5 | 2.4 F | -0.1 hPa | +0.8 F | 64 min | 0.43 ft | 0.50 ft | 0.50 ft | 1.4 |
| 4 | 143 | +2.1 mph | 3.3 mph | 94% | 8 | 1 | 2.7 F | +0.5 hPa | +1.2 F | 63 min | 0.46 ft | 0.51 ft | 0.51 ft | 1.8 |
| 5 | 132 | +1.2 mph | 4.3 mph | 78% | 15 | 13 | 3.1 F | +0.2 hPa | +1.7 F | 64 min | 0.47 ft | 0.53 ft | 0.53 ft | 2.0 |
| 6 | 121 | +1.6 mph | 4.6 mph | 74% | 19 | 12 | 3.7 F | -0.0 hPa | +2.4 F | 67 min | 0.46 ft | 0.53 ft | 0.53 ft | 2.2 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 15 | +0.4 mph | 1.9 mph | 93% |
| lower_gb | 16 | +4.3 mph | 4.6 mph | 69% |
| upper_gb | 15 | +3.1 mph | 3.3 mph | 73% |
| trinity | 15 | +2.8 mph | 3.1 mph | 80% |
| west_bay | 16 | +2.3 mph | 2.4 mph | 88% |
| san_luis | 16 | +2.4 mph | 2.7 mph | 81% |
| christmas | 16 | -0.3 mph | 1.9 mph | 94% |
| east_mat | 16 | +3.8 mph | 3.8 mph | 81% |
| mat_east | 16 | +4.6 mph | 4.6 mph | 75% |
| mat_west | 16 | +1.4 mph | 1.8 mph | 88% |
| tres_palacios | 16 | +2.0 mph | 2.3 mph | 88% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
