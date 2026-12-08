# TPWD wind test: wind-blown vs sheltered shoreline

Sets: 7405 dated TPWD/HARC gill-net sets inside the app's regions (1976-2008); bays {'Matagorda': 3576, 'San Antonio': 2845, 'Sabine': 984}.
Side: {'windward': 3422, 'lee': 3162, 'mid': 821} (windward = 0.5+ mi open water upwind of the soak wind, lee = under 0.2 mi).
Soak wind: airport average over the overnight soak; stations {'PSX': 5340, 'PSX+': 1081, 'BPT': 984}. Median 8.2 mph.

## Sets per wind bin and side

| bin   |   lee |   mid |   windward |
|:------|------:|------:|-----------:|
| 0-8   |  1344 |   370 |       1834 |
| 8-12  |  1162 |   309 |       1035 |
| 12-15 |   481 |   101 |        420 |
| 15-20 |   160 |    37 |        126 |
| 20+   |    15 |     4 |          7 |

## Windward vs lee catch, by soak wind (GLM, controls bay/month/year)

Ratio > 1 = more fish on the wind-blown shore. [ratio, 95% CI low, high, p]. Raw = plain CPUE ratio.

| species | 0-8 | 8-12 | 12-15 | 15-20 | 20+ |
|---|---|---|---|---|---|
| trout | 1.06 (0.96-1.16, p 0.27)<br>raw 0.9 | 1.06 (0.96-1.17, p 0.23)<br>raw 0.98 | 0.94 (0.82-1.09, p 0.41)<br>raw 0.88 | 0.88 (0.68-1.13, p 0.32)<br>raw 0.88 | 1.24 (0.39-3.92, p 0.71)<br>raw 1.35 |
| redfish | 0.89 (0.82-0.98, p 0.016)<br>raw 0.83 | 0.95 (0.85-1.05, p 0.33)<br>raw 0.89 | 0.93 (0.8-1.09, p 0.37)<br>raw 0.87 | 0.96 (0.73-1.26, p 0.78)<br>raw 0.99 | 1.51 (0.5-4.57, p 0.46)<br>raw 1.48 |
| drum | 1.03 (0.93-1.14, p 0.54)<br>raw 0.86 | 0.86 (0.76-0.97, p 0.012)<br>raw 0.79 | 1.14 (0.95-1.36, p 0.15)<br>raw 1.08 | 0.8 (0.58-1.11, p 0.18)<br>raw 0.85 | 1.35 (0.24-7.54, p 0.73)<br>raw 1.42 |
| flounder | 1.03 (0.92-1.15, p 0.63)<br>raw 0.8 | 0.91 (0.78-1.05, p 0.18)<br>raw 0.76 | 0.87 (0.69-1.11, p 0.26)<br>raw 0.79 | 1.17 (0.79-1.72, p 0.43)<br>raw 1.07 | 1.16 (0.32-4.19, p 0.82)<br>raw 1.01 |
| sheepshead | 0.94 (0.8-1.11, p 0.5)<br>raw 0.66 | 0.92 (0.75-1.13, p 0.43)<br>raw 0.77 | 0.88 (0.67-1.15, p 0.35)<br>raw 0.75 | 0.53 (0.29-0.96, p 0.035)<br>raw 0.51 | 0.4 (0.03-4.64, p 0.46)<br>raw 0.38 |

## The app's own terms (one slope each)

windside = the proposed +5 bonus shape (0 at 8, full 12-15, 0 by 20). exposed20 = the new shelter penalty (15-20+ mph onto open water).
Value = catch multiplier going from 0 to full. [mult, CI low, high, p]

| species | wind side (full) | exposed 15-20+ |
|---|---|---|
| trout | [0.96, 0.84, 1.1, 0.54] | [0.79, 0.38, 1.66, 0.54] |
| redfish | [0.9, 0.78, 1.05, 0.18] | [0.66, 0.31, 1.4, 0.28] |
| drum | [1.04, 0.88, 1.22, 0.66] | [0.45, 0.17, 1.18, 0.11] |
| flounder | [0.74, 0.6, 0.93, 0.0092] | [0.96, 0.36, 2.58, 0.94] |
| sheepshead | [0.96, 0.73, 1.26, 0.76] | [0.07, 0.01, 0.52, 0.0096] |