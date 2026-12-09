"""Dec 9 water-level test (thread "Find more Texas coast data"). Written before seeing any result.
Pull CO-OPS hourly observed water level + predictions (MLLW, ft) per region gauge, 2001-2026.
For each report: mean observed level and mean observed-minus-predicted over the 7 days before the report date.
Predictions (guide pattern, ~8 voices): in the LOWEST third of 7-day level (per region, per month-of-year to strip the
seasonal cycle? no: guides talk about real water, so raw level) vs the HIGHEST third:
  W1 trout/reds DEEP (guts, channels, holes) higher; W2 trout/reds DRAIN (bayous, drains, back lakes, cuts) higher;
  W3 trout/reds SHELL higher; W4 trout/reds FLAT lower. Same for the offset alone (W*o). Verdict rules = analyze.py."""
import os, io, time, json, requests, pandas as pd
HERE = os.path.dirname(os.path.abspath(__file__))
src = open(f'{HERE}/analyze.py').read(); exec(src.split("REG = {")[0])
GAUGE = {'galveston': '8771450', 'matagorda': '8773701', 'sabine': '8770570'}
os.makedirs(f'{HERE}/out/wl', exist_ok=True)
API = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter'
def pull(st, product, y):
    p = f'{HERE}/out/wl/{st}_{product}_{y}.csv'
    if os.path.exists(p) and os.path.getsize(p) > 100: return pd.read_csv(p)
    q = dict(station=st, product=product, begin_date=f'{y}0101', end_date=f'{y}1231', datum='MLLW', units='english',
             time_zone='lst', format='csv', application='bay-planner-research')
    if product == 'predictions': q['interval'] = 'h'
    for i in range(3):
        try:
            r = requests.get(API, params=q, timeout=120)
            if r.ok and 'Date' in r.text[:50]:
                open(p, 'w').write(r.text); time.sleep(0.5); return pd.read_csv(io.StringIO(r.text))
            print('bad', st, product, y, r.text[:120])
        except Exception as e: print('ERR', e)
        time.sleep(3)
    return None
daily = {}
for reg, st in GAUGE.items():
    obs, pre = [], []
    for y in range(2000, 2027):
        o = pull(st, 'hourly_height', y); p = pull(st, 'predictions', y)
        if o is not None: obs.append(o)
        if p is not None: pre.append(p)
    if not obs or not pre: print('no data', reg); continue
    o = pd.concat(obs); p = pd.concat(pre)
    o.columns = [c.strip() for c in o.columns]; p.columns = [c.strip() for c in p.columns]
    o['t'] = pd.to_datetime(o['Date Time'], errors='coerce').dt.floor('h'); p['t'] = pd.to_datetime(p['Date Time'], errors='coerce').dt.floor('h')
    o['Water Level'] = pd.to_numeric(o['Water Level'], errors='coerce'); p['Prediction'] = pd.to_numeric(p['Prediction'], errors='coerce')
    o = o.dropna(subset=['t', 'Water Level']); p = p.dropna(subset=['t', 'Prediction'])
    m = o[['t', 'Water Level']].merge(p[['t', 'Prediction']], on='t')
    m['off'] = m['Water Level'] - m['Prediction']
    d = m.set_index('t').resample('D')[['Water Level', 'off']].mean()
    daily[reg] = d.rolling(7, min_periods=4).mean()
    print(reg, st, len(m), 'hours')
lv, of = [], []
for r in df.itertuples():
    d = daily.get(r.region)
    k = r.date.normalize() - pd.Timedelta(days=1)
    if d is None or k not in d.index: lv.append(float('nan')); of.append(float('nan')); continue
    lv.append(d.loc[k, 'Water Level']); of.append(d.loc[k, 'off'])
df['wl7'] = lv; df['off7'] = of
out = ['# Water-level test (Dec 9) on the TPWD report archive', '', f"reports with a 7-day level: {df.wl7.notna().sum()} of {len(df)}", '']
hdr = '| test | n low | n high | share low | share high | ratio (pred dir) | p | drop top author | capped | verdict |\n|---|---|---|---|---|---|---|---|---|---|'
for var, nm in (('wl7', 'observed level (MLLW)'), ('off7', 'observed minus predicted')):
    out += [f'## Lowest vs highest third of 7-day {nm}, by region', '', hdr]
    for reg in ['galveston', 'matagorda', 'sabine']:
        d = df[(df.region == reg) & df[var].notna()]
        if len(d) < 60: continue
        lo, hi = d[var].quantile([1/3, 2/3])
        out.append(f'| {reg}: third cut points {lo:.2f} / {hi:.2f} ft | | | | | | | | | |')
        for sp in ['trout', 'redfish']:
            dd = d[d[f'has_{sp}']]
            for term, higher in (('DEEP', True), ('DRAIN', True), ('SHELL', True), ('FLAT', False)):
                s = compare(dd[dd[var] <= lo], dd[dd[var] >= hi], f'{sp}_{term}', higher)
                out.append(f"| {sp} {term} {'higher' if higher else 'lower'} in low water | {s['na']} | {s['nb']} | {s['pa']} | {s['pb']} | {s['ratio']} | {s['p']} | {s['drop_top']} | {s['capped']} | {s['verdict']} |")
    out.append('')
