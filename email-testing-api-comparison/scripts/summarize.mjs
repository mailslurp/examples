// Summarise results/runs.jsonl into results/summary.json and results/runs.csv.
// Usage: node scripts/summarize.mjs [run labels...]   (default: sequential parallel-8)
import { readFileSync, writeFileSync } from 'node:fs';

const labels = process.argv.slice(2).length ? process.argv.slice(2) : ['sequential', 'parallel-8'];
const file = new URL('../results/runs.jsonl', import.meta.url);
const rows = readFileSync(file, 'utf8').trim().split('\n').map((line) => JSON.parse(line)).filter((r) => labels.includes(r.run));

const quantile = (values, q) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * q;
  const low = Math.floor(position);
  const high = Math.ceil(position);
  return Math.round(sorted[low] + (sorted[high] - sorted[low]) * (position - low));
};
const stats = (values) => ({
  n: values.length, min: quantile(values, 0), median: quantile(values, 0.5), p90: quantile(values, 0.9), max: quantile(values, 1),
});

const groups = new Map();
for (const row of rows) {
  const key = `${row.service}|${row.run}`;
  groups.set(key, [...(groups.get(key) ?? []), row]);
}

const summary = [...groups.entries()].map(([key, group]) => {
  const [service, run] = key.split('|');
  const passed = group.filter((r) => r.passed);
  const hashes = group.map((r) => r.messageHash).filter(Boolean);
  return {
    service, run, app: group[0].app,
    runs: group.length,
    passed: passed.length,
    recipientMatched: group.filter((r) => r.recipientMatched).length,
    distinctMessages: new Set(hashes).size,
    sharedMessages: hashes.length - new Set(hashes).size,
    testWaitMs: stats(passed.map((r) => r.msToEmail)),
    deliveryMs: stats(passed.filter((r) => r.msToServiceReceipt !== undefined).map((r) => r.msToServiceReceipt)),
    wholeTestMs: stats(passed.map((r) => r.msTest)),
    errors: group.filter((r) => !r.passed).map((r) => r.error),
  };
});

writeFileSync(new URL('../results/summary.json', import.meta.url), JSON.stringify(summary, null, 2) + '\n');
const columns = ['at', 'service', 'app', 'run', 'worker', 'repeat', 'passed', 'msToEmail', 'msToServiceReceipt', 'msTest', 'recipientMatched', 'messageHash', 'error'];
const csv = [columns.join(','), ...rows.map((r) => columns.map((c) => JSON.stringify(r[c] ?? '')).join(','))].join('\n') + '\n';
writeFileSync(new URL('../results/runs.csv', import.meta.url), csv);

for (const s of summary) {
  console.log(`${s.service} ${s.run}: ${s.passed}/${s.runs} passed, recipient matched ${s.recipientMatched}, ` +
    `distinct messages ${s.distinctMessages}; test wait median ${s.testWaitMs.median} ms (p90 ${s.testWaitMs.p90}); ` +
    `delivery median ${s.deliveryMs.median} ms (p90 ${s.deliveryMs.p90}); whole test median ${s.wholeTestMs.median} ms`);
}
