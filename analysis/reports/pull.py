"""Pull the TPWD weekly fishing report archive (whole-year pages) for our coastal water bodies, keep only the
report content block of each page, and save it as out/raw/<lake>_<year>.html. Also pull IEM ASOS hourly wind and
temperature for the coast stations (out/wx/<stn>.csv.gz). Polite: 1 request at a time, 1 s apart."""
import os, re, sys, time, gzip, urllib.parse, requests
UA = {'User-Agent': 'bay-planner-research (github.com/djharris2010/bay-planner)'}
LAKES = ['Bolivar', 'East Galveston Bay', 'Galveston Bay', 'Texas City', 'Trinity Bay', 'West Galveston Bay', 'Freeport',
         'East Matagorda Bay', 'West Matagorda Bay', "Port O'Connor", 'San Antonio Bay', 'Sabine Lake', 'North Sabine', 'South Sabine']
YEARS = range(2000, 2027)
CACHE = '../../.cache/reports'
os.makedirs('out/raw', exist_ok=True); os.makedirs(CACHE, exist_ok=True); os.makedirs('out/wx', exist_ok=True)
s = requests.Session(); s.headers.update(UA)
log = open('out/pull-log.txt', 'w')
def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return open(path, 'rb').read()
    for i in range(4):
        try:
            r = s.get(url, timeout=90)
            if r.status_code == 200:
                open(path, 'wb').write(r.content); time.sleep(1); return r.content
            log.write(f'{r.status_code} {url}\n')
        except Exception as e:
            log.write(f'ERR {e} {url}\n')
        time.sleep(5 * (i + 1))
    return b''
for lake in LAKES:
    for y in YEARS:
        q = urllib.parse.urlencode({'water': 'Saltwater', 'lake': lake, 'archive': 'wholeyear', 'yearcat': y, 'Submit': 'View Report'})
        url = 'https://tpwd.texas.gov/fishboat/fish/action/reptform2.php?' + q
        slug = re.sub(r'[^a-z]+', '_', lake.lower()).strip('_')
        raw = fetch(url, f'{CACHE}/{slug}_{y}.html').decode('utf-8', 'replace')
        a = raw.rfind('Weekly Fishing Reports Search'); b = raw.find('Fishing reports are produced', a)
        block = raw[a:b] if a >= 0 and b > a else ''
        open(f'out/raw/{slug}_{y}.html', 'w').write(block)
        log.write(f'{lake} {y} page={len(raw)} block={len(block)}\n'); log.flush()
# Weather: IEM ASOS hourly, local time
for stn in ['GLS', 'LBX', 'PSX', 'BPT', 'VCT']:
    url = ('https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?station=' + stn +
           '&data=tmpf&data=drct&data=sknt&year1=2000&month1=1&day1=1&year2=2026&month2=3&day2=15'
           '&tz=America%2FChicago&format=onlycomma&latlon=no&missing=empty&trace=empty&report_type=3')
    path = f'{CACHE}/{stn}.csv'
    if not (os.path.exists(path) and os.path.getsize(path) > 1000):
        r = s.get(url, timeout=600); open(path, 'wb').write(r.content)
    with open(path, 'rb') as f, gzip.open(f'out/wx/{stn}.csv.gz', 'wb') as g: g.write(f.read())
    log.write(f'wx {stn} {os.path.getsize(path)}\n'); log.flush()
