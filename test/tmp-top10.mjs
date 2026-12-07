// TEMP (PR 40 review, remove before merge): top 10 spots per species, next 3 days, with and without narrows.
import { readFile } from 'node:fs/promises';
import { findHits } from '../collector/alert.mjs';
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
  console.log(`TOP10 ${sp} WITHOUT narrows: ` + b.map((h, i) => `${i + 1}. ${h.score} ${h.name}`).join(' || '));
}
const n = all.filter((c) => /-narrows-/.test(c.id));
console.log(`NARROWS ${n.length}: ` + n.map((c) => `${c.name} @${c.lat},${c.lng} drain ${c.drain}`).join(' || '));
