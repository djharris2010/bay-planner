"""Turn cached pages into per-article features (no article text is written) and pooled tables.
Sentence-level co-occurrence of species x structure / tide / water level / time-of-day / front words,
water temps and depths stated, and recurring named places. Output: out/features.jsonl, out/tables.md"""
import os, re, json, glob, collections, statistics
from bs4 import BeautifulSoup
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lures import lure_hits, clarity
CACHE = '../../.cache/guides'
MONTHS = 'january february march april may june july august september october november december'.split()
SP = {'trout': r'\b(trout|specks?|speckled|sows?)\b', 'reds': r'\b(reds|redfish|red drum|bull reds?|slot reds?)\b',
      'flounder': r'\b(flounder|flatfish|flatties)\b', 'drum': r'\bblack drum|\bdrum\b', 'sheepshead': r'\bsheepshead\b'}
ST = {'shell_reef': r'\b(reefs?|shell|oyster)', 'mud': r'\bmud(dy)? (bottom|flats?)|\bsoft (bottom|mud)|\bmud\b',
      'grass': r'\b(grass|seagrass|shoal grass)', 'drain_bayou': r'\b(drains?|bayou|bayous|bayou mouths?|creek mouths?)\b',
      'gut': r'\bguts?\b|\bsloughs?\b|\bcuts?\b', 'channel_icw': r'\b(channel|intracoastal|icw|giww|ship channel|boat lanes?)\b',
      'flat_shore': r'\b(flats?|shorelines?|shallows|knee-deep|waist-deep)\b', 'jetty_pass': r'\b(jett(y|ies)|pass|surf|beachfront|rocks)\b',
      'marsh': r'\bmarsh', 'deep_hole': r'\b(deep holes?|deeper water|deep water|holes?)\b', 'river': r'\b(river|rivers)\b',
      'back_lake': r'\b(back lakes?|backwater|back bays?|coves?)\b', 'birds_slick': r'\b(birds|slicks?|gulls)\b',
      'mullet': r'\bmullet\b', 'shrimp': r'\bshrimp\b', 'shad': r'\bshad|menhaden|pogies\b'}
CO = {'low_water': r'\blow (water|tides?)\b|\bblown out|\bblowout|\bwater (was|is) (way )?out\b|below normal|minus tides?',
      'high_water': r'\bhigh (water|tides?)\b|above normal|\bflooded', 'falling': r'\b(falling|outgoing|ebb(ing)?|dropping) tides?\b|\btide (falls|drops|goes out)',
      'rising': r'\b(rising|incoming|flood(ing)?) tides?\b|\btide (rises|comes in)', 'front': r'\b(cold )?fronts?\b|\bnorthers?\b',
      'after_front': r'\b(after|behind|following|post)[- ](the |a )?(cold )?front|\bday (two|three|2|3) after',
      'before_front': r'\b(before|ahead of|prior to|pre)[- ](the |a )?(cold )?front', 'warming': r'\bwarm(ing)? (trend|up|spell)|\bwarms? up\b',
      'morning': r'\b(dawn|first light|early morning|sunrise|mornings?)\b', 'afternoon': r'\b(afternoons?|midday|late in the day|evening)\b',
      'wind_shelter': r'\b(protected|sheltered|lee|out of the wind)\b', 'wind_blown': r'\b(windward|wind-blown|windblown|downwind|wind blowing (into|onto))',
      'clear': r'\b(clear|clean) water\b', 'muddy': r'\b(muddy|off-colou?red|dirty|stained|sandy green) water\b'}
PLACE = re.compile(r"\b((?:[A-Z][a-z'’]+\s){1,3}(?:Reef|Reefs|Bayou|Lake|Cut|Pass|Island|Point|Flats?|Cove|Shoals?|Jett(?:y|ies)|Channel|Hole|Bay|Marsh|Slough|Lump|Rocks))\b")
TEMP = re.compile(r'\b([3-9]\d)\s*(?:°|º|degrees?|-degree)', re.I)
DEPTH = re.compile(r'\b(\d{1,2})(?:\s*(?:to|-|–)\s*(\d{1,2}))?\s*(?:feet|foot|ft\b)', re.I)
def comp(d): return {k: re.compile(v, re.I) for k, v in d.items()}
SP, ST, CO = comp(SP), comp(ST), comp(CO)
def body_text(html):
    soup = BeautifulSoup(html, 'html.parser')
    for t in soup(['script', 'style', 'nav', 'header', 'footer', 'form']): t.decompose()
    best, bn = None, 0
    for el in soup.find_all(['article', 'div', 'section']):
        ps = el.find_all('p', recursive=False)
        n = sum(len(p.get_text()) for p in ps)
        if n > bn: best, bn = el, n
    if not best: return ''
    return '\n'.join(p.get_text(' ', strip=True) for p in best.find_all('p'))
