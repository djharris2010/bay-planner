# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 15 days (2026-12-05 to 2026-12-19), 968 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 143 | +2.1 mph | 2.7 mph | 85% | 18 | 3 | 2.2 F | +0.9 hPa | -0.6 F | 62 min | 0.39 ft | 0.45 ft | 0.20 ft | - |
| 1 | 165 | +2.4 mph | 3.0 mph | 81% | 27 | 3 | 2.2 F | +1.3 hPa | -0.2 F | 62 min | 0.43 ft | 0.49 ft | 0.31 ft | 0.8 |
| 2 | 154 | +2.5 mph | 3.1 mph | 83% | 21 | 5 | 2.3 F | +1.6 hPa | +0.3 F | 63 min | 0.41 ft | 0.48 ft | 0.45 ft | 1.2 |
| 3 | 143 | +2.7 mph | 3.4 mph | 83% | 19 | 5 | 2.4 F | -0.1 hPa | +0.8 F | 64 min | 0.40 ft | 0.46 ft | 0.46 ft | 1.3 |
| 4 | 132 | +2.4 mph | 3.5 mph | 93% | 8 | 1 | 2.8 F | +0.4 hPa | +1.3 F | 64 min | 0.42 ft | 0.48 ft | 0.48 ft | 1.6 |
| 5 | 121 | +1.6 mph | 4.4 mph | 76% | 15 | 13 | 3.0 F | -0.2 hPa | +2.0 F | 65 min | 0.43 ft | 0.49 ft | 0.49 ft | 1.8 |
| 6 | 110 | +2.1 mph | 4.8 mph | 71% | 19 | 12 | 3.7 F | -0.6 hPa | +2.6 F | 68 min | 0.42 ft | 0.49 ft | 0.49 ft | 2.0 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 14 | +0.4 mph | 2.0 mph | 93% |
| lower_gb | 15 | +4.3 mph | 4.6 mph | 67% |
| upper_gb | 14 | +3.1 mph | 3.2 mph | 71% |
| trinity | 14 | +2.7 mph | 3.0 mph | 79% |
| west_bay | 15 | +2.2 mph | 2.4 mph | 87% |
| san_luis | 15 | +2.4 mph | 2.7 mph | 80% |
| christmas | 15 | -0.4 mph | 1.9 mph | 93% |
| east_mat | 15 | +3.8 mph | 3.8 mph | 80% |
| mat_east | 15 | +4.6 mph | 4.6 mph | 73% |
| mat_west | 15 | +1.5 mph | 1.9 mph | 87% |
| tres_palacios | 15 | +2.1 mph | 2.4 mph | 87% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
