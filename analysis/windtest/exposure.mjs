// Wind test step 2: open water upwind of each net (same fetchByDir as the app) for its soak wind direction.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../../site/js/engine.js');
const [evPath, shorePath, outPath] = process.argv.slice(2);
const lines = JSON.parse(readFileSync(shorePath, 'utf8')).lines;
const cfg = JSON.parse(readFileSync(new URL('../../site/config.json', import.meta.url), 'utf8'));
const inRegion = (lat, lng) => cfg.regions.some(({ bounds: [[s, w], [n, e]] }) => lat >= s && lat <= n && lng >= w && lng <= e);
const rows = readFileSync(evPath, 'utf8').trim().split('\n');
const head = rows[0].split(','), I = (k) => head.indexOf(k);
const out = [head.concat(['inRegion', 'upwindMi', 'maxFetchMi', 'minFetchMi']).join(',')];
let n = 0;
for (const r of rows.slice(1)) {
  const c = r.split(','); const lat = +c[I('lat')], lng = +c[I('lng')], dir = c[I('wind_from')];
  const ok = inRegion(lat, lng);
  let up = '', mx = '', mn = '';
  if (ok) {
    const f = P.fetchByDir(lat, lng, lines, 15); mx = Math.max(...f); mn = Math.min(...f);
    if (dir !== '') up = f[Math.round((((+dir % 360) + 360) % 360) / 22.5) % 16];
    n++;
  }
  out.push(c.concat([ok ? 1 : 0, up, mx, mn]).join(','));
}
writeFileSync(outPath, out.join('\n'));
console.log('exposure: sets in app regions', n, 'of', rows.length - 1);
