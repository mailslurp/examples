#!/usr/bin/env node
// Summarise one or more attempts.jsonl files: median, p90, slowest and failures per flow, plus what
// the messages contained. Writes summary.csv and attempts.csv (no addresses or message IDs) next to
// the first input, or into --out.
//
//   node src/summarize.js results/*/attempts.jsonl
//   node src/summarize.js --out ../published results/*/attempts.jsonl
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { percentile } from './inspect.js';
import { flowLabel } from './drivers/index.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { out: { type: 'string', default: '' } } });
if (!positionals.length) { console.error('Usage: node src/summarize.js [--out dir] results/*/attempts.jsonl'); process.exit(1); }

const rows = positionals.flatMap(file => readFileSync(file, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)))
  .map(row => ({ ...row, flow_label: flowLabel(row.provider, row.flow) ?? row.flow_label }));
const outDir = values.out || dirname(positionals[0]);
mkdirSync(outDir, { recursive: true });

// Columns safe to publish: no recipient, inbox, message or project identifiers.
export const PUBLIC_COLUMNS = [
  'run_id', 'provider', 'flow', 'flow_label', 'channel', 'attempt', 'attempted_at', 'status', 'error',
  'trigger_ms', 'latency_ms', 'latency_from_start_ms', 'observed_ms', 'header_to_received_ms',
  'code_length', 'code_format', 'code_in_subject', 'expiry_text', 'expiry_minutes', 'sender_domain', 'dkim_domains',
  'return_path_domain', 'sending_host', 'subject_pattern', 'has_text_part', 'has_html_part', 'link_host',
  'spf', 'dkim', 'dmarc', 'auth_spf', 'auth_dkim', 'auth_dmarc', 'spam_verdict', 'size_bytes',
  'sms_sender', 'sms_country', 'sms_segments'
];

const csvCell = value => {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const toCsv = (columns, records) => [columns.join(','), ...records.map(r => columns.map(c => csvCell(r[c])).join(','))].join('\n') + '\n';

const mode = list => {
  const counts = new Map();
  for (const item of list) if (item !== '' && item !== null && item !== undefined) counts.set(item, (counts.get(item) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
};
const share = (list, test) => (list.length ? `${list.filter(test).length}/${list.length}` : '');

const groups = new Map();
for (const row of rows) {
  const key = `${row.provider}\t${row.flow}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(row);
}

const summary = [];
for (const [key, list] of [...groups.entries()].sort()) {
  const [provider, flow] = key.split('\t');
  const delivered = list.filter(r => r.status === 'delivered');
  const measured = list.filter(r => r.status !== 'trigger_error');
  const latencies = delivered.map(r => r.latency_ms);
  summary.push({
    provider, flow, flow_label: list[0].flow_label, channel: list[0].channel,
    attempts: measured.length,
    delivered: delivered.length,
    timeouts: list.filter(r => r.status === 'timeout').length,
    trigger_errors: list.filter(r => r.status === 'trigger_error').length,
    min_ms: latencies.length ? Math.min(...latencies) : '',
    median_ms: percentile(latencies, 50) ?? '',
    p90_ms: percentile(latencies, 90) ?? '',
    max_ms: latencies.length ? Math.max(...latencies) : '',
    median_trigger_ms: percentile(measured.map(r => r.trigger_ms), 50) ?? '',
    code_length: mode(delivered.map(r => r.code_length)).join(' '),
    code_format: mode(delivered.map(r => r.code_format)).join(' '),
    expiry_text: mode(delivered.map(r => r.expiry_text))[0] ?? '',
    expiry_minutes: mode(delivered.map(r => r.expiry_minutes))[0] ?? '',
    sender_domain: mode(delivered.map(r => r.sender_domain)).join(' '),
    dkim_domains: mode(delivered.map(r => r.dkim_domains)).join(' | '),
    sending_host: mode(delivered.map(r => r.sending_host)).join(' '),
    auth_dmarc: mode(delivered.map(r => r.auth_dmarc)).join(' '),
    subject_pattern: mode(delivered.map(r => r.subject_pattern))[0] ?? '',
    text_part: share(delivered, r => r.has_text_part),
    link_host: mode(delivered.map(r => r.link_host)).join(' '),
    spf_pass: share(delivered, r => r.spf === 'PASS'),
    dkim_pass: share(delivered, r => r.dkim === 'PASS'),
    dmarc_pass: share(delivered, r => r.dmarc === 'PASS'),
    first_attempt: list.map(r => r.attempted_at).sort()[0],
    last_attempt: list.map(r => r.attempted_at).sort().at(-1)
  });
}

const summaryColumns = Object.keys(summary[0]);
writeFileSync(join(outDir, 'summary.csv'), toCsv(summaryColumns, summary));
writeFileSync(join(outDir, 'attempts.csv'), toCsv(PUBLIC_COLUMNS, rows.sort((a, b) => String(a.attempted_at).localeCompare(String(b.attempted_at)))));

const seconds = v => (v === '' ? '-' : (v / 1000).toFixed(1) + ' s');
console.log('| Provider | Flow | Delivered | Median | p90 | Slowest |');
console.log('|---|---|---:|---:|---:|---:|');
for (const s of summary) console.log(`| ${s.provider} | ${s.flow_label} | ${s.delivered}/${s.attempts} | ${seconds(s.median_ms)} | ${seconds(s.p90_ms)} | ${seconds(s.max_ms)} |`);
console.log(`\nWrote ${join(outDir, 'summary.csv')} and ${join(outDir, 'attempts.csv')}`);
