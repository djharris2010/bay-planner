"""Wind test step 3: do nets on the wind-blown shore catch more, by species and wind speed?
Windward = 0.5+ mi of open water upwind over the soak (the app's 'onshore'); lee = under 0.2 mi. Middle dropped.
CPUE = fish per set. GLM (Poisson, quasi scale): catch ~ bay + month + year spline + speed bin + speed bin:windward.
The windward effect per speed bin is exp(coef), with 95% CI. Also: the app's own wind-side value (0-1, with ramp)
as a single slope, and the shelter test at 15+ mph."""
import sys, json
import numpy as np, pandas as pd
import statsmodels.api as sm, statsmodels.formula.api as smf
src, out = sys.argv[1], sys.argv[2]
d = pd.read_csv(src)
d = d[(d.inRegion == 1) & d.wind_mph.notna() & d.upwindMi.notna()].copy()
d["t"] = pd.to_datetime(d.t); d["month"] = d.t.dt.month; d["year"] = d.t.dt.year
SP = ["trout", "redfish", "drum", "flounder", "sheepshead"]
BINS = [0, 8, 12, 15, 20, 60]; LAB = ["0-8", "8-12", "12-15", "15-20", "20+"]
d["bin"] = pd.cut(d.wind_mph, BINS, labels=LAB, right=False)
d["side"] = np.where(d.upwindMi >= 0.5, "windward", np.where(d.upwindMi < 0.2, "lee", "mid"))
def ramp(m): return np.where(m <= 8, 0, np.where(m < 12, (m - 8) / 4, np.where(m <= 15, 1, np.where(m < 20, (20 - m) / 5, 0))))
on = np.clip(d.upwindMi / 0.5, 0, 1); ff = np.clip(d.upwindMi / 4, 0, 1)
d["windside"] = on * (0.4 + 0.6 * ff) * ramp(d.wind_mph)
d["exposed20"] = on * (0.4 + 0.6 * ff) * np.clip((d.wind_mph - 15) / 5, 0, 1)
L = ["# TPWD wind test: wind-blown vs sheltered shoreline", "",
     f"Sets: {len(d)} dated TPWD/HARC gill-net sets inside the app's regions ({d.t.min():%Y}-{d.t.max():%Y}); bays {d.bay.value_counts().to_dict()}.",
     f"Side: {d.side.value_counts().to_dict()} (windward = 0.5+ mi open water upwind of the soak wind, lee = under 0.2 mi).",
     f"Soak wind: airport average over the overnight soak; stations {d.station.value_counts().to_dict()}. Median {d.wind_mph.median():.1f} mph.", ""]
L += ["## Sets per wind bin and side", "", pd.crosstab(d.bin, d.side).to_markdown(), ""]
res = {}
dd = d[d.side != "mid"].copy(); dd["ww"] = (dd.side == "windward").astype(int)
for sp in SP:
    r = {}
    t = dd.groupby(["bin", "side"], observed=False)[sp].agg(["mean", "size"]).unstack()
    raw = (t[("mean", "windward")] / t[("mean", "lee")]).round(2)
    try:
        m = smf.glm(f"{sp} ~ C(bay) + C(month) + cr(year, df=3) + C(bin) + C(bin):ww", dd, family=sm.families.Poisson()).fit(scale="X2")
        eff = {}
        for b in LAB:
            k = f"C(bin)[{b}]:ww"
            if k in m.params: eff[b] = [round(float(np.exp(m.params[k])), 2), round(float(np.exp(m.conf_int().loc[k, 0])), 2), round(float(np.exp(m.conf_int().loc[k, 1])), 2), float(f"{m.pvalues[k]:.2g}")]
        r["windward_vs_lee"] = eff
    except Exception as e:
        r["error"] = repr(e)[:200]
    try:
        m2 = smf.glm(f"{sp} ~ C(bay) + C(month) + cr(year, df=3) + cr(wind_mph, df=3) + windside + exposed20", d, family=sm.families.Poisson()).fit(scale="X2")
        ci = m2.conf_int()
        r["app_windside_full"] = [round(float(np.exp(m2.params.windside)), 2), round(float(np.exp(ci.loc["windside", 0])), 2), round(float(np.exp(ci.loc["windside", 1])), 2), float(f"{m2.pvalues.windside:.2g}")]
        r["app_exposed_20mph"] = [round(float(np.exp(m2.params.exposed20)), 2), round(float(np.exp(ci.loc["exposed20", 0])), 2), round(float(np.exp(ci.loc["exposed20", 1])), 2), float(f"{m2.pvalues.exposed20:.2g}")]
    except Exception as e:
        r["error2"] = repr(e)[:200]
    r["raw_ratio"] = {str(k): (None if pd.isna(v) else float(v)) for k, v in raw.items()}
    res[sp] = r
L += ["## Windward vs lee catch, by soak wind (GLM, controls bay/month/year)", "",
      "Ratio > 1 = more fish on the wind-blown shore. [ratio, 95% CI low, high, p]. Raw = plain CPUE ratio.", "",
      "| species | " + " | ".join(LAB) + " |", "|---|" + "---|" * len(LAB)]
for sp in SP:
    e = res[sp].get("windward_vs_lee", {})
    L.append(f"| {sp} | " + " | ".join((f"{e[b][0]} ({e[b][1]}-{e[b][2]}, p {e[b][3]})" if b in e else "-") + f"<br>raw {res[sp]['raw_ratio'].get(b)}" for b in LAB) + " |")
L += ["", "## The app's own terms (one slope each)", "", "windside = the proposed +5 bonus shape (0 at 8, full 12-15, 0 by 20). exposed20 = the new shelter penalty (15-20+ mph onto open water).",
      "Value = catch multiplier going from 0 to full. [mult, CI low, high, p]", "", "| species | wind side (full) | exposed 15-20+ |", "|---|---|---|"]
for sp in SP:
    a, b = res[sp].get("app_windside_full"), res[sp].get("app_exposed_20mph")
    L.append(f"| {sp} | {a} | {b} |")
open(f"{out}/WINDTEST.md", "w").write("\n".join(L)); json.dump(res, open(f"{out}/windtest.json", "w"), indent=1)
print("\n".join(L))
