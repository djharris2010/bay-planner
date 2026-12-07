// TEMP (PR 40 review, remove before merge): top 10 spots per species, next 3 days, with and without narrows.
import { readFile } from 'node:fs/promises';
import { findHits } from '../collector/alert.mjs';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../site/js/engine.js');
const orig = P.scoreSpot, partsOf = {};
P.scoreSpot = (s, c, conf, b) => { const r = orig(s, c, conf, b); const k = s.id + '|' + conf.species; if (!partsOf[k] || r.score > partsOf[k].score) partsOf[k] = { score: r.score, parts: Object.fromEntries(Object.entries(r.parts).map(([n, v]) => [n, v.value == null ? null : Math.round(v.value * 100) / 100])), depth: [s.depthShallowFt, s.depthDeepFt, s.depthKnown], drain: s.drain, wind: c.windMph, upwind: null }; return r; };
const read = async (p) => JSON.parse(await readFile(p, 'utf8'));
const config = await read('site/config.json'), data = await read('site/data/latest.json');
const all = (await read('site/data/candidates.json')).candidates;
const shoreLines = (await read('site/data/shoreline.json')).lines;
const top = (cands, sp) => {
  const best = {};
  for (const h of findHits({ config, data, candidates: cands, shoreLines, min: 0 })) if (h.species === sp && (!best[h.id] || h.score > best[h.id].score)) best[h.id] = h;
  return Object.values(best).sort((a, b) => b.score - a.score).slice(0, 10);
};
for (const sp of ['trout', 'redfish']) {
  const a = top(all, sp), b = top(all.filter((c) => !/-narrows-/.test(c.id)), sp);
  console.log(`TOP10 ${sp} WITH narrows: ` + a.map((h, i) => `${i + 1}. ${h.score} ${h.name}`).join(' || '));
  for (const h of a) { const q = partsOf[h.id + '|' + sp]; console.log(`PARTS ${sp} ${Math.round(h.score)} ${h.name.slice(0, 50)}: ${JSON.stringify(q)}`); }
  console.log(`TOP10 ${sp} WITHOUT narrows: ` + b.map((h, i) => `${i + 1}. ${h.score} ${h.name}`).join(' || '));
}
const n = all.filter((c) => /-narrows-/.test(c.id));
console.log(`NARROWS ${n.length}: ` + n.map((c) => `${c.name} @${c.lat},${c.lng} drain ${c.drain}`).join(' || '));
