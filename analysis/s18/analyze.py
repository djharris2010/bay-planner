"""S18 stage 3: per-bay salinity/turbidity climatology + per-region species response curves from TPWD nets.

Data (public): BCO-DMO 828794 TPWD gill net 1982-2019 (Apr-Jun, Sep-Nov sets), BCO-DMO 773137 TPWD bag seine 1982-2016,
TPWD/HARC Matagorda + San Antonio gill net 1976-2008 (GBIF/OBIS; used only for years the BCO-DMO set lacks).
Model per region x species (gill net = adult fish the app scores):
  CPUE  : Poisson GLM (quasi, scale X2)  catch ~ cr(x, 4) + C(area) + C(month) + cr(year, 4)
  presence: Binomial GLM, same terms
x = salinity (ppt), log1p(turbidity NTU) (salinity spline kept as a covariate), or salinity anomaly vs bay-month median.
Curves are multipliers vs the region's median x (1.0 = typical water). p = drop-in-deviance F test for the x term.
"""
import sys, os, json, zipfile, warnings
import numpy as np, pandas as pd
import statsmodels.api as sm, statsmodels.formula.api as smf
from scipy import stats
warnings.filterwarnings("ignore")
cache, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
SPECIES = {"trout": "Spotted seatrout", "reds": "Red drum", "black_drum": "Black drum", "flounder": "Southern flounder",
           "sheepshead": "Sheepshead", "tarpon": "Tarpon", "snook": "Common snook"}
AREA = {1: "Sabine Lake", 2: "Galveston Bay", 3: "Matagorda Bay", 4: "San Antonio Bay", 5: "Aransas Bay",
        6: "Corpus Christi Bay", 7: "Upper Laguna Madre", 8: "Lower Laguna Madre"}
REGION = {"R0_galveston": [2], "R1_matagorda_san_antonio": [3, 4], "R2_sabine": [1], "R3_aransas": [5],
          "R4_corpus_ulm": [6, 7], "R5_llm": [8]}
num = lambda s: pd.to_numeric(s, errors="coerce")
log = open(f"{out}/log_analyze.txt", "w")
def say(*a):
    s = " ".join(str(x) for x in a); print(s); log.write(s + "\n"); log.flush()

# ---------- gill net (BCO-DMO) ----------
g = pd.read_csv(f"{cache}/gillnet.csv", low_memory=False)
for c in ["Temperature", "Salinity", "Dissolved_Oxygen", "Turbidity"]: g[c] = num(g[c])
gs = g.groupby("Sample_ID").agg(area=("Major_Area", "first"), year=("Year", "first"), month=("Month", "first"),
        temp=("Temperature", "first"), sal=("Salinity", "first"), turb=("Turbidity", "first"),
        lat=("Latitude_convert", "first"), lon=("Longitude_convert", "first"))
for k, name in SPECIES.items():
    gs[k] = g[g.Species_Common_Name == name].groupby("Sample_ID").Catch.sum().reindex(gs.index).fillna(0)
gs["src"] = "bcodmo"
say("gill net samples", len(gs), "years", gs.year.min(), gs.year.max())
say("area centroids", gs.groupby("area")[["lat", "lon"]].mean().round(2).to_dict("index"))

# ---------- HARC pre-BCO-DMO years ----------
def harc(zipname, area):
    z = zipfile.ZipFile(f"{cache}/{zipname}")
    ev = pd.read_csv(z.open("event.txt"), sep="\t", low_memory=False)
    mof = pd.read_csv(z.open("extendedmeasurementorfact.txt"), sep="\t", low_memory=False,
                      usecols=["id", "occurrenceID", "measurementType", "measurementValue"])
    ev_m = mof[mof.occurrenceID.isna()].pivot_table(index="id", columns="measurementType", values="measurementValue", aggfunc="first")
    oc = pd.read_csv(z.open("occurrence.txt"), sep="\t", low_memory=False, usecols=["eventID", "scientificName", "organismQuantity"])
    d = ev.set_index("eventID")[["eventDate", "decimalLatitude", "decimalLongitude"]].join(ev_m)
    dt = pd.to_datetime(d.eventDate)
    s = pd.DataFrame({"area": area, "year": dt.dt.year, "month": dt.dt.month, "temp": num(d.get("water temperature")),
                      "sal": num(d.get("salinity")), "turb": np.nan, "lat": d.decimalLatitude, "lon": d.decimalLongitude}, index=d.index)
    tot = num(d["Total number of samples used to calculate relative abundance"])
    latin = {"Spotted seatrout": "Cynoscion nebulosus", "Red drum": "Sciaenops ocellatus", "Black drum": "Pogonias cromis",
             "Southern flounder": "Paralichthys lethostigma", "Sheepshead": "Archosargus probatocephalus",
             "Tarpon": "Megalops atlanticus", "Common snook": "Centropomus undecimalis"}
    for k, name in SPECIES.items():
        q = oc[oc.scientificName == latin[name]].groupby("eventID").organismQuantity.sum()
        s[k] = (q.reindex(s.index).fillna(0) * tot).round()
    s["src"] = "harc"
    return s
