"""Turn fits.json + climatology into proposed rule numbers (out/proposed.json). Runs locally or on the runner."""
import json, sys, math
import pandas as pd
out = sys.argv[1] if len(sys.argv) > 1 else "out"
F = json.load(open(f"{out}/fits.json"))
ZONE_REGION = {z: "R0_galveston" for z in ["bolivar_east", "lower_gb", "upper_gb", "trinity", "west_bay", "san_luis", "christmas"]}
ZONE_REGION.update({z: "R1_matagorda_san_antonio" for z in ["east_mat", "mat_east", "mat_west", "tres_palacios", "lavaca",
                                                             "espiritu_santo", "san_antonio", "guadalupe", "mesquite"]})
APP_SP = {"trout": "trout", "reds": "redfish", "black_drum": "drum", "flounder": "flounder", "sheepshead": "sheepshead", "tarpon": "tarpon", "snook": "snook"}
SAL_PTS = [2, 5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50]
ANOM_PTS = [-12, -10, -7, -5, -3, 0, 3, 5, 8]
STATES = {"clear": 4, "normal": 20, "stained": 60, "muddy": 100}  # NTU; muddy = top of the data (few sets >150)
def val(curve, x):
    xs = [c[0] for c in curve]
    if x < xs[0] - 0.5 or x > xs[-1] + 0.5: return None
    return min(curve, key=lambda c: abs(c[0] - x))[1]
def ok(c, alpha=0.05):
    return c and "curve" in c and c.get("p_cpue") is not None and c["p_cpue"] < alpha and "month only" not in c.get("model", "")
P = {"_about": "S18 proposed numbers from TPWD gill nets (spring Apr-Jun + fall Sep-Nov sets, 1976-2019). Multipliers vs the region's median water = 1.0. "
               "Only terms with p<0.05 (p shown; <0.01 = strong) from the same-place (6-mi cell) model are kept; null = no evidence, keep 1.0. Not wired into scoring.",
     "zone_region": ZONE_REGION, "salinity_level": {}, "salinity_anomaly": {}, "clarity_state": {"_ntu": STATES}, "notes": {}}
for reg, R in F.items():
    if not reg.startswith("R"): continue
    for k, d, pts in [("salinity_level", "salinity_within", SAL_PTS), ("salinity_anomaly", "sal_anomaly", ANOM_PTS)]:
        P[k][reg] = {APP_SP[sp]: (dict({str(x): val(r[d]["curve"], x) for x in pts if val(r[d]["curve"], x) is not None}, p=float(f"{r[d]['p_cpue']:.2g}")) if ok(r.get(d)) else None)
                     for sp, r in R["species"].items() if "skipped" not in r and sp not in ("tarpon", "snook")}
    P["clarity_state"][reg] = {}
    for sp, r in R["species"].items():
        if sp in ("tarpon", "snook") or "skipped" in r: continue
        c = r.get("turbidity_within")
        P["clarity_state"][reg][APP_SP[sp]] = (dict({s: val(c["curve"], n) or val(c["curve"], c["curve"][-1][0]) for s, n in STATES.items()}, p=float(f"{c['p_cpue']:.2g}")) if ok(c) else None)
# per-zone and per-bay clarity baseline: sqrt(median NTU / Galveston Bay median), matches the scale of today's S13 guesses
cb = pd.read_csv(f"{out}/climatology_bay.csv"); cz = pd.read_csv(f"{out}/climatology_zone.csv")
ref = float(cb.loc[cb.bay == "Galveston Bay", "turb_median"].iloc[0])
P["clarity_baseline"] = {"_how": f"sqrt(median NTU / {ref:g}, Galveston Bay median); 1.0 = Galveston-typical",
    "bay": {r.bay: {"median_ntu": r.turb_median, "mult": round(math.sqrt(r.turb_median / ref), 2)} for r in cb.itertuples()},
    "zone": {r.zone: {"median_ntu": r.turb_median, "mult": round(math.sqrt(r.turb_median / ref), 2)} for r in cz.itertuples() if r.turb_n >= 200}}
zm = pd.read_csv(f"{out}/climatology_zone_month.csv")
P["zone_month_salinity_median"] = {z: {int(m): v for m, v in g.set_index("month").sal_median.items()} for z, g in zm.groupby("zone")}
P["zone_month_turbidity_median"] = {z: {int(m): (None if pd.isna(v) else v) for m, v in g.set_index("month").turb_median.items()} for z, g in zm.groupby("zone")}
bm = pd.read_csv(f"{out}/climatology_bay_month.csv")
P["bay_month_salinity_median"] = {b: {int(m): v for m, v in g.set_index("month").sal_median.items()} for b, g in bm.groupby("bay")}
P["bay_month_turbidity_median"] = {b: {int(m): v for m, v in g.set_index("month").turb_median.items()} for b, g in bm.groupby("bay")}
P["notes"]["tarpon_snook"] = "Too few gill-net sets (tarpon 77-124 per region, snook 107-383) for fitted numbers; direction only."
json.dump(P, open(f"{out}/proposed.json", "w"), indent=1)
print(json.dumps({k: P[k] for k in ["clarity_baseline"]}, indent=0)[:3000])
for reg in P["clarity_state"]:
    if reg.startswith("R"): print(reg, P["clarity_state"][reg])
print(P["salinity_level"]["R1_matagorda_san_antonio"]["trout"])
