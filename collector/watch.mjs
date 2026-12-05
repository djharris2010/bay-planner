#!/usr/bin/env node
// Data watch for the keep-alive workflow: opens an issue when the live data is stale or the Esri key is close to
// expiry, and closes it when the problem clears. Uses the gh CLI (GH_TOKEN) inside GitHub Actions.
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
const url = process.argv[2];
const STALE_H = 3, KEY_DAYS = 30;
const repo = process.env.GITHUB_REPOSITORY;
const gh = (args, input) => execFileSync('gh', args, { input, encoding: 'utf8' });

export function problems(generatedAt, now, keyExpires) {
  const out = [];
  const age = generatedAt ? (now - Date.parse(generatedAt)) / 3600000 : Infinity;
  if (!(age <= STALE_H)) out.push(`Live data is ${isFinite(age) ? age.toFixed(1) + ' hours' : 'missing or unreadable'} old (limit ${STALE_H} h). Check the latest "Collect and deploy" run.`);
  if (keyExpires) {
    const days = Math.floor((Date.parse(keyExpires + 'T00:00:00Z') - now) / 86400000);
    if (days <= KEY_DAYS) out.push(`Esri API key ${days < 0 ? 'expired' : `expires in ${days} days`} (${keyExpires}). Make a new key and update map.esriApiKey and map.esriKeyExpires in site/config.json.`);
  }
  return out;
}

async function main() {
  let gen = null;
  try { const r = await fetch(`${url}?t=${Date.now()}`); gen = (await r.json()).generatedAt; } catch (e) { console.log(`fetch failed: ${e.message}`); }
  const cfg = JSON.parse(await readFile(new URL('../site/config.json', import.meta.url), 'utf8'));
  const list = problems(gen, Date.now(), cfg.map && cfg.map.esriKeyExpires);
  console.log(`Data generated ${gen}; problems: ${list.length ? list.join(' | ') : 'none'}`);
  if (!repo) return;
  const title = 'Bay Planner watch: data or key problem';
  const open = JSON.parse(gh(['api', `repos/${repo}/issues?state=open&per_page=100`])).filter((i) => i.title === title && !i.pull_request);
  if (list.length) {
    const body = list.map((x) => `- ${x}`).join('\n') + `\n\nChecked ${new Date().toISOString()} by the keep-alive workflow. This issue closes itself when the problem clears.`;
    if (open.length) gh(['api', '-X', 'POST', `repos/${repo}/issues/${open[0].number}/comments`, '-f', `body=${body}`]);
    else gh(['api', '-X', 'POST', `repos/${repo}/issues`, '-f', `title=${title}`, '-f', `body=${body}`, '-f', `assignees[]=${repo.split('/')[0]}`]);
  } else {
    for (const i of open) {
      gh(['api', '-X', 'POST', `repos/${repo}/issues/${i.number}/comments`, '-f', 'body=Cleared: data is fresh and the key is not near expiry.']);
      gh(['api', '-X', 'PATCH', `repos/${repo}/issues/${i.number}`, '-f', 'state=closed']);
    }
  }
}
if (import.meta.url === `file://${process.argv[1]}`) main();
