#!/usr/bin/env bash
# Runs on the Actions runner. STAGE picks what to do.
set -uo pipefail
cd "$(dirname "$0")"
mkdir -p out ../../.cache/s18
python -I fetch.py ../../.cache/s18 out 2>&1 | tee out/log.txt
