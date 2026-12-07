#!/usr/bin/env python3
"""Depth samples from NOAA BlueTopo (Office of Coast Survey's best-available bathymetry, 2-16 m cells, NAVD88 m).

Reads JSON from stdin: {"points": [{"k": key, "pts": [[lat, lng], ...]}]}. The first point of each group is the spot
itself, and the rest are its edge ring. Writes JSON to stdout:
{"tileScheme": name, "groups": {key: {"z": [elev m or null, ...], "src": {...} | null, "measuredShare": 0-1}}}.

src describes the cell at the spot itself, from the tile's raster attribute table: whether the cell is a measured
survey (bathy_coverage = 1) or interpolated between soundings (0), the survey id, institution, end year and the
95% vertical uncertainty band (m). measuredShare is the share of ring cells that are measured.

Tiles are read with HTTP range requests (only the 512 px blocks that hold a point), so a full run downloads a few
MB, not the whole 1 GB region. Public domain data, no key. Needs rasterio (pip install rasterio).
"""
import json, os, re, sqlite3, struct, sys, tempfile, urllib.request, xml.etree.ElementTree as ET

os.environ.setdefault('GDAL_DISABLE_READDIR_ON_OPEN', 'EMPTY_DIR')
os.environ.setdefault('CPL_VSIL_CURL_ALLOWED_EXTENSIONS', '.tiff')
os.environ.setdefault('GDAL_HTTP_MAX_RETRY', '4')
os.environ.setdefault('GDAL_HTTP_RETRY_DELAY', '2')
import rasterio  # noqa: E402
from rasterio.warp import transform  # noqa: E402

BUCKET = 'https://noaa-ocs-nationalbathymetry-pds.s3.amazonaws.com'
RES_RANK = {'2m': 0, '4m': 1, '8m': 2, '16m': 3}


def get(url, timeout=120):
    req = urllib.request.Request(url, headers={'User-Agent': 'bay-planner-collector'})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def latest_scheme(cache_dir):
    listing = get(f'{BUCKET}/?list-type=2&prefix=BlueTopo/_BlueTopo_Tile_Scheme/').decode()
    keys = sorted(re.findall(r'<Key>([^<]+\.gpkg)</Key>', listing))
    if not keys: raise RuntimeError('no tile scheme in bucket')
    key = keys[-1]
    path = os.path.join(cache_dir, os.path.basename(key))
    if not os.path.exists(path):
        for f in os.listdir(cache_dir):
            if f.endswith('.gpkg'): os.remove(os.path.join(cache_dir, f))
        with open(path, 'wb') as fh: fh.write(get(f'{BUCKET}/{key}'))
    return path, os.path.basename(key)


def load_tiles(gpkg, bbox):
    """Delivered tiles whose envelope meets bbox (s, w, n, e), finest first."""
    s, w, n, e = bbox
    con = sqlite3.connect(gpkg)
    table = con.execute('select table_name from gpkg_contents').fetchone()[0]
    out = []
    for g, tile, link, rat, res in con.execute(f'select geom, tile, GeoTIFF_Link, RAT_Link, Resolution from "{table}"'):
        if not link or not g: continue
        if ((g[3] >> 1) & 7) == 0: continue  # no envelope in the geometry header
        minx, maxx, miny, maxy = struct.unpack('<4d', g[8:40])
        if maxx < w or minx > e or maxy < s or miny > n: continue
        out.append({'tile': tile, 'tif': link, 'rat': rat, 'res': res, 'env': (minx, maxx, miny, maxy)})
    out.sort(key=lambda t: RES_RANK.get(t['res'], 9))
    return out


def parse_rat(xml_bytes):
    root = ET.fromstring(xml_bytes)
    rows = {}
    for band in root.iter('PAMRasterBand'):
        tab = band.find('GDALRasterAttributeTable')
        if tab is None: continue
        names = [f.find('Name').text for f in tab.findall('FieldDefn')]
        for row in tab.findall('Row'):
            vals = [f.text for f in row.findall('F')]
            r = dict(zip(names, vals))
            rows[int(r['value'])] = r
    return rows


def src_of(r, unc):
    year = (r.get('survey_date_end') or '')[:4]
    sid = (r.get('source_survey_id') or '').replace('.interpolated', '')
    measured = r.get('bathy_coverage') == '1'
    return {'measured': measured, 'survey': sid, 'by': r.get('source_institution') or '',
            'year': int(year) if year.isdigit() and int(year) > 1800 and not sid.startswith('NBS Generalization') else None,
            'generalized': sid.startswith('NBS Generalization'), 'uncM': None if unc is None else round(unc, 2)}


class Reader:
    def __init__(self, tiles):
        self.tiles, self.open, self.rats = tiles, {}, {}

    def ds(self, t):
        if t['tile'] not in self.open:
            self.open[t['tile']] = rasterio.open('/vsicurl/' + t['tif'])
            try: self.rats[t['tile']] = parse_rat(get(t['rat']))
            except Exception: self.rats[t['tile']] = {}
        return self.open[t['tile']]

    def sample(self, lat, lng):
        """(elev m NAVD88, src) from the finest delivered tile with data at the point, else (None, None)."""
        for t in self.tiles:
            minx, maxx, miny, maxy = t['env']
            if not (minx <= lng <= maxx and miny <= lat <= maxy): continue
            d = self.ds(t)
            xs, ys = transform('EPSG:4326', d.crs, [lng], [lat])
            row, col = d.index(xs[0], ys[0])
            if row < 0 or col < 0 or row >= d.height or col >= d.width: continue
            win = ((row, row + 1), (col, col + 1))
            z = float(d.read(1, window=win)[0][0])
            if z != z or (d.nodata is not None and z == d.nodata): continue
            unc = float(d.read(2, window=win)[0][0])
            c = d.read(3, window=win)[0][0]
            r = self.rats[t['tile']].get(int(c)) if c == c else None
            return z, (src_of(r, unc if unc == unc else None) if r else None)
        return None, None


def main():
    req = json.load(sys.stdin)
    groups = req.get('points', [])
    lats = [p[0] for g in groups for p in g['pts']]; lngs = [p[1] for g in groups for p in g['pts']]
    if not lats:
        json.dump({'tileScheme': None, 'groups': {}}, sys.stdout); return
    cache = req.get('cacheDir') or os.path.join(tempfile.gettempdir(), 'bluetopo')
    os.makedirs(cache, exist_ok=True)
    gpkg, name = latest_scheme(cache)
    reader = Reader(load_tiles(gpkg, (min(lats), min(lngs), max(lats), max(lngs))))
    out, errors = {}, 0
    for g in groups:
        zs, srcs = [], []
        for lat, lng in g['pts']:
            try: z, s = reader.sample(lat, lng)
            except Exception as e:  # one bad block should not sink the run
                errors += 1; z, s = None, None
                if errors <= 3: print(f'bluetopo: {lat},{lng}: {e}', file=sys.stderr)
            zs.append(None if z is None else round(z, 3)); srcs.append(s)
        ring = [s for s in srcs[1:] if s]
        out[g['k']] = {'z': zs, 'src': srcs[0],
                       'measuredShare': round(sum(1 for s in ring if s['measured']) / len(ring), 2) if ring else None}
    json.dump({'tileScheme': name, 'tilesOpened': len(reader.open), 'errors': errors, 'groups': out}, sys.stdout)


if __name__ == '__main__':
    main()
