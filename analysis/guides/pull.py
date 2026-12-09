"""Research scrape (thread "Find more Texas coast data", Dec 9 2026). Pulls free guide columns from
texassaltwaterfishingmagazine.com (/guides/, via sitemap) and the Bolivar Peninsula weekly East Bay report
(WordPress REST). Honors robots.txt, 1 request at a time, ~1.5 s apart, stops at a time budget.
Raw HTML stays in the runner cache; only derived features (no article text) are committed. See extract.py."""
import os, re, sys, time, json, gzip, urllib.robotparser, requests, xml.etree.ElementTree as ET
UA = 'bay-planner-research (github.com/djharris2010/bay-planner)'
CACHE = '../../.cache/guides'; os.makedirs(CACHE + '/tsf', exist_ok=True); os.makedirs(CACHE + '/bol', exist_ok=True)
os.makedirs('out', exist_ok=True)
BUDGET = float(os.environ.get('BUDGET_MIN', '38')) * 60; T0 = time.time()
s = requests.Session(); s.headers.update({'User-Agent': UA})
log = open('out/pull-log.txt', 'w')
def L(*a): log.write(' '.join(map(str, a)) + '\n'); log.flush(); print(*a)
robots = {}
def allowed(url):
    host = re.match(r'https?://[^/]+', url).group(0)
    if host not in robots:
        rp = urllib.robotparser.RobotFileParser(); 
        try:
            r = s.get(host + '/robots.txt', timeout=30); rp.parse(r.text.splitlines()) if r.status_code == 200 else rp.parse([])
            L('robots', host, r.status_code, len(r.text))
        except Exception as e:
            L('robots ERR', host, e); rp.parse([])
        robots[host] = rp
    return robots[host].can_fetch(UA, url)
def get(url, path=None, delay=1.5):
    if path and os.path.exists(path) and os.path.getsize(path) > 0:
        return open(path, 'rb').read()
    if not allowed(url): L('DISALLOWED', url); return b''
    for i in range(3):
        try:
            r = s.get(url, timeout=60)
            time.sleep(delay)
            if r.status_code == 200:
                if path: open(path, 'wb').write(r.content)
                return r.content
            L(r.status_code, url)
            if r.status_code in (403, 404, 410, 451): return b''
        except Exception as e:
            L('ERR', e, url)
        time.sleep(5 * (i + 1))
    return b''
def locs(xml):
    try: root = ET.fromstring(xml)
    except Exception as e: L('xml ERR', e); return [], []
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    maps = [e.text.strip() for e in root.iter(ns + 'sitemap') for e in e.iter(ns + 'loc')]
    urls = [e.text.strip() for e in root.iter(ns + 'url') for e in e.iter(ns + 'loc')]
    return maps, urls
# --- TSFMag: collect article URLs from sitemap(s)
SITE = 'https://www.texassaltwaterfishingmagazine.com'
todo, seen, urls = [SITE + '/sitemap.xml'], set(), []
while todo and len(seen) < 60:
    u = todo.pop(0)
    if u in seen: continue
    seen.add(u)
    x = get(u, delay=1.0)
    if x[:2] == b'\x1f\x8b': x = gzip.decompress(x)
    m, us = locs(x); todo += m; urls += us
    L('sitemap', u, len(m), len(us))
prev = json.load(open('out/tsf-urls.json')) if os.path.exists('out/tsf-urls.json') else []
if not urls and len(prev) > 50: urls = prev; L('using committed url list', len(prev))
if not urls:  # sitemap unavailable: walk the /guides index and each column's listing pages
    idx = get(SITE + '/guides', delay=1.5).decode('utf-8', 'replace')
    cols = sorted(set(re.findall(r'href="(?:https://www\.texassaltwaterfishingmagazine\.com)?(/guides/[a-z0-9-]+)"', idx)))
    L('guide columns', len(cols), cols[:40])
    for c in cols:
        empty = 0
        for page in range(1, 400):
            if time.time() - T0 > BUDGET * 0.35: break
            h = get(f'{SITE}{c}?page={page}', delay=1.2).decode('utf-8', 'replace')
            found = set(re.findall(r'href="(?:https://www\.texassaltwaterfishingmagazine\.com)?(/guides/[a-z0-9-]+/[a-z0-9-]+)"', h))
            new_ = [SITE + f for f in found if SITE + f not in urls]
            urls += new_
            if not new_:
                empty += 1
                if empty >= 2: break
            else: empty = 0
        L('column', c, 'pages', page, 'urls so far', len(urls))
MONTHS = 'january february march april may june july august september october november december'.split()
def month_of(u):
    for i, m in enumerate(MONTHS):
        if re.search(r'(^|[-/])' + m + r'(-|$)', u.lower()): return i + 1
    return 0
arts = [u for u in set(urls) if re.search(r'/guides/[^/?]+/[^/?]+$', u) or re.search(r'/fishing/reports-forecasts-[a-z]+-\d{4}$', u)]
# winter first (Nov-Mar), then the rest; newest year first within each group
def yr(u):
    m = re.search(r'(19|20)\d{2}', u); return int(m.group(0)) if m else 0
arts.sort(key=lambda u: (0 if month_of(u) in (11, 12, 1, 2, 3) else 1, -yr(u)))
L('tsf article urls', len(arts), 'winter', sum(month_of(u) in (11, 12, 1, 2, 3) for u in arts))
json.dump(arts, open('out/tsf-urls.json', 'w'))
# --- Bolivar weekly report (WordPress REST), small
BOL = 'https://bolivarpeninsulatexas.com'
bol = []
for page in range(1, 15):
    u = f'{BOL}/wp-json/wp/v2/posts?search=fishing%20report&per_page=50&page={page}'
    x = get(u, f'{CACHE}/bol/p{page}.json')
    try: j = json.loads(x)
    except Exception: break
    if not isinstance(j, list) or not j: break
    bol += j
L('bolivar posts', len(bol))
json.dump([{'date': p.get('date'), 'link': p.get('link'), 'title': p.get('title', {}).get('rendered'),
            'html': p.get('content', {}).get('rendered', '')} for p in bol], open(CACHE + '/bol/all.json', 'w'))
# --- TSFMag articles within budget
n = 0
for u in arts:
    if time.time() - T0 > BUDGET: L('budget stop at', n); break
    slug = re.sub(r'[^a-z0-9]+', '_', u.split('.com/')[1].lower())[:180]
    if get(u, f'{CACHE}/tsf/{slug}.html'): n += 1
L('tsf fetched', n, 'of', len(arts), 'elapsed', round(time.time() - T0))
