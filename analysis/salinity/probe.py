"""Live salinity probe (research only, Dec 8): which live salinity sources cover each app zone, and how fresh are they.
Sources: TWDB/TPWD coastal sondes (waterdatafortexas.org), NOAA CO-OPS salinity product, USGS NWIS IV (00480 salinity,
00095 conductance), TCOON lighthouse list (raw). Writes <out>/stations.csv + <out>/SALINITY.md."""
import sys, json, math, datetime as dt, io
import requests, pandas as pd
out = sys.argv[1]; cfg = json.load(open(sys.argv[2]))
H = {"User-Agent": "bay-planner-research/1.0"}
now = dt.datetime.utcnow()
zones = [(a["id"], a["name"], a["center"][0], a["center"][1]) for a in cfg["areas"]]
S, N, W, E = 27.9, 30.2, -97.1, -93.6
def get(u, **kw):
    try:
        r = requests.get(u, headers=H, timeout=(90, 120), **kw); return r
    except Exception as e:
        print("ERR", u[:120], e); return None
def mi(a, b, c, d):
    R = 3958.8; p = math.pi / 180
    h = math.sin((c - a) * p / 2) ** 2 + math.cos(a * p) * math.cos(c * p) * math.sin((d - b) * p / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))
rows, log = [], []
# ---- TWDB / TPWD coastal sondes
r = None
for u in ["https://waterdatafortexas.org/coastal/api/stations", "http://waterdatafortexas.org/coastal/api/stations", "https://www.waterdatafortexas.org/coastal/api/stations"]:
    try:
        r = requests.get(u, headers=H, timeout=(120, 120)); log.append(f"TWDB try {u}: {r.status_code}"); break
    except Exception as e:
        log.append(f"TWDB try {u}: {type(e).__name__}"); r = None
log.append(f"TWDB stations: {r.status_code if r is not None else 'ERR'}")
if r is not None: open(f"{out}/twdb_stations_raw.txt", "w").write(r.text[:200000])
if r is not None and r.ok:
    try:
        js = r.json(); feats = js.get("features", js if isinstance(js, list) else [])
    except Exception:
        feats = []; log.append("TWDB not json: " + r.text[:300])
    for f in feats:
        p = f.get("properties", f); g = f.get("geometry") or {}
        code = p.get("code") or p.get("station_code") or p.get("id"); co = g.get("coordinates") or [p.get("longitude"), p.get("latitude")]
        latest = val = n = None
        d = get(f"https://waterdatafortexas.org/coastal/api/stations/{code}/data/seawater_salinity",
                params={"start_date": (now - dt.timedelta(days=30)).strftime("%Y-%m-%d"), "end_date": now.strftime("%Y-%m-%d"), "binning": "hour", "output_format": "csv"})
        if d is not None and d.ok and d.text.strip():
            try:
                t = pd.read_csv(io.StringIO(d.text), comment="#"); t = t.dropna()
                if len(t): latest, val, n = str(t.iloc[-1, 0]), float(t.iloc[-1, -1]), len(t)
            except Exception as e:
                log.append(f"TWDB {code} parse {e}: {d.text[:150]!r}")
        rows.append({"source": "TWDB/TPWD sonde", "id": code, "name": p.get("name") or p.get("display_name"), "lat": co[1], "lng": co[0], "latest": latest, "ppt": val, "n30d": n, "raw": json.dumps(p)[:300]})
# ---- NOAA CO-OPS: TX stations, salinity product
r = get("https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json", params={"type": "waterlevels"})
st = [s for s in (r.json().get("stations", []) if r is not None and r.ok else []) if S <= s["lat"] <= N and W <= s["lng"] <= E]
log.append(f"CO-OPS TX stations in box: {len(st)}")
for s in st:
    d = get("https://api.tidesandcurrents.noaa.gov/api/prod/datagetter", params={"product": "salinity", "station": s["id"], "date": "recent", "units": "english", "time_zone": "gmt", "format": "json", "application": "bay-planner"})
    if d is None or not d.ok: continue
    j = d.json()
    if "data" in j and j["data"]:
        last = j["data"][-1]
        rows.append({"source": "NOAA CO-OPS", "id": s["id"], "name": s["name"], "lat": s["lat"], "lng": s["lng"], "latest": last.get("t"), "ppt": last.get("s"), "n30d": len(j["data"]), "raw": ""})
