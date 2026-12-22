"""Plot every delivered attempt as a dot per provider flow, with each flow's median marked.

    python/.venv/bin/python scripts/chart_latency.py results/published/attempts.csv chart.png

Reads the attempts.csv written by src/summarize.js. Rows are ordered by median, fastest first.
"""
import csv
import math
import sys
from collections import defaultdict

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

SERIES = "#257de0"      # one series: identity comes from the row label
MEDIAN = "#191919"
TEXT = "#191919"
TEXT_2 = "#666666"
GRID = "#e6e6e6"

source, target = sys.argv[1], sys.argv[2]


def median(values):
    """Nearest-rank median, the same definition summarize.js uses."""
    ordered = sorted(values)
    return ordered[math.ceil(0.5 * len(ordered)) - 1]


flows = defaultdict(list)
labels = {}
for row in csv.DictReader(open(source, newline="")):
    if row["status"] != "delivered" or not row["latency_ms"]:
        continue
    key = (row["provider"], row["flow"])
    flows[key].append(int(row["latency_ms"]) / 1000)
    labels[key] = f"{row['provider']}  ·  {row['flow_label']}"

ordered = sorted(flows, key=lambda k: median(flows[k]), reverse=True)
plt.rcParams.update({"font.family": "Helvetica Neue", "font.size": 11})
fig, ax = plt.subplots(figsize=(10, 0.55 * len(ordered) + 1.4), dpi=200)
fig.patch.set_facecolor("white")
upper = max(max(v) for v in flows.values())
x_max = max(3.0, round(upper * 1.15 + 0.5))

for y, key in enumerate(ordered):
    values = flows[key]
    # Spread repeated values a little vertically so every attempt stays visible.
    offsets = [((i % 5) - 2) * 0.07 for i in range(len(values))]
    ax.scatter(values, [y + o for o in offsets], s=34, color=SERIES, alpha=0.85,
               edgecolors="white", linewidths=1, zorder=3)
    mid = median(values)
    ax.plot([mid, mid], [y - 0.3, y + 0.3], color=MEDIAN, linewidth=2, zorder=4)
    ax.text(1.02, y, f"median {math.floor(mid * 10 + 0.5) / 10:.1f} s, n={len(values)}", va="center", ha="left",
            color=TEXT_2, fontsize=9.5, transform=ax.get_yaxis_transform())

ax.set_yticks(range(len(ordered)))
ax.set_yticklabels([labels[k] for k in ordered])
ax.set_xlim(0, x_max)
ax.set_ylim(-0.6, len(ordered) - 0.4)
ax.set_xlabel("Seconds from the API call returning to the message reaching the inbox", color=TEXT_2, labelpad=8)
ax.grid(axis="x", color=GRID, linewidth=0.8, zorder=0)
ax.tick_params(axis="x", length=0, colors=TEXT_2)
ax.tick_params(axis="y", length=0, colors=TEXT, pad=10)
for side in ("top", "right", "left"):
    ax.spines[side].set_visible(False)
ax.spines["bottom"].set_color(GRID)
fig.tight_layout(rect=(0, 0, 0.86, 1))
fig.savefig(target, facecolor="white")
print("wrote", target)
