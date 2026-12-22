#!/usr/bin/env bash
# Run every suite RUNS times (default 5) and collect the wait timings in timings/timings.csv.
# Needs MAILSLURP_API_KEY, Java 17+ with Maven, Python 3.10+ with python/requirements.txt, .NET 10+ and Node 22.13+.
set -euo pipefail
cd "$(dirname "$0")/.."
RUNS="${RUNS:-5}"
PYTHON="${PYTHON:-$PWD/python/.venv/bin/python}"
OUT="$PWD/timings/timings.csv"
mkdir -p timings
rm -f "$OUT"
printf 'run,language,file,test,status,test_ms,wait_kind,wait_label,wait_ms,delivery_ms\n' > "$OUT"
export TIMINGS_FILE="$OUT"
for run in $(seq 1 "$RUNS"); do
  export TIMINGS_RUN="$run"
  echo "== run $run of $RUNS: Java"
  mvn -B -q -f java/pom.xml test
  echo "== run $run of $RUNS: Python"
  (cd python && "$PYTHON" -m pytest -q -n 4)
  echo "== run $run of $RUNS: C#"
  (cd csharp && dotnet test --nologo -v q)
done
python3 scripts/summarise-timings.py "$OUT"
