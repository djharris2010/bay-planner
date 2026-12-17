# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 12 days (2026-12-05 to 2026-12-16), 737 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 110 | +2.5 mph | 3.1 mph | 81% | 18 | 2 | 2.3 F | +0.9 hPa | -0.5 F | 60 min | 0.44 ft | 0.51 ft | 0.20 ft | - |
| 1 | 132 | +2.8 mph | 3.3 mph | 78% | 27 | 2 | 2.3 F | +1.3 hPa | -0.2 F | 60 min | 0.48 ft | 0.55 ft | 0.33 ft | 0.9 |
| 2 | 121 | +2.7 mph | 3.4 mph | 80% | 19 | 5 | 2.4 F | +1.5 hPa | +0.4 F | 61 min | 0.46 ft | 0.53 ft | 0.50 ft | 1.5 |
| 3 | 110 | +2.7 mph | 3.4 mph | 81% | 15 | 5 | 2.5 F | -0.1 hPa | +1.0 F | 63 min | 0.45 ft | 0.52 ft | 0.52 ft | 1.4 |
| 4 | 99 | +2.1 mph | 3.4 mph | 92% | 7 | 1 | 2.9 F | +0.9 hPa | +1.3 F | 62 min | 0.49 ft | 0.55 ft | 0.55 ft | 1.5 |
| 5 | 88 | +1.0 mph | 4.5 mph | 72% | 13 | 11 | 3.1 F | +0.8 hPa | +1.9 F | 63 min | 0.51 ft | 0.58 ft | 0.58 ft | 1.6 |
| 6 | 77 | +0.4 mph | 4.2 mph | 81% | 4 | 10 | 3.6 F | +0.9 hPa | +2.6 F | 67 min | 0.50 ft | 0.58 ft | 0.58 ft | 1.8 |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 11 | +0.6 mph | 2.3 mph | 91% |
| lower_gb | 12 | +4.9 mph | 5.3 mph | 58% |
| upper_gb | 11 | +3.6 mph | 3.8 mph | 64% |
| trinity | 11 | +3.4 mph | 3.7 mph | 73% |
| west_bay | 12 | +2.6 mph | 2.8 mph | 83% |
| san_luis | 12 | +2.7 mph | 2.9 mph | 75% |
| christmas | 12 | -0.1 mph | 2.1 mph | 92% |
| east_mat | 12 | +4.1 mph | 4.1 mph | 75% |
| mat_east | 12 | +4.9 mph | 4.9 mph | 67% |
| mat_west | 12 | +1.8 mph | 2.1 mph | 92% |
| tres_palacios | 12 | +2.5 mph | 2.8 mph | 83% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-10 lower_gb: forecast 18 mph (caution), measured 8.3 mph (go)
- 2026-12-10 mat_east: forecast 15.7 mph (caution), measured 11.8 mph (go)
- 2026-12-10 san_luis: forecast 16.1 mph (caution), measured 12.7 mph (go)
- 2026-12-10 trinity: forecast 18.9 mph (caution), measured 13 mph (go)
- 2026-12-10 upper_gb: forecast 17.8 mph (caution), measured 13 mph (go)
- 2026-12-10 west_bay: forecast 15.8 mph (caution), measured 12.9 mph (go)
- 2026-12-14 lower_gb: forecast 26.6 mph (stay), measured 12.3 mph (go)
- 2026-12-14 west_bay: forecast 22.4 mph (stay), measured 16.8 mph (caution)
