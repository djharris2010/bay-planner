#!/usr/bin/env node
// Monthly fishing-report watch (thread "Use weekly fishing reports as a signal", DJ Dec 8 2026). TPWD's weekly
// coastal fishing report has been on hold since the week of Feb 25, 2026. Opens one issue assigned to the owner
// (GitHub emails him) the first time a newer week shows up, so he is pinged only when something new appears.
import { execFileSync } from 'node:child_process';
const PAGE = 'https://tpwd.texas.gov/fishboat/fish/action/reptmap.php?EcoRegion=GC';
const LAST_SEEN = 'February 25, 2026'; // week shown while reports are on hold
const repo = process.env.GITHUB_REPOSITORY;
const gh = (args) => execFileSync('gh', args, { encoding: 'utf8' });

export function weekOf(html) {
  const m = /Week of ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(html || '');
  return m ? m[1] : null;
}
export function isNew(week) { return !!week && Date.parse(week) > Date.parse(LAST_SEEN); }

async function main() {
  let html = '';
  try { html = await (await fetch(PAGE, { headers: { 'User-Agent': 'bay-planner (github.com/djharris2010/bay-planner)' } })).text(); }
  catch (e) { console.log(`fetch failed: ${e.message}`); }
  const week = weekOf(html), onHold = /on hold/i.test(html);
  console.log(`TPWD Gulf Coast report: week of ${week || '?'}; on-hold notice ${onHold ? 'present' : 'gone'}`);
  if (!repo || !isNew(week)) return;
  const title = `New TPWD fishing reports: week of ${week}`;
  const seen = JSON.parse(gh(['api', `repos/${repo}/issues?state=all&per_page=100`])).some((i) => i.title === title);
  if (seen) return;
  const body = `TPWD has posted coastal weekly fishing reports again (newest: week of ${week}).\n\n${PAGE}\n\n` +
    'Next step: tell Claude in the Bay Spot Planner project, so the report signal can be revisited. Checked monthly by the Fishing report watch workflow.';
  gh(['api', '-X', 'POST', `repos/${repo}/issues`, '-f', `title=${title}`, '-f', `body=${body}`, '-f', `assignees[]=${repo.split('/')[0]}`]);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
