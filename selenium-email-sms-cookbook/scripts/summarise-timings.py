"""Summarise timings/timings.csv: email waits per language, and how long after the action each email arrived."""
import csv
import statistics
import sys
from collections import defaultdict

rows = list(csv.DictReader(open(sys.argv[1] if len(sys.argv) > 1 else "timings/timings.csv")))
tests = {(r["run"], r["language"], r["file"], r["test"]): r["status"] for r in rows}
print(f"{len(tests)} test results: " + ", ".join(f"{s} {sum(1 for v in tests.values() if v == s)}" for s in sorted(set(tests.values()))))

groups = defaultdict(lambda: ([], []))
for r in rows:
    if r["wait_kind"]:
        waits, deliveries = groups[(r["language"], r["wait_kind"])]
        waits.append(float(r["wait_ms"]))
        if r["delivery_ms"]:
            deliveries.append(float(r["delivery_ms"]))


def describe(values):
    if not values:
        return "-"
    values = sorted(values)
    p90 = values[min(len(values) - 1, round(0.9 * (len(values) - 1)))]
    return f"median {statistics.median(values):.0f}, p90 {p90:.0f}, min {values[0]:.0f}, max {values[-1]:.0f}"


print("language,kind,count,wait_ms,delivery_ms")
for (language, kind), (waits, deliveries) in sorted(groups.items()):
    print(f"{language},{kind},{len(waits)},{describe(waits)},{describe(deliveries)}")