def sents(t): return [x for x in re.split(r'(?<=[.!?])\s+', t) if len(x) > 20]
def feats(text, meta):
    f = dict(meta); f['chars'] = len(text); f['temps'] = []; f['co'] = collections.Counter(); f['depths'] = []; f['places'] = collections.Counter()
    for se in sents(text):
        sp = [k for k, r in SP.items() if r.search(se)]
        st = [k for k, r in ST.items() if r.search(se)]
        co = [k for k, r in CO.items() if r.search(se)]
        if re.search(r'water', se, re.I): f['temps'] += [int(x) for x in TEMP.findall(se)]
        for a, b in DEPTH.findall(se):
            lo, hi = int(a), int(b or a)
            if hi <= 30 and sp: f['depths'] += [[s_, lo, hi, st] for s_ in sp]
        for s_ in sp:
            f['co'][f'{s_}|any'] += 1
            for k in st + co: f['co'][f'{s_}|{k}'] += 1
        for k in co:
            for x in st: f['co'][f'*{k}|{x}'] += 1
        for p in PLACE.findall(se): f['places'][p.strip()] += 1
    f['lures'] = lure_hits(text); f['clarity'] = clarity(text)
    f['co'] = dict(f['co']); f['places'] = dict(f['places'])
    return f
os.makedirs('out', exist_ok=True)
rows = []
for path in sorted(glob.glob(CACHE + '/tsf/*.html')):
    slug = os.path.basename(path)[:-5]
    t = body_text(open(path, encoding='utf-8', errors='replace').read())
    if len(t) < 300: continue
    m = re.search(r'(' + '|'.join(MONTHS) + r')_(\d{4})', slug)
    col = slug.split('_')[1] if slug.startswith('guides_') else 'reports_forecasts'
    parts = slug.split('_')
    meta = {'src': 'tsf', 'slug': slug, 'month': MONTHS.index(m.group(1)) + 1 if m else 0, 'year': int(m.group(2)) if m else 0}
    rows.append(feats(t, meta))
bp = CACHE + '/bol/all.json'
if os.path.exists(bp):
    for p in json.load(open(bp)):
        t = BeautifulSoup(p['html'] or '', 'html.parser').get_text(' ', strip=True)
        d = p['date'] or ''
        rows.append(feats(t, {'src': 'bolivar', 'slug': p['link'], 'month': int(d[5:7] or 0), 'year': int(d[:4] or 0)}))
with open('out/features.jsonl', 'w') as fo:
    for r in rows: fo.write(json.dumps(r) + '\n')
# pooled tables
def band(r):
    t = [x for x in r['temps'] if 38 <= x <= 95]
    if not t: return 'no temp'
    m = statistics.median(t)
    return '<=50' if m <= 50 else '51-58' if m <= 58 else '59-65' if m <= 65 else '66-75' if m <= 75 else '>75'
season = lambda m: 'winter Dec-Feb' if m in (12, 1, 2) else 'spring Mar-May' if m in (3, 4, 5) else 'summer Jun-Aug' if m in (6, 7, 8) else 'fall Sep-Nov' if m else 'unknown'
out = ['# Guide column features (derived counts only; no article text)', '',
       f"Articles: {len(rows)} (tsf {sum(r['src']=='tsf' for r in rows)}, bolivar {sum(r['src']=='bolivar' for r in rows)}); with water temp {sum(bool(r['temps']) for r in rows)}", '']
