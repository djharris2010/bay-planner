# TPWD weekly fishing report archive vs engine rules (Dec 8 2026)
Thread "Use weekly fishing reports as a signal". Research only, no score change.
- PREREG.md: hypotheses and match criteria, written before counting (amendments A1-A3 logged).
- pull.py (Actions, workflow reports-archive.yml, manual): TPWD archive 2001-Feb 2026 for 13 water bodies + IEM ASOS hourly wind (GLS, LBX, PSX, BPT). Raw pages and weather are not committed (Actions cache reports-raw-*).
- parse.py -> out/reports.csv (8,311 unique reports with weather joined). tag.py frozen term lists. analyze.py -> out/results.md.
