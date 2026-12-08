# TPWD report archive vs engine rules

8311 unique reports 2001-01-03 to 2026-02-25; 2987 with water temp; regions {'galveston': 5141, 'matagorda': 1936, 'sabine': 1234}

| h   | test                                                           | region    |   na |   nb |    pa |    pb |   ratio |       p |   drop_top |   capped | verdict          |
|:----|:---------------------------------------------------------------|:----------|-----:|-----:|------:|------:|--------:|--------:|-----------:|---------:|:-----------------|
| H1a | Trout DEEP: <=55F vs >=70F (pred higher cold)                  | pooled    |  139 | 1686 | 0.331 | 0.227 |    1.46 | 0.0089  |       1.45 |     1.32 | SUPPORTS         |
| H1a | Trout DEEP: <=55F vs >=70F (pred higher cold)                  | galveston |   96 | 1116 | 0.354 | 0.223 |    1.59 | 0.0054  |       1.62 |     1.38 | SUPPORTS         |
| H1a | Trout DEEP: <=55F vs >=70F (pred higher cold)                  | matagorda |   22 |  394 | 0.227 | 0.091 |    2.49 | 0.054   |       1.55 |     1.62 | NO SIGNAL (n<30) |
| H1a | Trout DEEP: <=55F vs >=70F (pred higher cold)                  | sabine    |   21 |  176 | 0.333 | 0.557 |    0.6  | 0.065   |       1.47 |     0.7  | NO SIGNAL (n<30) |
| H1b | Trout FLAT: <=55F vs >=70F (pred lower cold)                   | pooled    |  139 | 1686 | 0.223 | 0.425 |    1.91 | 2.4e-06 |       1.91 |     1.94 | SUPPORTS         |
| H1b | Trout FLAT: <=55F vs >=70F (pred lower cold)                   | galveston |   96 | 1116 | 0.177 | 0.397 |    2.24 | 9.6e-06 |       2.45 |     2.26 | SUPPORTS         |
| H1b | Trout FLAT: <=55F vs >=70F (pred lower cold)                   | matagorda |   22 |  394 | 0.409 | 0.518 |    1.27 | 0.38    |       0.96 |     1.27 | NO SIGNAL (n<30) |
| H1b | Trout FLAT: <=55F vs >=70F (pred lower cold)                   | sabine    |   21 |  176 | 0.238 | 0.398 |    1.67 | 0.23    |       2.53 |     1.76 | NO SIGNAL (n<30) |
| H3a | Redfish DRAIN: <=55F vs >=70F (pred higher cold)               | pooled    |  133 | 1677 | 0.361 | 0.24  |    1.5  | 0.0033  |       1.39 |     1.21 | SUPPORTS         |
| H3a | Redfish DRAIN: <=55F vs >=70F (pred higher cold)               | galveston |   93 | 1102 | 0.355 | 0.203 |    1.75 | 0.0014  |       1.56 |     1.26 | SUPPORTS         |
| H3a | Redfish DRAIN: <=55F vs >=70F (pred higher cold)               | matagorda |   22 |  404 | 0.273 | 0.267 |    1.02 | 1       |       0.75 |     0.9  | NO SIGNAL (n<30) |
| H3a | Redfish DRAIN: <=55F vs >=70F (pred higher cold)               | sabine    |   18 |  171 | 0.5   | 0.415 |    1.2  | 0.62    |       0.93 |     1.33 | NO SIGNAL (n<30) |
| H3b | Redfish FLAT: <=55F vs >=70F (pred lower cold)                 | pooled    |  133 | 1677 | 0.316 | 0.386 |    1.22 | 0.12    |       1.21 |     1.3  | NO SIGNAL        |
| H3b | Redfish FLAT: <=55F vs >=70F (pred lower cold)                 | galveston |   93 | 1102 | 0.269 | 0.362 |    1.35 | 0.072   |       1.36 |     1.46 | NO SIGNAL        |
| H3b | Redfish FLAT: <=55F vs >=70F (pred lower cold)                 | matagorda |   22 |  404 | 0.545 | 0.436 |    0.8  | 0.38    |       1.2  |     0.77 | NO SIGNAL (n<30) |
| H3b | Redfish FLAT: <=55F vs >=70F (pred lower cold)                 | sabine    |   18 |  171 | 0.278 | 0.421 |    1.52 | 0.32    |     inf    |     1.7  | NO SIGNAL (n<30) |
| H4a | Trout DEEP: front <72 h vs stable (pred higher post)           | pooled    | 1422 | 6291 | 0.191 | 0.199 |    0.96 | 0.51    |       0.98 |     0.79 | NO SIGNAL        |
| H4a | Trout DEEP: front <72 h vs stable (pred higher post)           | galveston |  911 | 3814 | 0.226 | 0.233 |    0.97 | 0.66    |       1    |     0.83 | NO SIGNAL        |
| H4a | Trout DEEP: front <72 h vs stable (pred higher post)           | matagorda |  334 | 1490 | 0.123 | 0.12  |    1.02 | 0.93    |       1.06 |     0.67 | NO SIGNAL        |
| H4a | Trout DEEP: front <72 h vs stable (pred higher post)           | sabine    |  177 |  987 | 0.136 | 0.183 |    0.74 | 0.13    |       0.72 |     0.73 | NO SIGNAL        |
| H4b | Trout FLAT: front <72 h vs stable (pred lower post)            | pooled    | 1422 | 6291 | 0.378 | 0.322 |    0.85 | 5e-05   |       0.88 |     0.94 | NO SIGNAL        |
| H4b | Trout FLAT: front <72 h vs stable (pred lower post)            | galveston |  911 | 3814 | 0.366 | 0.305 |    0.83 | 0.00049 |       0.89 |     1    | NO SIGNAL        |
| H4b | Trout FLAT: front <72 h vs stable (pred lower post)            | matagorda |  334 | 1490 | 0.467 | 0.425 |    0.91 | 0.16    |       0.84 |     0.93 | NO SIGNAL        |
| H4b | Trout FLAT: front <72 h vs stable (pred lower post)            | sabine    |  177 |  987 | 0.277 | 0.23  |    0.83 | 0.18    |       0.84 |     0.74 | NO SIGNAL        |
| H4c | Trout DEEP: front in prior 7 d vs none (pred higher)           | pooled    | 2865 | 4848 | 0.194 | 0.199 |    0.98 | 0.66    |       0.99 |     1    | NO SIGNAL        |
| H4c | Trout DEEP: front in prior 7 d vs none (pred higher)           | galveston | 1842 | 2883 | 0.224 | 0.237 |    0.94 | 0.29    |       0.96 |     0.96 | NO SIGNAL        |
| H4c | Trout DEEP: front in prior 7 d vs none (pred higher)           | matagorda |  668 | 1156 | 0.121 | 0.12  |    1.01 | 0.94    |       1.17 |     1.56 | NO SIGNAL        |
| H4c | Trout DEEP: front in prior 7 d vs none (pred higher)           | sabine    |  355 |  809 | 0.18  | 0.174 |    1.03 | 0.8     |       0.9  |     0.79 | NO SIGNAL        |
| H4d | Trout FLAT: front in prior 7 d vs none (pred lower)            | pooled    | 2865 | 4848 | 0.355 | 0.319 |    0.9  | 0.0011  |       0.91 |     0.99 | NO SIGNAL        |
| H4d | Trout FLAT: front in prior 7 d vs none (pred lower)            | galveston | 1842 | 2883 | 0.344 | 0.3   |    0.87 | 0.0017  |       0.89 |     0.95 | NO SIGNAL        |
| H4d | Trout FLAT: front in prior 7 d vs none (pred lower)            | matagorda |  668 | 1156 | 0.442 | 0.427 |    0.97 | 0.56    |       0.91 |     0.9  | NO SIGNAL        |
| H4d | Trout FLAT: front in prior 7 d vs none (pred lower)            | sabine    |  355 |  809 | 0.251 | 0.231 |    0.92 | 0.5     |       0.96 |     1.27 | NO SIGNAL        |
| H5  | PROTECTED terms: 7-d wind >=15 vs 8-12 mph (pred higher windy) | pooled    |  490 | 4183 | 0.098 | 0.045 |    2.19 | 3.2e-06 |       2.23 |     1.17 | SUPPORTS         |
| H5  | PROTECTED terms: 7-d wind >=15 vs 8-12 mph (pred higher windy) | galveston |  312 | 2521 | 0.087 | 0.05  |    1.72 | 0.011   |       1.75 |     1.07 | NO SIGNAL        |
| H5  | PROTECTED terms: 7-d wind >=15 vs 8-12 mph (pred higher windy) | matagorda |  159 |  970 | 0.126 | 0.049 |    2.54 | 0.00085 |       1.71 |     0.99 | NO SIGNAL        |
| H5  | PROTECTED terms: 7-d wind >=15 vs 8-12 mph (pred higher windy) | sabine    |   19 |  692 | 0.053 | 0.017 |    3.04 | 0.3     |       3.66 |     1.46 | NO SIGNAL (n<30) |
| H6  | Flounder PASS: Oct-Dec vs May-Aug (pred higher fall)           | pooled    |  916 |  569 | 0.33  | 0.241 |    1.37 | 0.00028 |       1.55 |     1.29 | SUPPORTS         |
| H6  | Flounder PASS: Oct-Dec vs May-Aug (pred higher fall)           | galveston |  612 |  362 | 0.358 | 0.285 |    1.26 | 0.02    |       1.49 |     1.23 | NO SIGNAL        |
| H6  | Flounder PASS: Oct-Dec vs May-Aug (pred higher fall)           | matagorda |  138 |   77 | 0.181 | 0.078 |    2.32 | 0.044   |     inf    |     1.36 | SUPPORTS         |
| H6  | Flounder PASS: Oct-Dec vs May-Aug (pred higher fall)           | sabine    |  166 |  130 | 0.349 | 0.215 |    1.62 | 0.014   |       0.97 |     1.48 | NO SIGNAL        |
| H7  | Sheepshead named: Feb-Apr vs rest (pred higher)                | pooled    | 2075 | 6236 | 0.359 | 0.208 |    1.72 | 5.7e-41 |       1.7  |     1.57 | SUPPORTS         |
| H7  | Sheepshead named: Feb-Apr vs rest (pred higher)                | galveston | 1261 | 3880 | 0.462 | 0.281 |    1.65 | 8.5e-32 |       1.63 |     1.48 | SUPPORTS         |
| H7  | Sheepshead named: Feb-Apr vs rest (pred higher)                | matagorda |  487 | 1449 | 0.062 | 0.025 |    2.48 | 0.00026 |       2.01 |     1.93 | SUPPORTS         |
| H7  | Sheepshead named: Feb-Apr vs rest (pred higher)                | sabine    |  327 |  907 | 0.401 | 0.19  |    2.11 | 1.9e-13 |       2.02 |     1.61 | SUPPORTS         |
| H8  | Redfish + jetty/pass/surf: Aug-Nov vs rest (pred higher)       | pooled    | 2783 | 5528 | 0.25  | 0.224 |    1.12 | 0.007   |       1.12 |     1.14 | NO SIGNAL        |
| H8  | Redfish + jetty/pass/surf: Aug-Nov vs rest (pred higher)       | galveston | 1727 | 3414 | 0.313 | 0.268 |    1.17 | 0.00065 |       1.17 |     1.17 | NO SIGNAL        |
| H8  | Redfish + jetty/pass/surf: Aug-Nov vs rest (pred higher)       | matagorda |  657 | 1279 | 0.067 | 0.07  |    0.95 | 0.85    |       0.9  |     2.1  | NO SIGNAL        |
| H8  | Redfish + jetty/pass/surf: Aug-Nov vs rest (pred higher)       | sabine    |  399 |  835 | 0.281 | 0.279 |    1.01 | 0.95    |       1.01 |     0.91 | NO SIGNAL        |
| H9  | Trout SHELL: Dec-Feb vs Jun-Aug (pred higher winter)           | pooled    | 1876 | 1972 | 0.383 | 0.408 |    0.94 | 0.12    |       0.92 |     0.86 | NO SIGNAL        |
| H9  | Trout SHELL: Dec-Feb vs Jun-Aug (pred higher winter)           | galveston | 1146 | 1219 | 0.367 | 0.437 |    0.84 | 0.00058 |       0.81 |     0.83 | NO SIGNAL        |
| H9  | Trout SHELL: Dec-Feb vs Jun-Aug (pred higher winter)           | matagorda |  445 |  468 | 0.438 | 0.455 |    0.96 | 0.64    |       0.83 |     0.63 | NO SIGNAL        |
| H9  | Trout SHELL: Dec-Feb vs Jun-Aug (pred higher winter)           | sabine    |  285 |  285 | 0.361 | 0.207 |    1.75 | 6.1e-05 |       1.43 |     1.32 | SUPPORTS         |
| H10 | Drum named: Feb-Mar vs rest (pred higher)                      | pooled    | 1359 | 6952 | 0.545 | 0.335 |    1.62 | 8.8e-47 |       1.58 |     1.35 | SUPPORTS         |
| H10 | Drum named: Feb-Mar vs rest (pred higher)                      | galveston |  826 | 4315 | 0.671 | 0.403 |    1.66 | 1.7e-45 |       1.61 |     1.29 | SUPPORTS         |
| H10 | Drum named: Feb-Mar vs rest (pred higher)                      | matagorda |  322 | 1614 | 0.261 | 0.213 |    1.22 | 0.066   |       1.21 |     1.2  | NO SIGNAL        |
| H10 | Drum named: Feb-Mar vs rest (pred higher)                      | sabine    |  211 | 1023 | 0.483 | 0.242 |    1.99 | 1.6e-11 |       1.94 |     1.62 | SUPPORTS         |

## H2 trout depth vs engine target

| band   |   n |   authors |   median_ft |   engine_ft | within_1_5   |
|:-------|----:|----------:|------------:|------------:|:-------------|
| <55    |   4 |         4 |           9 |         6   | False        |
| 55-64  |  45 |        11 |           5 |         5.5 | True         |
| 65-74  |  58 |        12 |           5 |         4   | True         |
| 75+    | 121 |        12 |           8 |         4   | False        |

## Wind band: share of reports naming windward vs protected water

| band   |    n |   windward |   protected |
|:-------|-----:|-----------:|------------:|
| <8     |  846 |          0 |       0.019 |
| 8-12   | 4183 |          0 |       0.045 |
| 12-15  | 2672 |          0 |       0.08  |
| 15-20  |  474 |          0 |       0.101 |
| 20+    |   16 |          0 |       0     |
