"""Run the pre-registered tests (PREREG.md) on out/reports.csv -> out/results.md + out/results.json."""
import json, os, re
import pandas as pd
from scipy.stats import fisher_exact
from tag import SPECIES, TERMS, sentences, has, depths

HERE = os.path.dirname(os.path.abspath(__file__))
df = pd.read_csv(f'{HERE}/out/reports.csv', parse_dates=['date'])
df['month'] = df.date.dt.month

def sp_text(text, sp):
    return ' '.join(s for s in sentences(text) if has(SPECIES[sp], s))
for sp in SPECIES:
    df[f'{sp}_txt'] = df.text.map(lambda t, sp=sp: sp_text(t, sp))
    df[f'has_{sp}'] = df[f'{sp}_txt'].str.len() > 0

def flag(col, term):
    return df[col].map(lambda t: has(TERMS[term], t) if isinstance(t, str) and t else False)

def cap(d, n=30, seed=1):
    return d.groupby('author', group_keys=False).apply(lambda g: g.sample(min(len(g), n), random_state=seed))

def compare(a, b, f, pred_higher_in_a=True):
    """a, b: frames; f: bool column. Returns stats + verdict per PREREG."""
    def stat(a, b):
        ka, kb = int(a[f].sum()), int(b[f].sum())
        na, nb = len(a), len(b)
        pa, pb = (ka / na if na else float('nan')), (kb / nb if nb else float('nan'))
        if not na or not nb: return dict(na=na, nb=nb, pa=pa, pb=pb, ratio=float('nan'), p=1.0)
        ratio = (pa / pb if pb else float('inf')) if pred_higher_in_a else (pb / pa if pa else float('inf'))
        p = fisher_exact([[ka, na - ka], [kb, nb - kb]])[1]
        return dict(na=na, nb=nb, pa=round(pa, 3), pb=round(pb, 3), ratio=round(ratio, 2), p=float(f'{p:.2g}'))
    s = stat(a, b)
    both = pd.concat([a, b]); top = both.author.value_counts().index[0]
    s_lo = stat(a[a.author != top], b[b.author != top])
    s_cap = stat(cap(a), cap(b))
    s['drop_top'] = s_lo['ratio']; s['capped'] = s_cap['ratio']; s['top_author'] = top
    if s['na'] < 30 or s['nb'] < 30: v = 'NO SIGNAL (n<30)'
    elif s['ratio'] >= 1.3 and s['p'] < 0.05 and s_lo['ratio'] >= 1.15 and s_cap['ratio'] >= 1.15: v = 'SUPPORTS'
    elif s['ratio'] > 0 and 1 / s['ratio'] >= 1.3 and s['p'] < 0.05 and s_lo['ratio'] and 1 / s_lo['ratio'] >= 1.15 and s_cap['ratio'] and 1 / s_cap['ratio'] >= 1.15: v = 'CONTRADICTS'
    else: v = 'NO SIGNAL'
    s['verdict'] = v
    return s

for t in TERMS:
    for sp in SPECIES:
        df[f'{sp}_{t}'] = flag(f'{sp}_txt', t)
    df[f'all_{t}'] = flag('text', t)

REG = {'pooled': df, **{r: g for r, g in df.groupby('region')}}
results = []
def run(hid, desc, a_sel, b_sel, col, higher_a=True, base=None):
    for r, d in REG.items():
        d = d if base is None else d[base(d)]
        s = compare(d[a_sel(d)], d[b_sel(d)], col, higher_a)
        results.append(dict(h=hid, test=desc, region=r, **s))

