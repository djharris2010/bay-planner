# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 10 days (2026-12-05 to 2026-12-14), 583 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 88 | +2.4 mph | 3.2 mph | 77% | 18 | 2 | 2.2 F | +1.0 hPa | -0.4 F | 59 min | 0.49 ft | 0.54 ft | 0.20 ft | - |
| 1 | 110 | +2.8 mph | 3.3 mph | 74% | 27 | 2 | 2.2 F | +1.3 hPa | -0.5 F | 60 min | 0.54 ft | 0.59 ft | 0.35 ft | 1.0 |
| 2 | 99 | +2.6 mph | 3.4 mph | 76% | 19 | 5 | 2.3 F | +1.3 hPa | -0.0 F | 60 min | 0.52 ft | 0.57 ft | 0.51 ft | 1.5 |
| 3 | 88 | +2.6 mph | 3.4 mph | 77% | 15 | 5 | 2.4 F | -0.3 hPa | +0.7 F | 63 min | 0.50 ft | 0.56 ft | 0.56 ft | 1.7 |
| 4 | 77 | +2.5 mph | 3.7 mph | 90% | 7 | 1 | 2.8 F | +1.0 hPa | +1.2 F | 62 min | 0.56 ft | 0.61 ft | 0.61 ft | 2.0 |
| 5 | 66 | +1.0 mph | 5.0 mph | 64% | 13 | 11 | 3.1 F | +0.7 hPa | +2.0 F | 63 min | 0.60 ft | 0.65 ft | 0.65 ft | 2.5 |
| 6 | 55 | +0.4 mph | 5.0 mph | 75% | 4 | 10 | 3.7 F | +1.0 hPa | +2.6 F | 69 min | 0.61 ft | 0.67 ft | 0.67 ft | 3.5 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 10 | +0.3 mph | 2.1 mph | 90% |
| lower_gb | 10 | +5.3 mph | 5.8 mph | 50% |
| upper_gb | 10 | +3.4 mph | 3.6 mph | 60% |
| trinity | 10 | +3.2 mph | 3.6 mph | 70% |
| west_bay | 10 | +2.4 mph | 2.6 mph | 80% |
| san_luis | 10 | +2.6 mph | 2.9 mph | 70% |
| christmas | 10 | -0.2 mph | 2.2 mph | 90% |
| east_mat | 10 | +4.2 mph | 4.2 mph | 70% |
| mat_east | 10 | +5.0 mph | 5.0 mph | 60% |
| mat_west | 10 | +1.7 mph | 2.1 mph | 90% |
| tres_palacios | 10 | +2.4 mph | 2.7 mph | 80% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-10 lower_gb: forecast 18 mph (caution), measured 8.3 mph (go)
- 2026-12-10 mat_east: forecast 15.7 mph (caution), measured 11.8 mph (go)
- 2026-12-10 san_luis: forecast 16.1 mph (caution), measured 12.7 mph (go)
- 2026-12-10 trinity: forecast 18.9 mph (caution), measured 13 mph (go)
- 2026-12-10 upper_gb: forecast 17.8 mph (caution), measured 13 mph (go)
- 2026-12-10 west_bay: forecast 15.8 mph (caution), measured 12.9 mph (go)
- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
