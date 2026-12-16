# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 11 days (2026-12-05 to 2026-12-15), 660 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 99 | +2.3 mph | 3.0 mph | 79% | 18 | 2 | 2.2 F | +1.0 hPa | -0.4 F | 60 min | 0.44 ft | 0.52 ft | 0.21 ft | - |
| 1 | 121 | +2.7 mph | 3.3 mph | 75% | 27 | 2 | 2.3 F | +1.3 hPa | -0.4 F | 60 min | 0.49 ft | 0.56 ft | 0.34 ft | 0.9 |
| 2 | 110 | +2.5 mph | 3.3 mph | 78% | 19 | 5 | 2.3 F | +1.3 hPa | +0.2 F | 61 min | 0.47 ft | 0.55 ft | 0.51 ft | 1.6 |
| 3 | 99 | +2.4 mph | 3.2 mph | 79% | 15 | 5 | 2.5 F | -0.2 hPa | +0.7 F | 63 min | 0.45 ft | 0.54 ft | 0.54 ft | 1.4 |
| 4 | 88 | +2.1 mph | 3.6 mph | 91% | 7 | 1 | 2.9 F | +0.8 hPa | +1.2 F | 62 min | 0.50 ft | 0.57 ft | 0.57 ft | 1.6 |
| 5 | 77 | +0.7 mph | 4.7 mph | 68% | 13 | 11 | 3.0 F | +0.6 hPa | +1.8 F | 63 min | 0.52 ft | 0.60 ft | 0.60 ft | 1.8 |
| 6 | 66 | +0.2 mph | 4.5 mph | 78% | 4 | 10 | 3.7 F | +0.9 hPa | +2.7 F | 68 min | 0.52 ft | 0.61 ft | 0.61 ft | 2.3 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 10 | +0.3 mph | 2.1 mph | 90% |
| lower_gb | 11 | +5.2 mph | 5.6 mph | 55% |
| upper_gb | 10 | +3.4 mph | 3.6 mph | 60% |
| trinity | 10 | +3.2 mph | 3.6 mph | 70% |
| west_bay | 11 | +2.5 mph | 2.7 mph | 82% |
| san_luis | 11 | +2.6 mph | 2.8 mph | 73% |
| christmas | 11 | -0.3 mph | 2.1 mph | 91% |
| east_mat | 11 | +4.0 mph | 4.0 mph | 73% |
| mat_east | 11 | +4.8 mph | 4.8 mph | 64% |
| mat_west | 11 | +1.6 mph | 2.0 mph | 91% |
| tres_palacios | 11 | +2.3 mph | 2.5 mph | 82% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-10 lower_gb: forecast 18 mph (caution), measured 8.3 mph (go)
- 2026-12-10 mat_east: forecast 15.7 mph (caution), measured 11.8 mph (go)
- 2026-12-10 san_luis: forecast 16.1 mph (caution), measured 12.7 mph (go)
- 2026-12-10 trinity: forecast 18.9 mph (caution), measured 13 mph (go)
- 2026-12-10 upper_gb: forecast 17.8 mph (caution), measured 13 mph (go)
- 2026-12-10 west_bay: forecast 15.8 mph (caution), measured 12.9 mph (go)
- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
