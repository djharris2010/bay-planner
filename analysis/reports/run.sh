#!/usr/bin/env bash
# Stage dispatcher. STAGE=probe: save raw HTML of the archive form pages so the URL scheme can be read.
set -u
cd "$(dirname "$0")"
mkdir -p out/probe
UA="bay-planner-research (github.com/djharris2010/bay-planner)"
get() { curl -sSL -m 60 -A "$UA" -o "out/probe/$1" -w "%{http_code} %{size_download} $2\n" "$2" >> out/probe/status.txt 2>&1 || echo "FAIL $2" >> out/probe/status.txt; }
: > out/probe/status.txt
get fishreport.html "https://tpwd.texas.gov/fishboat/fish/recreational/fishreport.phtml"
get reptmap_gc.html "https://tpwd.texas.gov/fishboat/fish/action/reptmap.php?EcoRegion=GC"
get reptform2_freeport.html "https://tpwd.texas.gov/fishboat/fish/action/reptform2.php?lake=FREEPORT"
get reptform2_gb_2020.html "https://tpwd.texas.gov/fishboat/fish/action/reptform2.php?lake=GALVESTON+BAY&archive=all&yearcat=2020"
cat out/probe/status.txt
