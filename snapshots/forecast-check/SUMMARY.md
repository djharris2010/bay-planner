# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 17 days (2026-12-05 to 2026-12-21), 1122 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 165 | +2.1 mph | 2.8 mph | 86% | 19 | 3 | 2.2 F | +0.9 hPa | -0.6 F | 62 min | 0.45 ft | 0.51 ft | 0.20 ft | - |
| 1 | 187 | +2.5 mph | 3.0 mph | 84% | 27 | 3 | 2.2 F | +1.3 hPa | -0.2 F | 62 min | 0.48 ft | 0.54 ft | 0.32 ft | 1.0 |
| 2 | 176 | +2.6 mph | 3.2 mph | 82% | 26 | 5 | 2.3 F | +1.6 hPa | +0.3 F | 62 min | 0.47 ft | 0.52 ft | 0.49 ft | 1.4 |
| 3 | 165 | +2.6 mph | 3.4 mph | 83% | 23 | 5 | 2.4 F | -0.2 hPa | +0.7 F | 63 min | 0.46 ft | 0.52 ft | 0.52 ft | 1.4 |
| 4 | 154 | +2.2 mph | 3.3 mph | 93% | 9 | 1 | 2.6 F | +0.3 hPa | +1.2 F | 63 min | 0.49 ft | 0.54 ft | 0.54 ft | 1.8 |
| 5 | 143 | +1.2 mph | 4.1 mph | 80% | 15 | 13 | 3.0 F | -0.1 hPa | +1.6 F | 64 min | 0.50 ft | 0.55 ft | 0.55 ft | 2.1 |
| 6 | 132 | +1.4 mph | 4.4 mph | 76% | 19 | 12 | 3.6 F | +0.3 hPa | +2.2 F | 66 min | 0.49 ft | 0.55 ft | 0.55 ft | 2.4 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 16 | +0.6 mph | 1.9 mph | 94% |
| lower_gb | 17 | +4.5 mph | 4.8 mph | 71% |
| upper_gb | 16 | +3.4 mph | 3.5 mph | 75% |
| trinity | 16 | +3.0 mph | 3.3 mph | 81% |
| west_bay | 17 | +2.4 mph | 2.5 mph | 88% |
| san_luis | 17 | +2.3 mph | 2.6 mph | 82% |
| christmas | 17 | -0.4 mph | 1.9 mph | 94% |
| east_mat | 17 | +3.5 mph | 3.6 mph | 82% |
| mat_east | 17 | +4.2 mph | 4.4 mph | 76% |
| mat_west | 17 | +1.4 mph | 1.8 mph | 88% |
| tres_palacios | 17 | +2.0 mph | 2.3 mph | 88% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
