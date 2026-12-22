#!/usr/bin/env bash
# Run the whole suite N times (default 5) and collect every email/SMS/TOTP wait into one CSV.
# Usage: MAILSLURP_API_KEY=... scripts/timing-runs.sh [runs] [output.csv]
set -euo pipefail
cd "$(dirname "$0")/.."
runs="${1:-5}"
out="${2:-timings/timings.csv}"
mkdir -p "$(dirname "$out")"
for i in $(seq 1 "$runs"); do
  echo "Run $i of $runs"
  started=$(date +%s)
  TIMINGS_FILE="$out" TIMINGS_RUN="run-$i" node scripts/with-app.mjs cypress run --browser chrome || echo "Run $i had failures (kept in $out)"
  echo "run-$i wall time: $(( $(date +%s) - started )) s" | tee -a "$(dirname "$out")/run-wall-times.txt"
done
node scripts/summarise-timings.mjs "$out"
