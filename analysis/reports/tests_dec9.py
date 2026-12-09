"""Dec 9 follow-up tests (thread "Find more Texas coast data"): T2 post-front trout flats in cold water only;
T3 trout flat/deep mentions by water temp around the engine's 50 F cliff. Same tagging + verdict rules as analyze.py."""
import re, sys, os
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'analyze.py')).read()
exec(src.split("REG = {")[0])   # load data, tags, compare()
out = ['# Dec 9 follow-up tests on the TPWD report archive', '']
def row(name, a, b, col, hi):
    s = compare(a, b, col, hi)
    out.append(f"| {name} | {s['na']} | {s['nb']} | {s['pa']} | {s['pb']} | {s['ratio']} | {s['p']} | {s['drop_top']} | {s['capped']} | {s['verdict']} |")
hdr = '| test | n A | n B | share A | share B | ratio (pred dir) | p | drop top author | capped 30/author | verdict |\n|---|---|---|---|---|---|---|---|---|---|'
t = df[df.has_trout]
post = lambda d: d.hoursSinceFront < 72; stable = lambda d: d.hoursSinceFront >= 72
out += ['## T2: post-front (<72 h) vs stable, trout, cold water only', '', hdr]
for nm, d in [('water <=60 F (2019-26)', t[t.waterF <= 60]), ('Dec-Feb, all years', t[t.month.isin([12, 1, 2])]),
              ('Dec-Feb, Galveston', t[t.month.isin([12, 1, 2]) & (t.region == 'galveston')]), ('Dec-Feb, Matagorda', t[t.month.isin([12, 1, 2]) & (t.region == 'matagorda')])]:
    row(f'FLAT lower post, {nm}', d[post(d)], d[stable(d)], 'trout_FLAT', False)
    row(f'DEEP higher post, {nm}', d[post(d)], d[stable(d)], 'trout_DEEP', True)
out += ['', '## T3: trout FLAT / DEEP share of trout reports by water temp (the engine cuts flat edges at 50 F)', '',
        '| water F | region | n | FLAT share | DEEP share |', '|---|---|---|---|---|']
bins = [(40, 46), (47, 49), (50, 52), (53, 55), (56, 60), (61, 65)]
for reg in ['pooled', 'galveston', 'matagorda']:
    d0 = t if reg == 'pooled' else t[t.region == reg]
    for lo, hi in bins:
        d = d0[(d0.waterF >= lo) & (d0.waterF <= hi)]
        if len(d): out.append(f'| {lo}-{hi} | {reg} | {len(d)} | {d.trout_FLAT.mean():.2f} | {d.trout_DEEP.mean():.2f} |')
out += ['', '## T3b: <=49 F vs 50-55 F (pred: FLAT lower below 50 if the cliff is real)', '', hdr]
for reg in ['pooled', 'galveston', 'matagorda']:
    d = t if reg == 'pooled' else t[t.region == reg]
    row(f'FLAT lower <=49, {reg}', d[d.waterF <= 49], d[(d.waterF >= 50) & (d.waterF <= 55)], 'trout_FLAT', False)
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'tests-dec9.md'), 'w').write('\n'.join(out) + '\n')
print('\n'.join(out))
