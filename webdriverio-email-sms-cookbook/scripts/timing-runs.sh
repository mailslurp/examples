#!/usr/bin/env bash
# Run the whole suite N times (default 5) and collect every email, SMS and TOTP wait into one CSV.
# Usage: MAILSLURP_API_KEY=... scripts/timing-runs.sh [runs] [output.csv]
set -euo pipefail
cd "$(dirname "$0")/.."
runs="${1:-5}"
out="${2:-timings/timings.csv}"
dir="$(dirname "$out")"
mkdir -p "$dir"
for i in $(seq 1 "$runs"); do
  echo "Run $i of $runs"
  started=$(date +%s)
  TIMINGS_FILE="$out" TIMINGS_RUN="run-$i" npx wdio run wdio.conf.ts > "$dir/run-$i.log" 2>&1 || echo "Run $i had failures (see $dir/run-$i.log)"
  echo "run-$i wall time: $(( $(date +%s) - started )) s" | tee -a "$dir/run-wall-times.txt"
  grep -E "^Spec Files:" "$dir/run-$i.log" || true
done
node scripts/summarise-timings.mjs "$out"
