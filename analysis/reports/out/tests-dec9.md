# Dec 9 follow-up tests on the TPWD report archive

## T2: post-front (<72 h) vs stable, trout, cold water only

| test | n A | n B | share A | share B | ratio (pred dir) | p | drop top author | capped 30/author | verdict |
|---|---|---|---|---|---|---|---|---|---|
| FLAT lower post, water <=60 F (2019-26) | 110 | 340 | 0.3 | 0.203 | 0.68 | 0.037 | 0.57 | 0.62 | CONTRADICTS |
| DEEP higher post, water <=60 F (2019-26) | 110 | 340 | 0.255 | 0.276 | 0.92 | 0.71 | 0.79 | 0.88 | NO SIGNAL |
| FLAT lower post, Dec-Feb, all years | 562 | 1314 | 0.347 | 0.284 | 0.82 | 0.0072 | 0.82 | 0.81 | NO SIGNAL |
| DEEP higher post, Dec-Feb, all years | 562 | 1314 | 0.235 | 0.209 | 1.13 | 0.22 | 1.12 | 1.14 | NO SIGNAL |
| FLAT lower post, Dec-Feb, Galveston | 352 | 794 | 0.307 | 0.261 | 0.85 | 0.11 | 0.86 | 0.9 | NO SIGNAL |
| DEEP higher post, Dec-Feb, Galveston | 352 | 794 | 0.27 | 0.224 | 1.2 | 0.099 | 1.22 | 1.22 | NO SIGNAL |
| FLAT lower post, Dec-Feb, Matagorda | 140 | 305 | 0.457 | 0.341 | 0.75 | 0.021 | 0.74 | 0.68 | CONTRADICTS |
| DEEP higher post, Dec-Feb, Matagorda | 140 | 305 | 0.214 | 0.161 | 1.33 | 0.18 | 1.18 | 1.51 | NO SIGNAL |

## T3: trout FLAT / DEEP share of trout reports by water temp (the engine cuts flat edges at 50 F)

| water F | region | n | FLAT share | DEEP share |
|---|---|---|---|---|
| 40-46 | pooled | 26 | 0.31 | 0.46 |
| 47-49 | pooled | 5 | 0.40 | 0.40 |
| 50-52 | pooled | 44 | 0.14 | 0.43 |
| 53-55 | pooled | 64 | 0.23 | 0.20 |
| 56-60 | pooled | 311 | 0.23 | 0.24 |
| 61-65 | pooled | 358 | 0.34 | 0.19 |
| 40-46 | galveston | 19 | 0.26 | 0.47 |
| 47-49 | galveston | 4 | 0.25 | 0.50 |
| 50-52 | galveston | 35 | 0.11 | 0.43 |
| 53-55 | galveston | 38 | 0.18 | 0.21 |
| 56-60 | galveston | 224 | 0.23 | 0.26 |
| 61-65 | galveston | 227 | 0.30 | 0.19 |
| 40-46 | matagorda | 6 | 0.50 | 0.33 |
| 50-52 | matagorda | 4 | 0.25 | 0.75 |
| 53-55 | matagorda | 12 | 0.42 | 0.00 |
| 56-60 | matagorda | 54 | 0.26 | 0.19 |
| 61-65 | matagorda | 98 | 0.46 | 0.08 |

## T3b: <=49 F vs 50-55 F (pred: FLAT lower below 50 if the cliff is real)

| test | n A | n B | share A | share B | ratio (pred dir) | p | drop top author | capped 30/author | verdict |
|---|---|---|---|---|---|---|---|---|---|
| FLAT lower <=49, pooled | 31 | 108 | 0.323 | 0.194 | 0.6 | 0.15 | 0.44 | 0.6 | NO SIGNAL |
| FLAT lower <=49, galveston | 23 | 73 | 0.261 | 0.151 | 0.58 | 0.23 | 0.28 | 0.58 | NO SIGNAL (n<30) |
| FLAT lower <=49, matagorda | 6 | 16 | 0.5 | 0.375 | 0.75 | 0.66 | inf | 0.75 | NO SIGNAL (n<30) |
