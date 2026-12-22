#!/usr/bin/env bash
# Run the browser suites several times and record every wait in timings/waits.csv and every run in
# timings/runs.csv. Needs MAILSLURP_API_KEY in the environment.
#
#   scripts/timing-runs.sh                 # 5 runs with robot
#   RUNS=2 PROCESSES=4 scripts/timing-runs.sh   # 2 runs with pabot --processes 4
set -euo pipefail
cd "$(dirname "$0")/.."
RUNS=${RUNS:-5}
PROCESSES=${PROCESSES:-}
mkdir -p timings
export TIMINGS_FILE="$PWD/timings/waits.csv"
[ -f timings/runs.csv ] || echo "run,runner,processes,wall_s,passed,failed,skipped" > timings/runs.csv

for i in $(seq 1 "$RUNS"); do
  label="$(date -u +%Y%m%dT%H%M%SZ)-${PROCESSES:-robot}-$i"
  export TIMINGS_RUN="$label"
  out="results/timing/$label"
  start=$(python3 -c 'import time; print(time.time())')
  if [ -n "$PROCESSES" ]; then
    runner=pabot; pabot --processes "$PROCESSES" --outputdir "$out" tests > "$out.txt" 2>&1 || true
  else
    runner=robot; mkdir -p "$out"; robot --outputdir "$out" tests > "$out.txt" 2>&1 || true
  fi
  wall=$(python3 -c "import time; print(round(time.time() - $start, 1))")
  counts=$(python3 - "$out/output.xml" <<'PY'
import sys
from robot.api import ExecutionResult
s = ExecutionResult(sys.argv[1]).suite.statistics
print(f"{s.passed},{s.failed},{s.skipped}")
PY
)
  echo "$label,$runner,${PROCESSES:-1},$wall,$counts" >> timings/runs.csv
  echo "$label: $wall s ($counts passed,failed,skipped)"
done
