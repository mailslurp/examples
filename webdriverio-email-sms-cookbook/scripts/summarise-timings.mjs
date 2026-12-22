// Summarise a timings CSV (written by test/support/timing-hooks.ts): per wait label and strategy, the
// median, 90th percentile and slowest wait, and when the message arrived after the click; then
// pass counts and durations per test. Usage: node scripts/summarise-timings.mjs timings/timings.csv
import { readFileSync } from "node:fs";

const parse = (line) => {
  const out = [];
  let cur = "", quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) { out.push(cur); cur = ""; }
    else cur += ch;
  }
  out.push(cur);
  return out;
};
const [header, ...lines] = readFileSync(process.argv[2] ?? "timings/timings.csv", "utf8").trim().split("\n");
const keys = parse(header);
const rows = lines.map((l) => Object.fromEntries(parse(l).map((v, i) => [keys[i], v])));
const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
};
const group = (key) => rows.reduce((m, r) => m.set(key(r), [...(m.get(key(r)) ?? []), r]), new Map());

console.log("\nWaits (ms): wait returned, then message received after the click\nkind,label,strategy,n,wait_median,wait_p90,wait_max,received_median,received_min,received_max");
for (const [, rs] of group((r) => `${r.wait_kind}|${r.wait_label}|${r.strategy}`)) {
  if (!rs[0].wait_label) continue;
  const ms = rs.map((r) => Number(r.wait_ms));
  const received = rs.filter((r) => r.delivery_ms !== "").map((r) => Number(r.delivery_ms));
  const d = received.length ? [pct(received, 50), Math.min(...received), Math.max(...received)] : ["", "", ""];
  console.log([rs[0].wait_kind, rs[0].wait_label, rs[0].strategy, ms.length, pct(ms, 50), pct(ms, 90), Math.max(...ms), ...d].join(","));
}

console.log("\nTests\ntest,runs,passed,median_ms,max_ms");
for (const [name, rs] of group((r) => r.test)) {
  const perRun = [...new Map(rs.map((r) => [r.run, r])).values()];
  const ms = perRun.map((r) => Number(r.test_ms));
  console.log([name, perRun.length, perRun.filter((r) => r.status === "passed").length, pct(ms, 50), Math.max(...ms)].join(","));
}
