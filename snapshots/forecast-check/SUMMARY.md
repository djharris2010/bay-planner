# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 18 days (2026-12-05 to 2026-12-22), 1199 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 176 | +2.2 mph | 2.8 mph | 87% | 19 | 3 | 2.2 F | +1.0 hPa | -0.6 F | 61 min | 0.48 ft | 0.54 ft | 0.20 ft | - |
| 1 | 198 | +2.5 mph | 3.0 mph | 85% | 27 | 3 | 2.2 F | +1.3 hPa | -0.2 F | 61 min | 0.51 ft | 0.56 ft | 0.33 ft | 1.0 |
| 2 | 187 | +2.6 mph | 3.2 mph | 83% | 26 | 5 | 2.2 F | +1.6 hPa | +0.2 F | 62 min | 0.50 ft | 0.55 ft | 0.51 ft | 1.4 |
| 3 | 176 | +2.8 mph | 3.5 mph | 82% | 26 | 5 | 2.3 F | -0.1 hPa | +0.6 F | 63 min | 0.49 ft | 0.55 ft | 0.55 ft | 1.4 |
| 4 | 165 | +2.6 mph | 3.6 mph | 90% | 16 | 1 | 2.6 F | +0.3 hPa | +1.0 F | 63 min | 0.52 ft | 0.57 ft | 0.57 ft | 1.8 |
| 5 | 154 | +1.4 mph | 4.1 mph | 81% | 15 | 13 | 3.0 F | -0.1 hPa | +1.5 F | 63 min | 0.53 ft | 0.58 ft | 0.58 ft | 2.0 |
| 6 | 143 | +1.8 mph | 4.6 mph | 76% | 21 | 12 | 3.5 F | +0.4 hPa | +1.9 F | 65 min | 0.53 ft | 0.58 ft | 0.58 ft | 2.3 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 17 | +0.6 mph | 1.8 mph | 94% |
| lower_gb | 18 | +4.4 mph | 4.6 mph | 72% |
| upper_gb | 17 | +3.4 mph | 3.6 mph | 76% |
| trinity | 17 | +3.1 mph | 3.3 mph | 82% |
| west_bay | 18 | +2.4 mph | 2.5 mph | 89% |
| san_luis | 18 | +2.4 mph | 2.6 mph | 83% |
| christmas | 18 | -0.2 mph | 1.9 mph | 94% |
| east_mat | 18 | +3.6 mph | 3.7 mph | 83% |
| mat_east | 18 | +4.2 mph | 4.4 mph | 78% |
| mat_west | 18 | +1.5 mph | 1.8 mph | 89% |
| tres_palacios | 18 | +2.1 mph | 2.3 mph | 89% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