first = gs.groupby("area").year.min()
extra = []
for zn, a in [("harc_matagorda_gn.zip", 3), ("harc_sanantonio_gn.zip", 4)]:
    try:
        h = harc(zn, a); h = h[h.year < first[a]]; extra.append(h)
        say("HARC", zn, "events added (years before", first[a], "):", len(h), "trout total", h.trout.sum())
    except Exception as e:
        say("HARC fail", zn, repr(e))
gn = pd.concat([gs] + extra)
gn = gn[gn.month.notna()]
gn["sal"] = gn.sal.where(gn.sal.between(0, 80))
gn["turb"] = gn.turb.where(gn.turb.between(0, 1000))

# ---------- bag seine (environment only, all months) ----------
b = pd.read_csv(f"{cache}/bagseine.csv", skiprows=[1], low_memory=False)
bs = b.groupby("station_id").agg(area=("major_area", "first"), year=("Year", "first"), month=("Month", "first"),
        sal=("Salinity", "first"), turb=("Turbidity", "first"), lat=("latitude", "first"), lon=("longitude", "first"))
dms = lambda v: (v // 10000) + ((v // 100) % 100) / 60 + (v % 100) / 3600
bs["lat"] = dms(bs.lat); bs["lon"] = -dms(bs.lon)
bs["sal"] = bs.sal.where(bs.sal.between(0, 80)); bs["turb"] = bs.turb.where(bs.turb.between(0, 1000))
say("bag seine samples", len(bs))

# ---------- climatology ----------
env = pd.concat([gn.assign(gear="gill_net")[["area", "year", "month", "sal", "turb", "lat", "lon", "gear"]],
                 bs.assign(gear="bag_seine")[["area", "year", "month", "sal", "turb", "lat", "lon", "gear"]]])
def clim(df, keys):
    f = {"n": ("sal", "size"), "sal_mean": ("sal", "mean"), "sal_median": ("sal", "median"),
         "sal_p10": ("sal", lambda x: x.quantile(.1)), "sal_p90": ("sal", lambda x: x.quantile(.9)),
         "turb_n": ("turb", "count"), "turb_mean": ("turb", "mean"), "turb_median": ("turb", "median"),
         "turb_p25": ("turb", lambda x: x.quantile(.25)), "turb_p75": ("turb", lambda x: x.quantile(.75))}
    return df.groupby(keys).agg(**f).round(1).reset_index()
cb = clim(env, ["area", "month"]); cb.insert(1, "bay", cb.area.map(AREA)); cb.to_csv(f"{out}/climatology_bay_month.csv", index=False)
ca = clim(env, ["area"]); ca.insert(1, "bay", ca.area.map(AREA)); ca.to_csv(f"{out}/climatology_bay.csv", index=False)
# app zones (upper + mid regions): nearest zone centre within 0.12 deg
cfg = json.load(open("../../site/config.json"))
zc = pd.DataFrame([{"zone": a["id"], "zlat": a["center"][0], "zlon": a["center"][1]} for a in cfg["areas"]])
e2 = env[env.area.isin([2, 3, 4])].dropna(subset=["lat", "lon"]).copy()
d2 = ((e2.lat.values[:, None] - zc.zlat.values[None]) ** 2 + ((e2.lon.values[:, None] - zc.zlon.values[None]) * 0.88) ** 2) ** .5
e2["zone"] = np.where(d2.min(1) < 0.12, zc.zone.values[d2.argmin(1)], None)
e2 = e2[e2.zone.notna()]
cz = clim(e2, ["zone", "month"]); cz.to_csv(f"{out}/climatology_zone_month.csv", index=False)
clim(e2, ["zone"]).to_csv(f"{out}/climatology_zone.csv", index=False)
# salinity anomaly vs bay-month median (all gears), to test "change not level" (S3/S4 drop/anom triggers)
med = env.groupby(["area", "month"]).sal.median().rename("sal_bm")
gn = gn.join(med, on=["area", "month"]); gn["anom"] = gn.sal - gn.sal_bm
gn["lturb"] = np.log1p(gn.turb)
# ~6 mi grid cells: "same place, different water" models (what a fixed spot sees day to day)
gn["cell"] = (np.round(gn.lat / 0.1)).astype("Int64").astype(str) + "_" + (np.round(gn.lon / 0.1)).astype("Int64").astype(str)
cn = gn.cell.value_counts(); gn.loc[gn.cell.map(cn) < 20, "cell"] = "other"

# ---------- fits ----------
def ftest(full, red):
    ddf = full.df_resid; dd = red.deviance - full.deviance; k = red.df_resid - full.df_resid
    if k <= 0: return None
    F = (dd / k) / full.scale
    return float(stats.f.sf(F, k, ddf))
def fit_curve(d, sp, x, grid, extra_terms, place="C(area)", simple=False):
    base = f"{place} + C(month) + cr(year, df=4)" + extra_terms
    if place == "C(area)" and d.area.nunique() == 1: base = base.replace("C(area) + ", "")
    if simple: base = "C(month)" + extra_terms
    try:
        fp = smf.glm(f"{sp} ~ cr({x}, df=4) + {base}", d, family=sm.families.Poisson()).fit(scale="X2")
        rp = smf.glm(f"{sp} ~ {base}", d, family=sm.families.Poisson()).fit(scale="X2")
        d = d.assign(pres=(d[sp] > 0).astype(int))
        fb = smf.glm(f"pres ~ cr({x}, df=4) + {base}", d, family=sm.families.Binomial()).fit()
        rb = smf.glm(f"pres ~ {base}", d, family=sm.families.Binomial()).fit()
    except Exception as e:
        if not simple: return fit_curve(d, sp, x, grid, extra_terms, place, True)
        return {"error": repr(e)[:200]}
    ref = float(d[x].median())
    ref_row = d.iloc[[0]].copy()
    rows = pd.concat([ref_row] * (len(grid) + 1), ignore_index=True)
    rows[x] = list(grid) + [ref]
    rows["area"] = d.area.mode()[0]; rows["cell"] = d.cell.mode()[0]; rows["month"] = d.month.mode()[0]; rows["year"] = d.year.median()
    if "sal" in extra_terms: rows["sal"] = d.sal.median()
    pc = fp.predict(rows).values; pb = fb.predict(rows).values
    mc, mb = pc[:-1] / pc[-1], pb[:-1] / pb[-1]
    return {"ref": round(ref, 2), "model": "month only (sparse species)" if simple else place, "p_cpue": ftest(fp, rp), "p_presence": float(stats.chi2.sf(rb.deviance - fb.deviance, rb.df_resid - fb.df_resid)),
            "curve": [[round(float(g_), 2), round(float(a), 3), round(float(b_), 3)] for g_, a, b_ in zip(grid, mc, mb)]}
def bins(d, sp, x, edges):
    c = pd.cut(d[x], edges, include_lowest=True)
    t = d.groupby(c, observed=False).agg(n=(sp, "size"), cpue=(sp, "mean"), pres=(sp, lambda v: (v > 0).mean()))
    m = d[sp].mean()
    return [[str(i), int(r.n), round(float(r.cpue / m), 3) if r.n else None, round(float(r.pres), 3) if r.n else None] for i, r in t.iterrows()]
SAL_E = [0, 2, 5, 10, 15, 20, 25, 30, 35, 40, 50, 80]
TURB_E = [0, 5, 10, 20, 35, 50, 75, 100, 150, 250, 1000]
ANOM_E = [-40, -10, -5, -3, -1, 1, 3, 5, 10, 40]
fits = {"_about": __doc__, "_species": SPECIES, "_areas": AREA, "_regions": REGION}
for reg, areas in REGION.items():
    d0 = gn[gn.area.isin(areas)]
    fits[reg] = {"bays": [AREA[a] for a in areas], "samples": int(len(d0)), "years": [int(d0.year.min()), int(d0.year.max())],
                 "sal_quantiles": d0.sal.quantile([.025, .1, .5, .9, .975]).round(1).tolist(),
                 "turb_quantiles": d0.turb.quantile([.025, .1, .5, .9, .975]).round(0).tolist(), "species": {}}
    for sp in SPECIES:
        r = {"present_sets": int((d0[sp] > 0).sum()), "fish": int(d0[sp].sum())}
        if r["present_sets"] < 60:
            r["skipped"] = "fewer than 60 sets with this species"; fits[reg]["species"][sp] = r; continue
        ds = d0.dropna(subset=["sal"])
        lo, hi = ds.sal.quantile([.02, .98])
        r["salinity"] = fit_curve(ds, sp, "sal", np.arange(np.floor(lo), np.ceil(hi) + 1, 1.0), "")
        r["salinity"].setdefault("bins", None); r["salinity"]["bins"] = bins(ds, sp, "sal", SAL_E)
        dt = d0.dropna(subset=["sal", "turb"])
        if len(dt) > 500:
            lo, hi = dt.turb.quantile([.02, .98])
            tg = np.unique(np.round(np.geomspace(max(lo, 1), hi, 18)))
            r["turbidity"] = fit_curve(dt, sp, "lturb", np.log1p(tg), " + cr(sal, df=3)")
            if "curve" in r["turbidity"]:
                for p in r["turbidity"]["curve"]: p[0] = round(float(np.expm1(p[0])))
                r["turbidity"]["ref"] = round(float(np.expm1(r["turbidity"]["ref"])), 1)
            r["turbidity"]["bins"] = bins(dt, sp, "turb", TURB_E)
        r["salinity_within"] = fit_curve(ds, sp, "sal", np.arange(np.floor(ds.sal.quantile(.02)), np.ceil(ds.sal.quantile(.98)) + 1, 1.0), "", "C(cell)")
        if len(dt) > 500:
            r["turbidity_within"] = fit_curve(dt, sp, "lturb", np.log1p(tg), " + cr(sal, df=3)", "C(cell)")
            if "curve" in r["turbidity_within"]:
                for p in r["turbidity_within"]["curve"]: p[0] = round(float(np.expm1(p[0])))
                r["turbidity_within"]["ref"] = round(float(np.expm1(r["turbidity_within"]["ref"])), 1)
        da = d0.dropna(subset=["anom"])
        r["sal_anomaly"] = fit_curve(da, sp, "anom", np.arange(-12, 9, 1.0), "")
        r["sal_anomaly"]["bins"] = bins(da, sp, "anom", ANOM_E)
        fits[reg]["species"][sp] = r
        say(reg, sp, r["present_sets"], "p_sal", r["salinity"].get("p_cpue"), "p_sal_within", r["salinity_within"].get("p_cpue"), "p_turb", r.get("turbidity", {}).get("p_cpue"),
            "p_anom", r["sal_anomaly"].get("p_cpue"))
json.dump(fits, open(f"{out}/fits.json", "w"), indent=1)

# ---------- quick-read summary ----------
def at(curve, x):
    xs = [c[0] for c in curve]
    if not xs or x < xs[0] - 0.5 or x > xs[-1] + 0.5: return "  -  "
    i = int(np.argmin([abs(v - x) for v in xs])); return f"{curve[i][1]:.2f}"
L = ["# S18 quick read (auto-generated)", "", "Multipliers on expected gill-net catch vs the region's median water (1.00). '-' = outside the data. p = F test for the term (<0.01 = real).", ""]
for title, key, pts in [("Salinity (ppt)", "salinity", [2, 3, 5, 8, 10, 15, 20, 25, 30, 35, 40, 50]),
                        ("Salinity, same place (6-mi cell fixed effect)", "salinity_within", [2, 3, 5, 8, 10, 15, 20, 25, 30, 35, 40, 50]),
                        ("Turbidity (NTU)", "turbidity", [3, 5, 10, 20, 35, 50, 75, 100, 150, 250]),
                        ("Turbidity, same place (6-mi cell fixed effect)", "turbidity_within", [3, 5, 10, 20, 35, 50, 75, 100, 150, 250]),
                        ("Salinity anomaly vs bay-month median (ppt)", "sal_anomaly", [-12, -10, -7, -5, -3, 0, 3, 5, 8])]:
    L += [f"## {title}", "", "| region | species | sets w/ fish | ref | p | " + " | ".join(map(str, pts)) + " |", "|" + "---|" * (5 + len(pts))]
    for reg in REGION:
        for sp, r in fits[reg]["species"].items():
            c = r.get(key)
            if not c or "curve" not in c: continue
            p = c["p_cpue"]; L.append(f"| {reg} | {sp}{'*' if 'month only' in c.get('model','') else ''} | {r['present_sets']} | {c['ref']} | {p if p is None else format(p, '.3g')} | " + " | ".join(at(c['curve'], x) for x in pts) + " |")
    L.append("")
L += ["## Bay climatology (all gears, all years)", "", ca.to_markdown(index=False) if hasattr(ca, "to_markdown") else ca.to_string(), ""]
open(f"{out}/SUMMARY.md", "w").write("\n".join(L))
say("done")
