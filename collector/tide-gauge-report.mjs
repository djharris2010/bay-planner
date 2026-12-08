#!/usr/bin/env node
// Markdown list of spots that read a tide gauge other than their zone's (tide gauge per spot, DJ Dec 8), plus
// back-water spots with no gauge of their own. Usage: node collector/tide-gauge-report.mjs [latest.json] [candidates.json]
import { readFileSync } from 'node:fs';
const data = JSON.parse(readFileSync(process.argv[2] || 'site/data/latest.json', 'utf8'));
const cands = JSON.parse(readFileSync(process.argv[3] || 'site/data/candidates.json', 'utf8')).candidates || [];
const byId = new Map(cands.map((c) => [c.id, c]));
const zoneName = (id) => (data.areas[id] && data.areas[id].name) || id;
const zoneGauge = (id) => { const t = data.areas[id] && data.areas[id].sources && data.areas[id].sources.tides; return t ? `${t.stationName || ''} ${t.station}`.trim() : '?'; };
const rows = Object.entries(data.spotTide || {}).map(([id, t]) => ({ id, t, s: byId.get(id) || { name: id, area: (data.tideGauges[t.key] || {}).zone } }));
const changed = rows.filter((r) => r.t.id !== r.t.zoneId), back = rows.filter((r) => r.t.backWater);
const L = [`## Tide gauge per spot`, '', `${changed.length} of ${cands.length} spots read a gauge other than their zone's; ${back.length} back-water spots have no gauge of their own (flagged "likely runs early").`, ''];
const byType = {}; back.forEach((r) => { byType[r.s.type || '?'] = (byType[r.s.type || '?'] || 0) + 1; });
L.push('Back-water spots by type: ' + (Object.entries(byType).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'), '');
const count = {}; changed.forEach((r) => { const k = `${zoneName(r.s.area)}: ${zoneGauge(r.s.area)} -> ${r.t.name} ${r.t.id}`; count[k] = (count[k] || 0) + 1; });
L.push('| Zone: old gauge -> new gauge | Spots |', '|---|---|', ...Object.entries(count).sort((a, b) => b[1] - a[1]).map(([k, n]) => `| ${k} | ${n} |`), '');
L.push('<details><summary>Every spot that changed gauge</summary>', '', '| Spot | Zone | Old gauge (mi) | New gauge (mi) | Back water |', '|---|---|---|---|---|');
for (const r of [...changed].sort((a, b) => String(a.s.area).localeCompare(String(b.s.area)) || a.t.miles - b.t.miles)) L.push(`| ${r.s.name || r.id} | ${zoneName(r.s.area)} | ${zoneGauge(r.s.area)} (${r.t.zoneMiles}) | ${r.t.name} ${r.t.id} (${r.t.miles}) | ${r.t.backWater ? 'yes' : ''} |`);
L.push('', '</details>', '', '<details><summary>Back-water spots keeping their zone gauge</summary>', '', '| Spot | Type | Zone | Gauge (mi) |', '|---|---|---|---|');
for (const r of back) L.push(`| ${r.s.name || r.id} | ${r.s.type || ''} | ${zoneName(r.s.area)} | ${r.t.name} ${r.t.id} (${r.t.miles}) |`);
L.push('', '</details>');
console.log(L.join('\n'));