cold = lambda d: d.waterF <= 55
warm = lambda d: d.waterF >= 70
run('H1a', 'Trout DEEP: <=55F vs >=70F (pred higher cold)', cold, warm, 'trout_DEEP', True, lambda d: d.has_trout)
run('H1b', 'Trout FLAT: <=55F vs >=70F (pred lower cold)', cold, warm, 'trout_FLAT', False, lambda d: d.has_trout)
run('H3a', 'Redfish DRAIN: <=55F vs >=70F (pred higher cold)', cold, warm, 'redfish_DRAIN', True, lambda d: d.has_redfish)
run('H3b', 'Redfish FLAT: <=55F vs >=70F (pred lower cold)', cold, warm, 'redfish_FLAT', False, lambda d: d.has_redfish)
post = lambda d: d.hoursSinceFront < 72
stable = lambda d: d.hoursSinceFront >= 72
run('H4a', 'Trout DEEP: front <72 h vs stable (pred higher post)', post, stable, 'trout_DEEP', True, lambda d: d.has_trout)
run('H4b', 'Trout FLAT: front <72 h vs stable (pred lower post)', post, stable, 'trout_FLAT', False, lambda d: d.has_trout)
fw, nfw = (lambda d: d.frontWeek), (lambda d: ~d.frontWeek)
run('H4c', 'Trout DEEP: front in prior 7 d vs none (pred higher)', fw, nfw, 'trout_DEEP', True, lambda d: d.has_trout)
run('H4d', 'Trout FLAT: front in prior 7 d vs none (pred lower)', fw, nfw, 'trout_FLAT', False, lambda d: d.has_trout)
run('H5', 'PROTECTED terms: 7-d wind >=15 vs 8-12 mph (pred higher windy)', lambda d: d.wind7 >= 15, lambda d: (d.wind7 >= 8) & (d.wind7 <= 12), 'all_PROTECTED', True)
mo = lambda *m: (lambda d: d.month.isin(m))
run('H6', 'Flounder PASS: Oct-Dec vs May-Aug (pred higher fall)', mo(10, 11, 12), mo(5, 6, 7, 8), 'flounder_PASS', True, lambda d: d.has_flounder)
run('H7', 'Sheepshead named: Feb-Apr vs rest (pred higher)', mo(2, 3, 4), lambda d: ~d.month.isin([2, 3, 4]), 'has_sheepshead', True)
run('H8', 'Redfish + jetty/pass/surf: Aug-Nov vs rest (pred higher)', mo(8, 9, 10, 11), lambda d: ~d.month.isin([8, 9, 10, 11]), 'redfish_SURF', True)
run('H9', 'Trout SHELL: Dec-Feb vs Jun-Aug (pred higher winter)', mo(12, 1, 2), mo(6, 7, 8), 'trout_SHELL', True, lambda d: d.has_trout)
run('H10', 'Drum named: Feb-Mar vs rest (pred higher)', mo(2, 3), lambda d: ~d.month.isin([2, 3]), 'has_drum', True)

# H2 depth by water-temp band vs engine trout depthTargets ([[50,6.5],[58,5.5],[65,5.0],[999,4.0]])
eng = lambda f: 6.5 if f <= 50 else 5.5 if f <= 58 else 5.0 if f <= 65 else 4.0
dep = []
for _, r in df[df.has_trout & df.waterF.notna()].iterrows():
    for x in depths(r.trout_txt): dep.append(dict(region=r.region, waterF=r.waterF, ft=x, author=r.author))
dep = pd.DataFrame(dep)
h2 = []
bands = [('<55', 0, 54.9), ('55-64', 55, 64.9), ('65-74', 65, 74.9), ('75+', 75, 99)]
for name, lo, hi in bands:
    d = dep[(dep.waterF >= lo) & (dep.waterF <= hi)]
    if len(d):
        tgt = d.waterF.map(eng).median()
        h2.append(dict(band=name, n=len(d), authors=d.author.nunique(), median_ft=d.ft.median(), engine_ft=tgt,
                       within_1_5=abs(d.ft.median() - tgt) <= 1.5))

# Descriptive fish-the-wind: windward vs protected mention share by wind band
wd = []
for name, lo, hi in [('<8', 0, 7.99), ('8-12', 8, 12), ('12-15', 12.01, 14.99), ('15-20', 15, 20), ('20+', 20.01, 99)]:
    d = df[(df.wind7 >= lo) & (df.wind7 <= hi)]
    wd.append(dict(band=name, n=len(d), windward=round(d.all_WINDWARD.mean(), 3), protected=round(d.all_PROTECTED.mean(), 3)))

R = pd.DataFrame(results)
with open(f'{HERE}/out/results.md', 'w') as f:
    f.write(f'# TPWD report archive vs engine rules\n\n{len(df)} unique reports {df.date.min().date()} to {df.date.max().date()}; '
            f'{df.waterF.notna().sum()} with water temp; regions {df.region.value_counts().to_dict()}\n\n')
    f.write(R[['h', 'test', 'region', 'na', 'nb', 'pa', 'pb', 'ratio', 'p', 'drop_top', 'capped', 'verdict']].to_markdown(index=False))
    f.write('\n\n## H2 trout depth vs engine target\n\n' + pd.DataFrame(h2).to_markdown(index=False))
    f.write('\n\n## Wind band: share of reports naming windward vs protected water\n\n' + pd.DataFrame(wd).to_markdown(index=False) + '\n')
json.dump(dict(tests=results, h2=h2, wind=wd), open(f'{HERE}/out/results.json', 'w'), indent=1, default=str)
print(open(f'{HERE}/out/results.md').read())
