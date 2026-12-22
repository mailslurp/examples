"""Summarise timings/waits.csv and timings/runs.csv into a Markdown table.

    python scripts/summarise_timings.py timings/
"""
import csv
import statistics
import sys
from collections import defaultdict
from pathlib import Path


def stats(values):
    values = sorted(values)
    if not values:
        return "-", "-", "-"
    p90 = values[min(len(values) - 1, round(0.9 * (len(values) - 1)))]
    return f"{statistics.median(values) / 1000:.1f}", f"{p90 / 1000:.1f}", f"{max(values) / 1000:.1f}"


def main(folder: Path):
    waits = list(csv.DictReader(open(folder / "waits.csv")))
    groups = defaultdict(lambda: {"wait": [], "delivery": []})
    tests = defaultdict(list)
    seen = set()
    for row in waits:
        key = (row["run"], row["suite"], row["test"])
        if key not in seen and row["status"] == "pass":
            seen.add(key)
            tests[(row["suite"], row["test"])].append(int(row["test_ms"]))
        if row["wait_ms"] and row["status"] == "pass":
            g = groups[(row["wait_kind"], row["wait_label"], row["strategy"])]
            g["wait"].append(int(row["wait_ms"]))
            if row["delivery_ms"]:
                g["delivery"].append(int(row["delivery_ms"]))

    print("| Wait | Strategy | Samples | Arrived after (median / p90 / max s) | Wait returned after (median / p90 / max s) |")
    print("| --- | --- | ---: | --- | --- |")
    for (kind, label, strategy), g in sorted(groups.items()):
        print(f"| {kind}: {label} | {strategy} | {len(g['wait'])} | {' / '.join(stats(g['delivery']))} | {' / '.join(stats(g['wait']))} |")

    print("\n| Suite | Test | Passing runs | Median s | Max s |")
    print("| --- | --- | ---: | ---: | ---: |")
    for (suite, test), values in sorted(tests.items()):
        print(f"| {suite} | {test} | {len(values)} | {statistics.median(values) / 1000:.1f} | {max(values) / 1000:.1f} |")

    runs_file = folder / "runs.csv"
    if runs_file.exists():
        runs = list(csv.DictReader(open(runs_file)))
        by_runner = defaultdict(list)
        for r in runs:
            by_runner[(r["runner"], r["processes"])].append(r)
        print("\n| Runner | Processes | Runs | Wall time median s | Min s | Max s | Failed tests |")
        print("| --- | ---: | ---: | ---: | ---: | ---: | ---: |")
        for (runner, processes), rs in sorted(by_runner.items()):
            walls = [float(r["wall_s"]) for r in rs]
            print(f"| {runner} | {processes} | {len(rs)} | {statistics.median(walls):.1f} | {min(walls):.1f} | {max(walls):.1f} | {sum(int(r['failed']) for r in rs)} |")


if __name__ == "__main__":
    main(Path(sys.argv[1] if len(sys.argv) > 1 else "timings"))
