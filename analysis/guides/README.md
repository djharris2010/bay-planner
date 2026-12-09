# Guide column scrape (research, Dec 9 2026)
Thread "Find more Texas coast data". Pulls free TSFMag guide columns (sitemap, robots.txt honored, 1.5 s apart, 38 min budget)
and the Bolivar Peninsula weekly East Bay report (WordPress REST). Raw pages stay in the Actions cache; only derived counts,
stated water temps/depths and place names are committed (out/features.jsonl, out/tables.md). No article text is published.
Run: dispatch "reports-archive.yml" on branch claude/project-thread-75ocsv (that branch's copy runs this job). Research only.
