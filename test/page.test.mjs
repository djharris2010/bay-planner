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
  for (const a of ['css/app.css', 'js/engine.js', 'js/app.js']) assert.match(html, new RegExp(`"${a.replace('.', '\\.')}\\?v=dev"`));
});

test('Leaflet loads before the page script', () => {
  assert.ok(html.indexOf('vendor/leaflet/leaflet.js') < html.indexOf('js/app.js'));
});

test('shared spot files are valid and every spot has coordinates and engine fields', () => {
  const read = (f) => JSON.parse(readFileSync(new URL('../site/data/' + f, import.meta.url), 'utf8'));
  const need = ['id', 'name', 'lat', 'lng', 'type', 'bottom', 'depthShallowFt', 'depthDeepFt', 'orientationDeg', 'fetchMi'];
  for (const s of [...read('spots.json').spots, ...read('candidates.json').candidates]) for (const k of need) assert.ok(s[k] != null, `${s.id || '?'} missing ${k}`);
});
