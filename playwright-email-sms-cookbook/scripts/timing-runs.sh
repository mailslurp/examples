#!/usr/bin/env bash
# Run the whole suite N times (default 5) and collect every email/SMS wait into one CSV.
# Usage: MAILSLURP_API_KEY=... scripts/timing-runs.sh [runs] [output.csv]
set -euo pipefail
cd "$(dirname "$0")/.."
runs="${1:-5}"
out="${2:-timings/timings.csv}"
mkdir -p "$(dirname "$out")"
for i in $(seq 1 "$runs"); do
  echo "Run $i of $runs"
  TIMINGS_FILE="$out" TIMINGS_RUN="run-$i" npx playwright test --project=chromium --reporter=list,./reporters/timings.ts || echo "Run $i had failures (kept in $out)"
done
node scripts/summarise-timings.mjs "$out"
