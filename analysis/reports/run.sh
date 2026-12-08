#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
python pull.py
tail -5 out/pull-log.txt; grep -c "block=0" out/pull-log.txt || true
du -sh out
