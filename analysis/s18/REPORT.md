# S18: what 40 years of TPWD nets say about salinity and clarity

Dec 8, 2026. Rule S18 from species research pt 3. Nothing here is wired into scoring yet.

## Data used

- TPWD gill nets 1982-2019 (BCO-DMO 828794): 26,981 sets, 8 bays, with salinity and turbidity (NTU) on each set. The nets are set overnight at the shoreline in spring (Apr-Jun) and fall (Sep-Nov) only.
- TPWD/HARC Matagorda and San Antonio gill nets (GBIF/OBIS): adds 679 sets from 1976-81 (salinity only). The later years in these sets duplicate BCO-DMO, so they were left out.
- TPWD bag seines 1982-2016 (BCO-DMO 773137): 56,773 hauls, all 12 months. Used only for the salinity/turbidity normals (seines catch juveniles, not the fish the app scores).
- Regions: R0 Galveston (home water, not in pt 3), R1 Matagorda + San Antonio, R2 Sabine, R3 Aransas, R4 Corpus + ULM, R5 LLM.

## Method

- For each region and species, a GLM on catch per set (Poisson), with terms for bay, month and long-term year trend, plus a smooth curve on salinity, turbidity, or salinity anomaly (vs the bay's normal for that month).
- The headline numbers come from a same-place model. It compares sets in the same ~6-mile cell, so they answer "this spot, fresher (or muddier) water than usual". They do not answer "upper bays hold fewer trout".
- Each multiplier is relative to the region's median water, which is 1.0. A term is kept only at p < 0.05, and p < 0.01 counts as strong.
- Full numbers are in `out/fits.json` (curves plus raw bins), `out/SUMMARY.md` (tables) and `out/proposed.json` (rule-ready numbers plus zone-month normals).

## Findings by rule

**S3 / R2 (trout, Matagorda + San Antonio).** Low salinity cuts trout catch even when it is stable, and the penalty starts around 15 ppt, not 10. Same-place multipliers: 15 ppt 0.94, 12 ppt 0.85, 10 ppt 0.78, 8 ppt 0.71, 5 ppt 0.60, 2 ppt 0.50 (p ≈ 1e-42). The anomaly curve says the same: 5 ppt fresher than normal gives 0.91, 10 fresher gives 0.75. S3's "1.0 at ≥10, only if drop7 ≥ 5" and R2's "no penalty at 5+" are too lenient. The data can't test drop7 directly because it has no day-to-day series. There is also a high-salinity dip in R1 (30 ppt 0.82, 35 ppt 0.64).

**S4 (trout, Sabine).** Sabine trout tolerate fresher water: 1.0 at 8 ppt or more, 0.91 at 5 ppt, 0.79 at 2 ppt. The anomaly term is strong: 3 ppt fresher than normal gives 0.86, 5 fresher 0.74, 7 fresher 0.61, 10 fresher 0.45. S4's 0.85 at anom ≤ −5 has the right direction but is too mild. This rule now has real numbers.

**S5 (trout, Aransas).** 10 ppt 0.90, 8 ppt 0.85, 5 ppt 0.76, 2 ppt 0.68. The 12 ppt threshold is about right, but the slope is gentler than S3.

**Galveston (no rule today).** Trout 10 ppt 0.95, 5 ppt 0.75, 2 ppt 0.62. Anomaly: 10 ppt fresher gives 0.73. Trinity and upper Galveston normals sit at 2-12 ppt most months.

**S6 (no hypersaline penalty for trout in the Laguna).** Partly contradicted. In the same-place model, trout drop above about 35 ppt: ULM/Corpus 40 ppt 0.89, 50 ppt 0.79; LLM 40 ppt 0.83. Fresher-than-normal water lifts Laguna trout (10 ppt fresher: R4 1.18, R5 1.34).

**S7 (no salinity term for reds, drum, flounder, sheepshead).** Holds for reds, which are flat or slightly up in fresher water in R1/R3 (2 ppt 1.17-1.23). It does not hold for the others in R0-R3:
- Flounder: 2 ppt 0.56-0.60, 10 ppt 0.77-0.85, and up at 30 ppt (1.13 in Aransas, 1.43 in Galveston).
- Black drum: 2 ppt 0.65-0.77, with a peak at 10-15 ppt.
- Sheepshead (R1): 2 ppt 0.65.

R2's black drum bonus under 10 ppt is not supported below about 8 ppt. Drum do peak at 10-15 ppt (1.05-1.11 in R1).

**S8 (tarpon).** Too few sets to fit: 77 in R1, 124 in R4, 82 in R5. Every region leans fresher (R1 bins about 1.5-2.3x at under 15 ppt vs 0.4-0.9x above 15), so the direction matches S8. The magnitude can't be set from this data, so keep S8 as written. Snook have too few sets as well (107-383).

**S12 (clarity by species).** Same-place multipliers for clear (~4 NTU) / normal (20) / stained (60) / muddy (100). Almost no sets are above 150 NTU, so ">150 muddy" has no data.

| | Upper coast (R0-R3) | Laguna (R4-R5) |
|---|---|---|
| Trout | clear 0.89-0.98, stained 0.86-0.90, muddy 0.76-0.84 (p ≈ 0.02) | clear 0.78-0.92, stained 1.08-1.11 |
| Reds | clear 1.07-1.15, muddy ~1.0 (Sabine 0.83) | clear 0.88 (LLM), else flat |
| Black drum | clear 1.15-1.27, muddy 0.70-0.80 (strong, p < 1e-3 everywhere) | flat |
| Flounder | flat | clear 0.84-0.87, muddy 1.09-1.28 |
| Sheepshead | muddy 0.73 (R1) | muddy 0.67 (R4) |

- Trout: S12's "0.9 super-clear, 0.8 muddy" is roughly confirmed. The muddy penalty starts by ~50-60 NTU, not 150, and the Laguna flips toward stained.
- Reds: the "0.9 muddy" rule is not supported. Clear water helps a little instead.
- Black drum: S12 says "none", but the data shows a strong clear-water lift on the upper coast. That runs against the touch-feeder biology (BF8) and against gill-net bias, so it is probably real. Tune first.
- Flounder: "none" confirmed for the upper coast.

Gill nets catch more in turbid water (BF1), so true clear-water preferences are, if anything, stronger than shown, and the Laguna "stained is better" result may be partly gear.

**S13 / R17 (clarity baseline per bay and zone).** Median NTU (all gears, all years) and multiplier = √(median / Galveston's 19):

| Zone | NTU | Mult | | Zone | NTU | Mult |
|---|---|---|---|---|---|---|
| Espiritu Santo | 9 | 0.69 | | Lower Galveston | 19 | 1.00 |
| Matagorda west | 11 | 0.76 | | Christmas/Bastrop | 20 | 1.03 |
| San Antonio | 12 | 0.79 | | Bolivar/East Bay | 22 | 1.08 |
| Mesquite | 14 | 0.86 | | Matagorda east | 23 | 1.10 |
| West Bay | 14 | 0.86 | | Lavaca, Trinity, Upper GB | 24 | 1.12 |
| San Luis Pass | 14 | 0.86 | | Tres Palacios, Guadalupe | 27 | 1.19 |

Bays: Sabine 1.03, Aransas 0.89, Corpus 0.79, ULM 0.79, LLM 0.86. This confirms S13's R1 split (Espiritu Santo 0.7, river mouths 1.2). It corrects Sabine (1.2 → 1.03) and the Laguna (0.6 → 0.8-0.86), because the Laguna looks clear for its depth, not for its NTU (BF11). Most zones are muddiest Apr-Jul and clearest Nov-Feb. Monthly normals are in proposed.json.

## Caveats

- Nets are not hook and line. The sets are overnight, shoreline only, spring and fall only, so the data says nothing about winter or summer.
- The results are correlations. Salinity and turbidity travel with season, wind and floods, so the model controls month and place but not weather on the set day.
- The data ends in 2019.
- Fits marked * in SUMMARY.md fell back to a month-only model (sparse or non-converging) and are not used in proposed.json.
