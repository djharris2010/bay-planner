"""Writes the compact S18 table that site/js/engine.js embeds (between the S18-DATA markers) from out/proposed.json."""
import json, re, sys
P = json.load(open("out/proposed.json"))
cfg = json.load(open("../../site/config.json"))
R = {"R0_galveston": "R0", "R1_matagorda_san_antonio": "R1", "R2_sabine": "R2"}
zr = {z: R[r] for z, r in P["zone_region"].items()}
for a in cfg["areas"]:
    if a["id"].startswith("sabine"): zr[a["id"]] = "R2"
missing = [a["id"] for a in cfg["areas"] if a["id"] not in zr]
assert not missing, missing
BAY = {"R0": "Galveston Bay", "R2": "Sabine Lake"}
def bay(z):
    if zr[z] != "R1": return BAY[zr[z]]
    return "San Antonio Bay" if z in ("espiritu_santo", "san_antonio", "guadalupe", "mesquite") else "Matagorda Bay"
def months(src, key):
    return [src[key].get(str(m)) for m in range(1, 13)] if key in src else None
sal, ntu = {}, {}
for z in zr:
    s = months(P["zone_month_salinity_median"], z); t = months(P["zone_month_turbidity_median"], z)
    bs = months(P["bay_month_salinity_median"], bay(z)); bt = months(P["bay_month_turbidity_median"], bay(z))
    sal[z] = [round(v if v is not None else bs[i], 1) for i, v in enumerate(s or bs)]
    ntu[z] = [round(v if v is not None else bt[i]) for i, v in enumerate(t or bt)]
PTS = ["2", "5", "8", "10", "12", "15", "20", "25", "30", "35"]
curves, clar = {}, {}
for long, short in R.items():
    curves[short] = {sp: [[float(k), round(v[k], 2)] for k in PTS if k in v] for sp, v in P["salinity_level"][long].items() if v}
    clar[short] = {sp: [round(v[s], 2) for s in ("clear", "normal", "stained", "muddy")] for sp, v in P["clarity_state"][long].items() if v}
data = {"zoneRegion": zr, "salMonth": sal, "ntuMonth": ntu, "sal": curves, "clarNtu": [4, 20, 60, 100], "clar": clar}
js = json.dumps(data, separators=(",", ":"))
eng = open("../../site/js/engine.js").read()
new = re.sub(r"(// S18-DATA-START\n).*?(  // S18-DATA-END)", lambda m: m.group(1) + "  const S18 = " + js + ";\n" + m.group(2), eng, flags=re.S)
assert "const S18 = " + js in new
open("../../site/js/engine.js", "w").write(new)
print(len(js), "bytes;", json.dumps(curves)[:600]); print(json.dumps(clar))
