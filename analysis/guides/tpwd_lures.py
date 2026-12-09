"""Lure/bait by species x water temp x season x clarity from the TPWD weekly report archive (analysis/reports/out/reports.csv)."""
import sys, collections, pandas as pd
sys.path.insert(0, '.')
from lures import lure_hits, clarity
d = pd.read_csv('../reports/out/reports.csv', parse_dates=['date'])
def band(x):
    if x != x: return 'no temp'
    return '<=55' if x <= 55 else '56-65' if x <= 65 else '66-75' if x <= 75 else '>75'
def season(m): return 'Dec-Feb' if m in (12, 1, 2) else 'Mar-May' if m in (3, 4, 5) else 'Jun-Aug' if m in (6, 7, 8) else 'Sep-Nov'
rows = []
for r in d.itertuples():
    cl = clarity(r.text)
    for s, t, cols, ws in lure_hits(r.text):
        rows.append(dict(species=s, type=t, colors=cols, w=ws, band=band(r.waterF), season=season(r.date.month), clarity=cl, region=r.region, year=r.date.year, lake=r.lake))
h = pd.DataFrame(rows)
print('reports', len(d), 'species-lure mentions', len(h))
out = ['# TPWD weekly reports 2001-2026: lure/bait mentions by species and conditions', '',
       f'{len(d)} reports (duplicates dropped), {len(h)} species x lure mentions in the same sentence. Shares are % of that species\' lure mentions in the group. "Mentions" = how often guides/reporters named it, not catch rate.', '']
def table(title, key):
    out.extend([f'## {title}', ''])
    for s in ['trout', 'reds', 'flounder', 'drum', 'sheepshead']:
        g = h[h.species == s]
        if g.empty: continue
        types = g.type.value_counts().index[:9]
        out.append(f'### {s}'); out.append('| group | n | ' + ' | '.join(types) + ' |'); out.append('|' + '---|' * (len(types) + 2))
        for k, gg in g.groupby(key):
            if len(gg) < 15: continue
            vc = gg.type.value_counts(normalize=True)
            out.append(f'| {k} | {len(gg)} | ' + ' | '.join(f'{100*vc.get(t,0):.0f}' for t in types) + ' |')
        out.append('')
table('By water temperature (F, from the report)', 'band')
table('By season', 'season')
table('By stated water clarity', 'clarity')
table('By region', 'region')
table('By era (lure fashions change)', h.year.map(lambda y: '2001-2008' if y <= 2008 else '2009-2016' if y <= 2016 else '2017-2026'))
out.extend(['## Colors named with artificial lures, by species and clarity (% of colored mentions)', ''])
art = h[~h.type.str.contains('live|dead|cut', regex=True)]
for s in ['trout', 'reds', 'flounder']:
    for cl in ['clear', 'muddy', 'unstated']:
        g = art[(art.species == s) & (art.clarity == cl)]
        c = collections.Counter(x for cs in g.colors for x in set(cs))
        n = sum(1 for cs in g.colors if cs)
        if n >= 10: out.append(f'- {s}, {cl} water (n={n}): ' + ', '.join(f'{k} {100*v/n:.0f}%' for k, v in c.most_common(8)))
    for b in ['<=55', '56-65', '66-75', '>75']:
        g = art[(art.species == s) & (art.band == b)]
        c = collections.Counter(x for cs in g.colors for x in set(cs)); n = sum(1 for cs in g.colors if cs)
        if n >= 10: out.append(f'- {s}, water {b} F (n={n}): ' + ', '.join(f'{k} {100*v/n:.0f}%' for k, v in c.most_common(8)))
out.extend(['', '## Jig weights named (all species)', ''])
w = collections.Counter(x for ws in h.w for x in ws); out.append(', '.join(f'{k} oz: {v}' for k, v in w.most_common()))
open('out/tpwd-lures.md', 'w').write('\n'.join(out) + '\n')
print('\n'.join(out)[:6000])
