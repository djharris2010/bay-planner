# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 14 days (2026-12-05 to 2026-12-18), 891 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 132 | +2.2 mph | 2.8 mph | 84% | 18 | 3 | 2.2 F | +0.9 hPa | -0.6 F | 62 min | 0.39 ft | 0.46 ft | 0.21 ft | - |
| 1 | 154 | +2.5 mph | 3.1 mph | 80% | 27 | 3 | 2.2 F | +1.3 hPa | -0.3 F | 62 min | 0.44 ft | 0.50 ft | 0.32 ft | 0.8 |
| 2 | 143 | +2.6 mph | 3.2 mph | 81% | 21 | 5 | 2.3 F | +1.5 hPa | +0.3 F | 62 min | 0.42 ft | 0.49 ft | 0.45 ft | 1.3 |
| 3 | 132 | +2.9 mph | 3.5 mph | 81% | 19 | 5 | 2.5 F | -0.2 hPa | +0.9 F | 64 min | 0.40 ft | 0.47 ft | 0.47 ft | 1.4 |
| 4 | 121 | +2.4 mph | 3.5 mph | 92% | 8 | 1 | 2.8 F | +0.4 hPa | +1.5 F | 64 min | 0.43 ft | 0.49 ft | 0.49 ft | 1.7 |
| 5 | 110 | +1.5 mph | 4.5 mph | 74% | 15 | 13 | 3.1 F | +0.0 hPa | +2.0 F | 64 min | 0.44 ft | 0.51 ft | 0.51 ft | 1.8 |
| 6 | 99 | +1.4 mph | 4.5 mph | 76% | 11 | 12 | 3.9 F | -0.2 hPa | +2.6 F | 68 min | 0.43 ft | 0.50 ft | 0.50 ft | 2.0 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 13 | +0.5 mph | 2.0 mph | 92% |
| lower_gb | 14 | +4.6 mph | 5.0 mph | 64% |
| upper_gb | 13 | +3.2 mph | 3.4 mph | 69% |
| trinity | 13 | +2.9 mph | 3.2 mph | 77% |
| west_bay | 14 | +2.3 mph | 2.5 mph | 86% |
| san_luis | 14 | +2.5 mph | 2.8 mph | 79% |
| christmas | 14 | -0.3 mph | 2.0 mph | 93% |
| east_mat | 14 | +3.8 mph | 3.8 mph | 79% |
| mat_east | 14 | +4.7 mph | 4.7 mph | 71% |
| mat_west | 14 | +1.5 mph | 2.0 mph | 86% |
| tres_palacios | 14 | +2.1 mph | 2.5 mph | 86% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
- 2026-12-17 mat_west: forecast 14.9 mph (go), measured 16.1 mph (caution)
