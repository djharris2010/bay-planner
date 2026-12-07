# Forecast check

What the page forecast vs what NOAA gauges and airports measured. 1 days (2026-12-05 to 2026-12-05), 22 zone-day rows. Rewritten daily by collector/forecast-check.mjs; rows in scorecard.csv.

Lead 0 = forecast from before 06:00 that morning; lead 1 = last forecast the evening before; and so on. Wind = 06:00-17:00 average sustained, forecast minus measured (over-water gauge, else airport). Boat call uses your 15 / 20 mph lines. Tide height: table alone vs table plus the live offset at forecast time (fading to zero over tideOffset.fadeHours, 48 h by default; the page shows the second since Dec 7).

| Lead | Rows | Wind bias | Wind miss | Boat right | Too cautious | Too optimistic | High/low air miss | Pressure bias | Water temp bias | Tide time miss | Tide height bias | Tide miss, table | Tide miss, +offset | Day score drift vs lead 0 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 0 | 11 | +5.0 mph | 5.0 mph | 36% | 7 | 0 | 1.7 F | +0.7 hPa | -0.7 F | 55 min | 0.71 ft | 0.71 ft | 0.26 ft | - |
| 1 | 11 | +5.0 mph | 5.0 mph | 36% | 7 | 0 | 1.7 F | +0.8 hPa | -1.7 F | 55 min | 0.71 ft | 0.71 ft | 0.27 ft | - |

## Wind bias by zone (lead 1, forecast minus measured)

| Zone | Days | Bias | Miss | Boat right |
|---|---|---|---|---|
| bolivar_east | 1 | +2.5 mph | 2.5 mph | 100% |
| lower_gb | 1 | +5.0 mph | 5.0 mph | 0% |
| upper_gb | 1 | +4.1 mph | 4.1 mph | 0% |
| trinity | 1 | +3.4 mph | 3.4 mph | 100% |
| west_bay | 1 | +4.0 mph | 4.0 mph | 100% |
| san_luis | 1 | +7.2 mph | 7.2 mph | 0% |
| christmas | 1 | +4.9 mph | 4.9 mph | 100% |
| east_mat | 1 | +7.3 mph | 7.3 mph | 0% |
| mat_east | 1 | +7.6 mph | 7.6 mph | 0% |
| mat_west | 1 | +3.3 mph | 3.3 mph | 0% |
| tres_palacios | 1 | +5.5 mph | 5.5 mph | 0% |

## Boat-call misses, last 7 days (lead 1)

- 2026-12-05 east_mat: forecast 16.3 mph (caution), measured 9 mph (go)
- 2026-12-05 lower_gb: forecast 15.1 mph (caution), measured 10.1 mph (go)
- 2026-12-05 mat_east: forecast 16.6 mph (caution), measured 9 mph (go)
- 2026-12-05 mat_west: forecast 15.6 mph (caution), measured 12.4 mph (go)
- 2026-12-05 san_luis: forecast 15.7 mph (caution), measured 8.6 mph (go)
- 2026-12-05 tres_palacios: forecast 17.8 mph (caution), measured 12.4 mph (go)
- 2026-12-05 upper_gb: forecast 15.7 mph (caution), measured 11.6 mph (go)