cols = collections.Counter(r['slug'].split('_')[1] if r['src'] == 'tsf' and r['slug'].startswith('guides_') else r['src'] for r in rows)
out += ['## Articles per column', ''] + [f'- {k}: {v}' for k, v in cols.most_common(60)] + ['']
for grp_name, key in (('season', lambda r: season(r['month'])), ('water temp band (article median)', band)):
    for s_ in ['trout', 'reds', 'flounder', 'drum', 'sheepshead']:
        g = collections.defaultdict(collections.Counter); arts = collections.Counter()
        for r in rows:
            k = key(r)
            if r['co'].get(f'{s_}|any'): arts[k] += 1
            for kk, v in r['co'].items():
                if kk.startswith(s_ + '|'): g[k][kk.split('|')[1]] += 1   # sentences
        cats = list(ST) + list(CO)
        out += [f'## {s_}: share of {s_} sentences mentioning X, by {grp_name}', '', '| group | articles | sentences | ' + ' | '.join(cats) + ' |', '|' + '---|' * (len(cats) + 3)]
        for k in sorted(g):
            n = g[k]['any'] or 1
            out.append(f'| {k} | {arts[k]} | {g[k]["any"]} | ' + ' | '.join(f'{100*g[k][c]/n:.0f}' for c in cats) + ' |')
        out.append('')
    # depths by species and band/season
for grp_name, key in (('season', lambda r: season(r['month'])), ('water temp band', band)):
    out += [f'## Depths stated in species sentences (ft, midpoint) by {grp_name}', '', '| species | group | n | median | p25 | p75 |', '|---|---|---|---|---|---|']
    acc = collections.defaultdict(list)
    for r in rows:
        for s_, lo, hi, st in r['depths']: acc[(s_, key(r))].append((lo + hi) / 2)
    for (s_, k), v in sorted(acc.items()):
        if len(v) >= 5:
            q = statistics.quantiles(v, n=4) if len(v) > 3 else [0, 0, 0]
            out.append(f'| {s_} | {k} | {len(v)} | {statistics.median(v):.1f} | {q[0]:.1f} | {q[2]:.1f} |')
    out.append('')
# condition x structure (all species), winter vs all
for nm, flt in (('all months', lambda r: True), ('Dec-Feb', lambda r: r['month'] in (12, 1, 2))):
    g = collections.defaultdict(collections.Counter)
    for r in rows:
        if not flt(r): continue
        for kk, v in r['co'].items():
            if kk.startswith('*'):
                a, b = kk[1:].split('|'); g[a][b] += v
    out += [f'## Condition word x structure word, same sentence, {nm} (sentence counts)', '', '| condition | ' + ' | '.join(ST) + ' |', '|' + '---|' * (len(ST) + 1)]
    for a in CO: out.append(f'| {a} | ' + ' | '.join(str(g[a][b]) for b in ST) + ' |')
    out.append('')
pl = collections.Counter(); plw = collections.Counter(); arts_with = collections.Counter()
for r in rows:
    for p, v in r['places'].items():
        pl[p] += v; arts_with[p] += 1
        if r['month'] in (11, 12, 1, 2, 3): plw[p] += 1
out += ['## Named places (articles mentioning; Nov-Mar articles)', ''] + [f'- {p}: {arts_with[p]} ({plw[p]})' for p, _ in arts_with.most_common(150)]
open('out/tables.md', 'w').write('\n'.join(out) + '\n')
print('rows', len(rows))
# lure tables (TSFMag + Bolivar)
L = ['# Guide columns: lure/bait mentions by species (same sentence), counts', '']
for grp_name, key in (('season', lambda r: season(r['month'])), ('water temp band', band), ('clarity stated', lambda r: r.get('clarity', 'unstated'))):
    L.append(f'## by {grp_name}')
    for s_ in ['trout', 'reds', 'flounder', 'drum', 'sheepshead']:
        g = collections.defaultdict(collections.Counter); cl = collections.defaultdict(collections.Counter)
        for r in rows:
            for sp, ty, cols, ws in r.get('lures', []):
                if sp != s_: continue
                g[key(r)][ty] += 1
                if 'live' not in ty and 'dead' not in ty and 'cut' not in ty: cl[key(r)].update(set(cols))
        for k in sorted(g):
            n = sum(g[k].values())
            if n < 8: continue
            L.append(f'- {s_} | {k} | n={n}: ' + ', '.join(f'{t} {100*v/n:.0f}%' for t, v in g[k].most_common(7)) + ' || colors: ' + ', '.join(f'{c} {v}' for c, v in cl[k].most_common(6)))
    L.append('')
open('out/lures.md', 'w').write('\n'.join(L) + '\n')
print('lure table written')
