# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 13 days (2026-12-05 to 2026-12-17), 814 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 121 | +2.4 mph | 3.0 mph | 82% | 18 | 3 | 2.2 F | +0.9 hPa | -0.5 F | 63 min | 0.41 ft | 0.48 ft | 0.21 ft | - |
| 1 | 143 | +2.7 mph | 3.2 mph | 79% | 27 | 3 | 2.3 F | +1.2 hPa | -0.3 F | 62 min | 0.46 ft | 0.52 ft | 0.33 ft | 0.8 |
| 2 | 132 | +2.7 mph | 3.4 mph | 80% | 21 | 5 | 2.3 F | +1.5 hPa | +0.4 F | 63 min | 0.43 ft | 0.51 ft | 0.47 ft | 1.4 |
| 3 | 121 | +2.7 mph | 3.4 mph | 80% | 19 | 5 | 2.5 F | -0.2 hPa | +1.0 F | 65 min | 0.42 ft | 0.50 ft | 0.50 ft | 1.5 |
| 4 | 110 | +2.0 mph | 3.3 mph | 92% | 8 | 1 | 2.8 F | +0.7 hPa | +1.5 F | 65 min | 0.45 ft | 0.52 ft | 0.52 ft | 1.9 |
| 5 | 99 | +0.8 mph | 4.2 mph | 73% | 13 | 13 | 3.1 F | +0.5 hPa | +1.9 F | 66 min | 0.46 ft | 0.54 ft | 0.54 ft | 1.9 |
| 6 | 88 | +0.4 mph | 3.9 mph | 81% | 4 | 12 | 3.7 F | +0.3 hPa | +2.5 F | 70 min | 0.45 ft | 0.54 ft | 0.54 ft | 2.1 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 12 | +0.7 mph | 2.1 mph | 92% |
| lower_gb | 13 | +5.0 mph | 5.3 mph | 62% |
| upper_gb | 12 | +3.4 mph | 3.6 mph | 67% |
| trinity | 12 | +3.2 mph | 3.5 mph | 75% |
| west_bay | 13 | +2.4 mph | 2.6 mph | 85% |
| san_luis | 13 | +2.7 mph | 2.9 mph | 77% |
| christmas | 13 | -0.2 mph | 2.0 mph | 92% |
| east_mat | 13 | +4.0 mph | 4.0 mph | 77% |
| mat_east | 13 | +4.9 mph | 4.9 mph | 69% |
| mat_west | 13 | +1.6 mph | 2.1 mph | 85% |
| tres_palacios | 13 | +2.3 mph | 2.6 mph | 85% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
