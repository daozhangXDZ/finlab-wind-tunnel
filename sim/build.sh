#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
clang++ -O3 -ffp-contract=fast -std=c++20 -fobjc-arc sim/main.cpp sim/metal.mm sim/heat.cpp -framework Metal -framework Foundation -o sim/finlab
