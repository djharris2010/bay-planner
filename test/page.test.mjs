import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../site/js/app.js', import.meta.url), 'utf8');

test("every $('id') the page script uses exists in index.html", () => {
  const ids = [...new Set([...app.matchAll(/\$\('([A-Za-z0-9_-]+)'\)/g)].map((m) => m[1]))];
  assert.ok(ids.length > 10);
  const missing = ids.filter((id) => !new RegExp(`id="${id}"`).test(html));
  assert.deepEqual(missing, [], `index.html is missing: ${missing.join(', ')}`);
});

test('script and stylesheet URLs carry a version stamp for cache-busting', () => {
  for (const a of ['css/app.css', 'js/engine.js', 'js/sync.js', 'js/app.js']) assert.match(html, new RegExp(`"${a.replace('.', '\\.')}\\?v=dev"`));
});

test('Leaflet loads before the page script', () => {
  assert.ok(html.indexOf('vendor/leaflet/leaflet.js') < html.indexOf('js/app.js'));
});

test('shared spot files are valid and every spot has coordinates and engine fields', () => {
  const read = (f) => JSON.parse(readFileSync(new URL('../site/data/' + f, import.meta.url), 'utf8'));
  const need = ['id', 'name', 'lat', 'lng', 'type', 'bottom', 'depthShallowFt', 'depthDeepFt', 'orientationDeg', 'fetchMi'];
  for (const s of [...read('spots.json').spots, ...read('candidates.json').candidates]) for (const k of need) assert.ok(s[k] != null, `${s.id || '?'} missing ${k}`);
});

test('offline app files are in place and stamped at deploy', () => {
  const sw = readFileSync(new URL('../site/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /const VERSION = 'dev'/);
  const yml = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  assert.match(yml, /const VERSION = 'dev'\/const VERSION = '\$\{GITHUB_SHA::8\}'/);
  const man = JSON.parse(readFileSync(new URL('../site/manifest.webmanifest', import.meta.url), 'utf8'));
  for (const i of man.icons) assert.ok(readFileSync(new URL('../site/' + i.src, import.meta.url)).length > 100, i.src);
  assert.match(html, /rel="manifest"/);
});

test('drop-a-spot form asks for a main species and other species', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /name="primary" required/);
  for (const k of ['trout', 'redfish', 'flounder', 'drum', 'sheepshead']) assert.match(html, new RegExp(`name="also" value="${k}"`));
});
