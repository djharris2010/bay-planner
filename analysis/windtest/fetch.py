"""Wind test step 1: dated TPWD/HARC gill-net sets (GBIF IPT archives, 1976-2008) + IEM ASOS wind over each set's soak.
Writes <out>/events.csv: one row per set with bay, time, lat/lon, species counts, soak wind speed (mph) and direction."""
import sys, os, io, zipfile, json, time
import numpy as np, pandas as pd, requests
cache, out = sys.argv[1], sys.argv[2]
os.makedirs(cache, exist_ok=True); os.makedirs(out, exist_ok=True)
H = {"User-Agent": "bay-planner-research/1.0"}
LATIN = {"trout": "Cynoscion nebulosus", "redfish": "Sciaenops ocellatus", "drum": "Pogonias cromis",
         "flounder": "Paralichthys lethostigma", "sheepshead": "Archosargus probatocephalus"}
# Bays inside the app's regions, and the airport with long wind history nearest each.
WANT = {"Sabine": "BPT", "Galveston": "GLS", "Matagorda": "PSX", "San Antonio": "PSX"}
FALLBACK = {"PSX": "VCT", "BPT": "BPT", "GLS": "HOU"}
def get(url, **kw):
    for i in range(4):
        try:
            r = requests.get(url, headers=H, timeout=600, **kw); r.raise_for_status(); return r
        except Exception as e:
            print("retry", url[:120], e); time.sleep(5 * (i + 1))
    raise RuntimeError(url)
ds = get("https://api.gbif.org/v1/dataset/search?q=TPWD%20HARC%20Gill%20Net&limit=50").json()["results"]
sets = []
for d in ds:
    t = d["title"]
    if "Gill Net" not in t: continue
    bay = next((b for b in WANT if b in t), None)
    if not bay: print("skip (outside app area)", t); continue
    full = get(f"https://api.gbif.org/v1/dataset/{d['key']}").json()
    arc = next((e["url"] for e in full.get("endpoints", []) if e["type"] == "DWC_ARCHIVE"), None)
    print("dataset", t, arc); sets.append((bay, arc))
rows = []
for bay, arc in sets:
    p = f"{cache}/{bay.replace(' ', '_')}.zip"
    if not os.path.exists(p) or os.path.getsize(p) < 10000:
        r = get(arc); open(p, "wb").write(r.content)
    z = zipfile.ZipFile(p)
    ev = pd.read_csv(z.open("event.txt"), sep="\t", low_memory=False)
    mof = pd.read_csv(z.open("extendedmeasurementorfact.txt"), sep="\t", low_memory=False, usecols=["id", "occurrenceID", "measurementType", "measurementValue"])
    em = mof[mof.occurrenceID.isna()].pivot_table(index="id", columns="measurementType", values="measurementValue", aggfunc="first")
    oc = pd.read_csv(z.open("occurrence.txt"), sep="\t", low_memory=False, usecols=["eventID", "scientificName", "organismQuantity"])
    e = ev.set_index("eventID")[["eventDate", "decimalLatitude", "decimalLongitude", "waterBody"]].join(em)
    tot = pd.to_numeric(e["Total number of samples used to calculate relative abundance"], errors="coerce")
    df = pd.DataFrame({"bay": bay, "sub": e.waterBody.astype(str).str.replace(",", " "), "t": pd.to_datetime(e.eventDate, errors="coerce"), "lat": e.decimalLatitude, "lng": e.decimalLongitude,
                       "sal": pd.to_numeric(e.get("salinity"), errors="coerce"), "wind_obs": pd.to_numeric(e.get("wind speed"), errors="coerce"), "total": tot}, index=e.index)
    for k, name in LATIN.items():
        q = oc[oc.scientificName == name].groupby("eventID").organismQuantity.sum()
        df[k] = (q.reindex(df.index).fillna(0) * tot).round()
    print(bay, len(df), "sets", df.t.min(), df.t.max(), "hour mix", df.t.dt.hour.value_counts().sort_index().to_dict())
    rows.append(df)
ev = pd.concat(rows).dropna(subset=["t", "lat", "lng"])
# ---- ASOS wind (IEM), hourly-ish, UTC ----
def asos(st):
    p = f"{cache}/asos_{st}.csv"
    if os.path.exists(p) and os.path.getsize(p) > 100000: return pd.read_csv(p, parse_dates=["valid"])
    parts = []
    for y in range(1975, 2010, 5):
        u = (f"https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station={st}&data=sknt&data=drct&year1={y}&month1=1&day1=1"
             f"&year2={y + 5}&month2=1&day2=1&tz=Etc/UTC&format=onlycomma&latlon=no&missing=empty&trace=empty&direct=no&report_type=3&report_type=4")
        parts.append(pd.read_csv(io.StringIO(get(u).text)))
    w = pd.concat(parts); w["valid"] = pd.to_datetime(w.valid); w = w.dropna(subset=["sknt"])
    w.to_csv(p, index=False); return w
need = sorted(set(WANT[b] for b in ev.bay.unique()))
W = {}
for st in need:
    w = asos(st)
    yrs = w.valid.dt.year.value_counts().sort_index()
    print("ASOS", st, len(w), "rows; years with data", len(yrs), yrs.index.min(), yrs.index.max())
    fb = FALLBACK.get(st)
    if fb and fb != st:
        w2 = asos(fb); W[st + "+"] = w2.set_index("valid").sort_index()
    W[st] = w.set_index("valid").sort_index()
# Soak window: nets are set near sunset and pulled within 4 h after sunrise. eventDate before 14:00 local = pull time
# (window = previous 15 h); later = set time (next 15 h). Local = US Central (CST/CDT).
loc = ev.t.dt.tz_localize("America/Chicago", ambiguous="NaT", nonexistent="NaT").dt.tz_convert("UTC").dt.tz_localize(None)
ev["t_utc"] = loc
ev["w0"] = np.where(ev.t.dt.hour < 14, ev.t_utc - pd.Timedelta(hours=15), ev.t_utc)
ev["w1"] = np.where(ev.t.dt.hour < 14, ev.t_utc, ev.t_utc + pd.Timedelta(hours=15))
def soak(row):
    for key in (WANT[row.bay], WANT[row.bay] + "+"):
        w = W.get(key)
        if w is None or pd.isna(row.w0): continue
        s = w.loc[row.w0:row.w1]
        if len(s) < 6: continue
        spd = s.sknt.values * 1.15078
        d = np.radians(s.drct.fillna(0).values)
        u, v = (spd * np.sin(d)).sum(), (spd * np.cos(d)).sum()
        return pd.Series({"wind_mph": spd.mean(), "wind_from": (np.degrees(np.arctan2(u, v)) + 360) % 360,
                          "steady": np.hypot(u, v) / max(spd.sum(), 1e-9), "wind_n": len(s), "station": key})
    return pd.Series({"wind_mph": np.nan, "wind_from": np.nan, "steady": np.nan, "wind_n": 0, "station": None})
ev = ev.join(ev.apply(soak, axis=1))
print("sets with soak wind:", int(ev.wind_mph.notna().sum()), "of", len(ev))
ev.drop(columns=["w0", "w1"]).to_csv(f"{out}/events.csv")
