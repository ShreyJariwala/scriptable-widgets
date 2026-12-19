#!/bin/sh
# Recreate the input folder the independent code expects, from the files already stored and pinned in this repository.
# The SOXL Nasdaq download is not stored in the repository, so audit1-4.js (which compare the two vendors) cannot be rerun
# from a clone; everything else can.
set -e
cd "$(dirname "$0")"
mkdir -p data/other_funds
cp ../../data/clean/soxl_daily.csv data/soxl_daily.csv
for f in soxx qqq tqqq; do cp ../../data/clean/${f}_daily.csv data/other_funds/${f}_daily.csv; done
for f in soxl_daily.csv other_funds/soxx_daily.csv other_funds/qqq_daily.csv other_funds/tqqq_daily.csv; do
  want=$(grep " $f\$" data/SHA256SUMS.txt | cut -d' ' -f1)
  got=$(sha256sum data/$f | cut -d' ' -f1)
  [ "$want" = "$got" ] && echo "ok   $f" || { echo "HASH MISMATCH $f"; exit 1; }
done
