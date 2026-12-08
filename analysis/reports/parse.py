"""Parse saved TPWD archive pages -> out/reports.csv (one row per water body + week, duplicates dropped per
PREREG A1), then join that week's ASOS weather (7-day 06-17 mean wind, front phase on the report date)."""
import glob, gzip, html, io, math, os, re
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
REGION = {'bolivar': 'galveston', 'east_galveston_bay': 'galveston', 'galveston_bay': 'galveston', 'texas_city': 'galveston',
          'trinity_bay': 'galveston', 'west_galveston_bay': 'galveston', 'freeport': 'galveston',
          'east_matagorda_bay': 'matagorda', 'west_matagorda_bay': 'matagorda', 'san_antonio_bay': 'matagorda',
          'sabine_lake': 'sabine', 'north_sabine': 'sabine', 'south_sabine': 'sabine'}
STATION = {'galveston': 'GLS', 'matagorda': 'PSX', 'sabine': 'BPT', 'freeport': 'LBX'}

rows = []
for f in sorted(glob.glob(f'{HERE}/out/raw/*.html')):
    lake = re.sub(r'_\d{4}\.html$', '', os.path.basename(f))
    t = open(f, encoding='utf-8', errors='replace').read()
    for m in re.finditer(r'<dt><span class="title">([^<]+)</dt>\s*<dd>(.*?)</dd>', t, re.S):
        text = html.unescape(re.sub(r'<[^>]+>', ' ', m.group(2)))
        text = re.sub(r'\s+', ' ', text).strip()
        if not text: continue
        a = re.search(r'Report(?:ed)? by ([^.,]+(?:,[^.]+)?)\.?\s*$', text)
        rows.append({'lake': lake, 'date': pd.to_datetime(m.group(1).strip(), errors='coerce'), 'text': text,
                     'author': a.group(1).strip() if a else f'unattributed:{lake}'})
df = pd.DataFrame(rows).dropna(subset=['date']).sort_values(['lake', 'date'])
n_all = len(df)
df['key'] = df.text.str.lower().str.replace(r'\s+', ' ', regex=True)
df = df.drop_duplicates(['lake', 'key']).drop(columns='key')
df['region'] = df.lake.map(REGION)
df['stn'] = [STATION['freeport'] if l == 'freeport' else STATION[r] for l, r in zip(df.lake, df.region)]
temp = df.text.str.extract(r'(\d{2})\s*degrees', expand=False)
df['waterF'] = pd.to_numeric(temp, errors='coerce').where(lambda x: (x >= 40) & (x <= 95))

def wx(stn):
    raw = gzip.open(f'{HERE}/out/wx/{stn}.csv.gz').read().decode()
    w = pd.read_csv(io.StringIO(raw), comment='#')
    w['t'] = pd.to_datetime(w.valid).dt.floor('h')
    w['mph'] = pd.to_numeric(w.sknt, errors='coerce') * 1.15078
    d = pd.to_numeric(w.drct, errors='coerce')
    w['u'] = w.mph * pd.Series([math.sin(math.radians(x)) if x == x else float('nan') for x in d])
    w['v'] = w.mph * pd.Series([math.cos(math.radians(x)) if x == x else float('nan') for x in d])
    w['airF'] = pd.to_numeric(w.tmpf, errors='coerce')
    h = w.groupby('t')[['mph', 'u', 'v', 'airF']].mean()
    h = h.reindex(pd.date_range(h.index.min(), h.index.max(), freq='h')).interpolate(limit=3)
    h['dir'] = [(math.degrees(math.atan2(u, v)) + 360) % 360 if u == u and v == v else float('nan') for u, v in zip(h.u, h.v)]
    return h

def fronts(h):
    """engine.js detectFronts: prior 6 h southerly, next 3 h northerly, next 3 h mean >=12 mph, 6 F+ drop within 12 h."""
    out, last = [], None
    dirs, mph, air = h['dir'].values, h.mph.values, h.airF.values
    def vmean(a):
        s = sum(math.sin(math.radians(x)) for x in a if x == x); c = sum(math.cos(math.radians(x)) for x in a if x == x)
        return (math.degrees(math.atan2(s, c)) + 360) % 360
    for i in range(6, len(h) - 12):
        if air[i - 1] != air[i - 1]: continue
        pd_, nd = vmean(dirs[i - 6:i]), vmean(dirs[i:i + 3])
        if not (90 <= pd_ <= 270 and (nd >= 290 or nd <= 70)): continue
        nw = [x for x in mph[i:i + 3] if x == x]
        if not nw or sum(nw) / len(nw) < 12: continue
        mn = min((x for x in air[i:i + 12] if x == x), default=float('nan'))
        if air[i - 1] - mn >= 6 and (last is None or i - last > 18):
            out.append(h.index[i]); last = i
    return pd.Series(out)

parts = []
for stn, g in df.groupby('stn'):
    h = wx(stn); fr = fronts(h)
    print(stn, 'hours', len(h), 'fronts', len(fr))
    day = h[(h.index.hour >= 6) & (h.index.hour <= 17)].mph
    g = g.copy()
    ref = g.date + pd.Timedelta(hours=12)
    g['wind7'] = [day[(day.index > r - pd.Timedelta(days=7)) & (day.index <= r)].mean() for r in ref]
    g['frontWeek'] = [((fr > r - pd.Timedelta(days=7)) & (fr <= r)).any() for r in ref]
    hs = []
    for r in ref:
        prev = fr[fr <= r]
        hs.append((r - prev.iloc[-1]).total_seconds() / 3600 if len(prev) else float('nan'))
    g['hoursSinceFront'] = hs
    g['phase'] = ['post' if x < 24 else 'warming' if x < 72 else 'stable' if x == x else None for x in hs]
    parts.append(g)
df = pd.concat(parts).sort_values(['lake', 'date'])
df.to_csv(f'{HERE}/out/reports.csv', index=False)
print(f'reports parsed {n_all}, after dedupe {len(df)}; with water temp {df.waterF.notna().sum()}; wind joined {df.wind7.notna().sum()}')
print(df.groupby('region').size().to_dict(), df.date.min().date(), df.date.max().date())
print('authors top 5:', df.author.value_counts().head(5).to_dict())
