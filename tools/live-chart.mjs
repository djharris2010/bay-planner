// Headless check of the live site's NOAA chart layer (temporary diagnostic).
import { chromium } from 'playwright';
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1000, height: 700 } });
const seen = [];
p.on('response', async (r) => { if (/charttools/.test(r.url())) { let len = 0; try { len = (await r.body()).length; } catch {} seen.push([r.status(), r.headers()['content-type'], len, r.url().slice(0, 400)]); } });
p.on('requestfailed', (r) => { if (/charttools/.test(r.url())) seen.push(['FAILED', r.failure() && r.failure().errorText, 0, r.url().slice(0, 300)]); });
p.on('console', (m) => console.log('console', m.type(), m.text().slice(0, 200)));
await p.addInitScript(() => { localStorage.setItem('bayplanner.base.v3', JSON.stringify('chart')); localStorage.setItem('bayplanner.view.v1', JSON.stringify({ c: [28.66, -95.95], z: 14 })); });
await p.goto('https://djharris2010.github.io/bay-planner/?probe=' + Date.now()); await p.waitForTimeout(8000);
seen.slice(0, 6).forEach((s) => console.log(JSON.stringify(s)));
console.log('total chart responses', seen.length);
await p.screenshot({ path: 'live-chart.png' });
const one = seen.find((s) => s[0] === 200);
if (one) { const r = await fetch(one[3]); const buf = Buffer.from(await r.arrayBuffer()); console.log('refetch', r.status, r.headers.get('content-type'), buf.length, buf.slice(0, 200).toString('latin1').replace(/[^\x20-\x7e]/g, '.')); }
await b.close();
