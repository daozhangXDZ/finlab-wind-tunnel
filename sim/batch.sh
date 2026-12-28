#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p public/data results/logs
sh sim/build.sh
for u in 2 1 3; do
 for pair in plate4 plate3 plate6 plate8 offset4 offset6 pin6; do
   key="$pair-$u"
   if ! test -s "public/data/$key.json"; then
     echo "$key"
     ./sim/finlab "${pair%?}" "${pair#${pair%?}}" "$u" 2 "results/$key" > "results/logs/$key.log"
     tail -2 "results/logs/$key.log"
   fi
 done
done
