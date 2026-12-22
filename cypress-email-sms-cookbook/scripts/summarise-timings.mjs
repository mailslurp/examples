// Summarise timings.csv (written by cypress/tasks/timings.ts): per wait label, the median, 90th percentile and slowest wait,
// plus pass counts per test. Usage: node scripts/summarise-timings.mjs timings/timings.csv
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
const by = (key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) ?? []), r]), new Map());

console.log("\nWaits (ms): wait returned, then message delivered after the action\nkind,label,n,wait_median,wait_p90,wait_max,delivered_median,delivered_max");
for (const [label, rs] of by("wait_label")) {
  if (!label) continue;
  const ms = rs.map((r) => Number(r.wait_ms));
  const delivered = rs.filter((r) => r.delivery_ms !== "").map((r) => Number(r.delivery_ms));
  const d = delivered.length ? [pct(delivered, 50), Math.max(...delivered)] : ["", ""];
  console.log([rs[0].wait_kind, label, ms.length, pct(ms, 50), pct(ms, 90), Math.max(...ms), ...d].join(","));
}
console.log("\nTests\ntest,runs,passed,median_ms,max_ms");
const tests = new Map();
for (const r of rows) tests.set(`${r.run}|${r.test}`, r);
const perTest = [...tests.values()].reduce((m, r) => m.set(r.test, [...(m.get(r.test) ?? []), r]), new Map());
for (const [name, rs] of perTest) {
  const ms = rs.map((r) => Number(r.test_ms));
  console.log([name, rs.length, rs.filter((r) => r.status === "passed").length, pct(ms, 50), Math.max(...ms)].join(","));
}