# ---- USGS NWIS IV
for pc in ["00480", "00095"]:
    d = get("https://waterservices.usgs.gov/nwis/iv/", params={"format": "json", "bBox": f"{W},{S},{E},{N}", "parameterCd": pc, "period": "P30D", "siteStatus": "all"})
    if d is None or not d.ok: log.append(f"USGS {pc}: {d.status_code if d is not None else 'ERR'}"); continue
    ts = d.json()["value"]["timeSeries"]; log.append(f"USGS {pc}: {len(ts)} series")
    for t in ts:
        si = t["sourceInfo"]; vals = [v for blk in t["values"] for v in blk["value"]]
        loc = si["geoLocation"]["geogLocation"]
        rows.append({"source": f"USGS {pc}", "id": si["siteCode"][0]["value"], "name": si["siteName"], "lat": loc["latitude"], "lng": loc["longitude"],
                     "latest": vals[-1]["dateTime"] if vals else None, "ppt": vals[-1]["value"] if vals else None, "n30d": len(vals), "raw": ""})
# ---- USGS OGC API (the collector's river source): latest salinity / specific conductance in the box
for pc in ["00480", "00095"]:
    d = get("https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items", params={"bbox": f"{W},{S},{E},{N}", "parameter_code": pc, "limit": "500", "f": "json"})
    if d is None or not d.ok: log.append(f"USGS OGC {pc}: {d.status_code if d is not None else 'ERR'} {d.text[:200] if d is not None else ''}"); continue
    feats = d.json().get("features", []); log.append(f"USGS OGC {pc}: {len(feats)} series")
    for f in feats:
        p = f["properties"]; co = (f.get("geometry") or {}).get("coordinates") or [None, None]
        rows.append({"source": f"USGS OGC {pc}", "id": p.get("monitoring_location_id"), "name": p.get("monitoring_location_id"), "lat": co[1], "lng": co[0], "latest": p.get("time"), "ppt": p.get("value"), "n30d": 1, "raw": ""})
# ---- TCOON lighthouse (raw list for the record)
r = get("https://lighthouse.tamucc.edu/stnlist/:active:/id,name,lat,lon")
open(f"{out}/tcoon_stnlist.txt", "w").write(((r.text[:20000]) if r is not None else "ERR"))
log.append(f"TCOON stnlist: {r.status_code if r is not None else 'ERR'}")
df = pd.DataFrame(rows)
def near(r):
    best = min(zones, key=lambda z: mi(r.lat, r.lng, z[2], z[3]))
    return pd.Series({"zone": best[0], "zone_mi": round(mi(r.lat, r.lng, best[2], best[3]), 1)})
if len(df):
    df = df.join(df.apply(near, axis=1))
    df["age_h"] = [round((now - pd.to_datetime(x, utc=True).tz_localize(None)).total_seconds() / 3600, 1) if isinstance(x, str) and x else None for x in df.latest]
df.to_csv(f"{out}/stations.csv", index=False)
L = ["# Live salinity probe", f"Run {now:%Y-%m-%d %H:%M} UTC", "", *[f"- {x}" for x in log], ""]
if len(df):
    L += ["## Stations with data in the last 30 days (nearest app zone)", "", df[df.n30d.fillna(0) > 0].sort_values(["zone", "zone_mi"])[["source", "id", "name", "zone", "zone_mi", "latest", "age_h", "ppt", "n30d"]].to_markdown(index=False), "",
          "## Per zone: freshest source within 10 mi", ""]
    for z in zones:
        c = df[(df.zone == z[0]) & (df.zone_mi <= 10) & (df.n30d.fillna(0) > 0)].sort_values("age_h")
        L.append(f"- {z[1]}: " + ("; ".join(f"{r.source} {r.id} {r.name} ({r.zone_mi} mi, {r.age_h} h old, {r.ppt})" for r in c.head(3).itertuples()) if len(c) else "none"))
    L += ["", "## All stations seen (incl. no recent data)", "", df[["source", "id", "name", "zone", "zone_mi", "latest", "n30d"]].to_markdown(index=False)]
open(f"{out}/SALINITY.md", "w").write("\n".join(L)); print("\n".join(L)[:6000])