open(f'{HERE}/out/wl-test.md', 'w').write('\n'.join(out) + '\n'); print('\n'.join(out))
# Season control: thirds computed within each calendar month (per region), so low/high water is relative to that month.
out = ['', '## Season-controlled: lowest vs highest third WITHIN each calendar month, by region', '', hdr]
for var in ('wl7', 'off7'):
    for reg in ['galveston', 'matagorda', 'sabine']:
        d = df[(df.region == reg) & df[var].notna()].copy()
        if len(d) < 60: continue
        q = d.groupby('month')[var].transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False))
        out.append(f'| {reg}, {var} (within-month thirds) | | | | | | | | | |')
        for sp in ['trout', 'redfish']:
            dd = d[d[f'has_{sp}']]; qq = q[dd.index]
            for term, higher in (('DEEP', True), ('DRAIN', True), ('SHELL', True), ('FLAT', False)):
                s = compare(dd[qq == 0], dd[qq == 2], f'{sp}_{term}', higher)
                out.append(f"| {sp} {term} {'higher' if higher else 'lower'} in low water | {s['na']} | {s['nb']} | {s['pa']} | {s['pb']} | {s['ratio']} | {s['p']} | {s['drop_top']} | {s['capped']} | {s['verdict']} |")
open(f'{HERE}/out/wl-test.md', 'a').write('\n'.join(out) + '\n'); print('\n'.join(out))
# Fable fix (Dec 9 00:20): thirds within region x YEAR (removes era: report wording grew over time), plus an
# any-location control row and DRAIN split into drain/bayou/creek vs marsh/back lake/cut.
import re as _re
df['year'] = df.date.dt.year
LOC = {'ANYLOC': r'\bflats?\b|\bshallow|\bshorelines?\b|\bwad|\bdeep|\bchannels?\b|\bguts?\b|\bholes?\b|\breefs?\b|\bshell\b|\bdrains?\b|\bbayous?\b|\bmarsh|\bback lakes?\b|\bcuts?\b|\bcreeks?\b|\bjett|\bpass(es)?\b|\bsurf\b|\bcoves?\b',
       'DRAINONLY': r'\bdrains?\b|\bbayous?\b|\bcreeks?\b|\bbayou mouths?\b', 'MARSHLAKE': r'\bmarsh(es)?\b|\bback lakes?\b|\bback bays?\b|\bcoves?\b'}
for sp in ['trout', 'redfish']:
    for k, rx in LOC.items():
        df[f'{sp}_{k}'] = df[f'{sp}_txt'].map(lambda t, rx=rx: bool(_re.search(rx, t, _re.I)) if isinstance(t, str) and t else False)
out = ['', '## Era-controlled: thirds within each region x year', '', hdr]
for var in ('wl7', 'off7'):
    for reg in ['galveston', 'matagorda', 'sabine']:
        d = df[(df.region == reg) & df[var].notna()].copy()
        if len(d) < 60: continue
        q = d.groupby('year')[var].transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False) if len(x) >= 6 else pd.Series(1, index=x.index))
        out.append(f'| {reg}, {var} (within-year thirds) | | | | | | | | | |')
        for sp in ['trout', 'redfish']:
            dd = d[d[f'has_{sp}']]; qq = q[dd.index]
            for term, higher in (('ANYLOC', True), ('DEEP', True), ('DRAINONLY', True), ('MARSHLAKE', False), ('SHELL', True), ('FLAT', False)):
                s = compare(dd[qq == 0], dd[qq == 2], f'{sp}_{term}', higher)
                out.append(f"| {sp} {term} {'higher' if higher else 'lower'} in low water | {s['na']} | {s['nb']} | {s['pa']} | {s['pb']} | {s['ratio']} | {s['p']} | {s['drop_top']} | {s['capped']} | {s['verdict']} |")
open(f'{HERE}/out/wl-test.md', 'a').write('\n'.join(out) + '\n'); print('\n'.join(out))
# Season AND era controlled: level anomaly vs that region's mean for the calendar month (all years), thirds within region x year.
df['wl7a'] = df.wl7 - df.groupby(['region', 'month']).wl7.transform('mean')
out = ['', '## Season + era controlled: monthly level anomaly, thirds within region x year', '', hdr]
for reg in ['galveston', 'matagorda', 'sabine']:
    d = df[(df.region == reg) & df.wl7a.notna()].copy()
    q = d.groupby('year').wl7a.transform(lambda x: pd.qcut(x.rank(method='first'), 3, labels=False) if len(x) >= 6 else pd.Series(1, index=x.index))
    out.append(f'| {reg}, wl7 anomaly | | | | | | | | | |')
    for sp in ['trout', 'redfish']:
        dd = d[d[f'has_{sp}']]; qq = q[dd.index]
        for term, higher in (('ANYLOC', True), ('DEEP', True), ('DRAINONLY', True), ('MARSHLAKE', False), ('SHELL', True), ('FLAT', False)):
            s = compare(dd[qq == 0], dd[qq == 2], f'{sp}_{term}', higher)
            out.append(f"| {sp} {term} {'higher' if higher else 'lower'} in low water | {s['na']} | {s['nb']} | {s['pa']} | {s['pb']} | {s['ratio']} | {s['p']} | {s['drop_top']} | {s['capped']} | {s['verdict']} |")
open(f'{HERE}/out/wl-test.md', 'a').write('\n'.join(out) + '\n'); print('\n'.join(out))
