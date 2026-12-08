#!/usr/bin/env bash
# Runs on the Actions runner. STAGE picks what to do.
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p out ../../.cache/s18
python -I fetch.py ../../.cache/s18 out/fetch 2>&1 | tail -5 > out/log.txt
python -I analyze.py ../../.cache/s18 out 2>&1 | tail -80 >> out/log.txt; cat out/log.txt
python -I propose.py out >> out/log.txt 2>&1
