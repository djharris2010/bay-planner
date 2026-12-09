#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"
python pull.py
python extract.py
tail -8 out/pull-log.txt
du -sh out
