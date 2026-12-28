#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
clang++ -O3 -ffp-contract=fast -std=c++20 -fobjc-arc tests/duct.cpp sim/metal.mm -framework Metal -framework Foundation -o results/duct
results/duct > results/duct.log
grep DUCT results/duct.log
