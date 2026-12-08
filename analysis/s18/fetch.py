"""Stage 2: download the four public sets into the cache (skip if present), then write schema + heads to out/inspect/."""
import sys, os, requests, zipfile, io, shutil
import pandas as pd
cache, out = sys.argv[1], sys.argv[2]
os.makedirs(f"{out}/inspect", exist_ok=True)
H = {"User-Agent": "bay-planner-research/1.0"}
SRC = {
 "gillnet.csv": "https://datadocs.bco-dmo.org/file/M77XPNZUkKEvWn/gill_net_data.csv",
 "bagseine.csv": "https://erddap.bco-dmo.org/erddap/tabledap/bcodmo_dataset_773137.csv",
 "harc_matagorda_gn.zip": "https://ipt-obis.gbif.us/archive.do?r=tpwd_harc_texasmatagordabay_gillnet_20150130",
 "harc_sanantonio_gn.zip": "https://ipt-obis.gbif.us/archive.do?r=tpwd_harc_texassanantoniobay_gillnet_20150202",
}
for name, url in SRC.items():
    p = f"{cache}/{name}"
    if os.path.exists(p) and os.path.getsize(p) > 10000 and open(p,'rb').read(2) != b'\x1f\x8b':
        print("cached", name, os.path.getsize(p)); continue
    for attempt in range(3):
        try:
            with requests.get(url, headers=H, timeout=900, stream=True) as r:
                r.raise_for_status(); r.raw.decode_content = True
                with open(p + ".part", "wb") as f: shutil.copyfileobj(r.raw, f, 1 << 20)
            os.replace(p + ".part", p); print("got", name, os.path.getsize(p)); break
        except Exception as e:
            print("fail", name, attempt, e)
rep = []
def show(label, df):
    rep.append(f"## {label}\nrows {len(df)}\n\n{df.dtypes.to_string()}\n\n{df.head(8).to_string()}\n")
    for c in df.columns:
        if df[c].dtype == object and df[c].nunique() < 80:
            rep.append(f"{c}: {df[c].value_counts().head(40).to_dict()}")
        elif df[c].dtype != object:
            rep.append(f"{c}: min {df[c].min()} max {df[c].max()} nan {df[c].isna().mean():.3f}")
    rep.append("")
for name in ["gillnet.csv", "bagseine.csv"]:
    p = f"{cache}/{name}"
    if not os.path.exists(p): continue
    skip = [1] if name == "bagseine.csv" else None
    df = pd.read_csv(p, skiprows=skip, low_memory=False)
    show(name, df)
    for c in df.columns:
        if "common" in c.lower(): rep.append(f"{name} species: " + str(df[c].value_counts().head(80).to_dict()))
for name in ["harc_matagorda_gn.zip", "harc_sanantonio_gn.zip"]:
    p = f"{cache}/{name}"
    if not os.path.exists(p): continue
    z = zipfile.ZipFile(p)
    rep.append(f"## {name} files: {[(i.filename, i.file_size) for i in z.infolist()]}")
    rep.append(z.read("meta.xml").decode()[:4000] if "meta.xml" in z.namelist() else "")
    for fn in z.namelist():
        if fn.endswith(".txt") or fn.endswith(".csv"):
            df = pd.read_csv(z.open(fn), sep="\t", nrows=200000, low_memory=False)
            show(f"{name}/{fn}", df)
            if "measurementType" in df.columns:
                rep.append("mof types: " + str(df["measurementType"].value_counts().to_dict()))
open(f"{out}/inspect/report.txt", "w").write("\n".join(rep)[:400000])
