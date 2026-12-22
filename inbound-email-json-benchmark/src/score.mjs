// Scores every run in results/ against the expected JSON, field by field.
//
//   node src/score.mjs [--multiplier 0.5] [--usd-per-10k 1.00]
//
// Rules: strings are compared after normalising case, accents, punctuation and spacing;
// company names also ignore legal suffixes (Ltd, Inc, GmbH...). Identifiers ignore spacing,
// dashes and a leading "PO"/"No." label. Dates must be YYYY-MM-DD. Amounts match within 0.01,
// percentages within 0.05, counts exactly. A null expected value must come back as null.
import { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadManifest, RESULTS_DIR } from './lib/types.mjs';
import { readExpected } from './lib/eml.mjs';
import { KINDS, scoreField } from './lib/scoring.mjs';

const { values: args } = parseArgs({ options: { multiplier: { type: 'string', default: '0.5' }, 'usd-per-10k': { type: 'string', default: '1.00' } } });

const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : null);
const quantile = (xs, q) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * q;
  return Math.round(s[Math.floor(i)] + (s[Math.ceil(i)] - s[Math.floor(i)]) * (i - Math.floor(i)));
};
const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const writeCsv = (file, rows) => writeFileSync(file, rows.map((r) => r.map(csvCell).join(',')).join('\n') + '\n');

const manifest = loadManifest();
const byId = Object.fromEntries(manifest.map((m) => [m.id, m]));
const expected = Object.fromEntries(manifest.map((m) => [m.id, readExpected(m)]));
const runs = readdirSync(RESULTS_DIR, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'scored' && !d.name.startsWith('side-') && existsSync(join(RESULTS_DIR, d.name, 'outputs.jsonl')))
  .map((d) => d.name)
  .sort();

const fieldRows = [['run', 'method', 'id', 'type', 'field', 'kind', 'expected', 'actual', 'correct', 'reason']];
const failureRows = [['run', 'id', 'type', 'field', 'expected', 'actual', 'reason', 'case_note']];
const summaryRows = [['run', 'method', 'type', 'documents', 'fields', 'fields_correct', 'field_accuracy_pct', 'documents_all_correct', 'document_accuracy_pct', 'fields_correct_lenient', 'field_accuracy_lenient_pct', 'documents_all_correct_lenient', 'document_accuracy_lenient_pct', 'schema_valid', 'errors']];
const fieldAcc = {}; // method|type|field -> [correct, total]
const outputsByRun = {};
const timingRows = [['run', 'method', 'emails', 'delivery_p50_ms', 'delivery_p90_ms', 'extraction_p50_ms', 'extraction_p90_ms', 'extraction_max_ms', 'arrival_to_json_p50_ms', 'arrival_to_json_p90_ms', 'send_to_webhook_p50_ms', 'send_to_webhook_p90_ms', 'send_to_webhook_max_ms', 'tokens_mean', 'tokens_median', 'tokens_max', 'weighted_tokens_per_email', 'usd_per_100_emails']];
const tokensByType = {};

const readRecords = (dir) => readFileSync(join(RESULTS_DIR, dir, 'outputs.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));

// A failed extraction can be sent again. results/side-retry-<suffix> holds those second attempts;
// they produce an extra "<run>+retry" row set so first-attempt and after-retry results stay separate.
const retryRuns = {};
for (const run of [...runs]) {
  const suffix = run.split('-').pop();
  const retryDir = `side-retry-${suffix}`;
  if (existsSync(join(RESULTS_DIR, retryDir, 'outputs.jsonl'))) {
    const retries = Object.fromEntries(readRecords(retryDir).map((r) => [r.id, r]));
    retryRuns[`${run}+retry`] = readRecords(run).map((r) => (r.error && retries[r.id] ? { ...retries[r.id], run: `${run}+retry`, retried: true } : { ...r, run: `${run}+retry` }));
    runs.splice(runs.indexOf(run) + 1, 0, `${run}+retry`);
  }
}

for (const run of runs) {
  const records = retryRuns[run] ?? readRecords(run);
  outputsByRun[run] = Object.fromEntries(records.map((r) => [r.id, r]));
  const method = records[0]?.method || run;
  const agg = {};
  for (const entry of manifest) {
    const r = outputsByRun[run][entry.id];
    const exp = expected[entry.id];
    const kinds = KINDS[entry.type];
    let allCorrect = true;
    let allLenient = true;
    let correctCount = 0;
    let lenientCount = 0;
    for (const [field, kind] of Object.entries(kinds)) {
      const actual = r?.output ? r.output[field] : undefined;
      const reason = !r || r.error || !r.output ? 'error' : scoreField(kind, exp[field], actual);
      const ok = reason === 'correct';
      if (ok) correctCount++; else allCorrect = false;
      if (ok || reason === 'name_variant') lenientCount++; else allLenient = false;
      fieldRows.push([run, method, entry.id, entry.type, field, kind, exp[field], actual, ok ? 1 : 0, reason]);
      if (!ok) failureRows.push([run, entry.id, entry.type, field, exp[field], actual, reason, byId[entry.id].note]);
      const k = `${method}|${entry.type}|${field}`;
      fieldAcc[k] ??= [0, 0];
      fieldAcc[k][0] += ok ? 1 : 0;
      fieldAcc[k][1] += 1;
    }
    for (const t of [entry.type, 'all']) {
      agg[t] ??= { docs: 0, fields: 0, correct: 0, allCorrect: 0, lenient: 0, allLenient: 0, schemaValid: 0, errors: 0 };
      const a = agg[t];
      a.docs++;
      a.fields += Object.keys(kinds).length;
      a.correct += correctCount;
      a.allCorrect += allCorrect ? 1 : 0;
      a.lenient += lenientCount;
      a.allLenient += allLenient ? 1 : 0;
      a.schemaValid += r && r.output && !r.schema_error ? 1 : 0;
      a.errors += !r || r.error ? 1 : 0;
    }
    if (r?.token_count) {
      const key = `${run}|${entry.type}`;
      (tokensByType[key] ??= []).push(r.token_count);
    }
  }
  for (const t of ['invoice', 'receipt', 'shipping', 'forwarded', 'order', 'ops_report', 'all']) {
    const a = agg[t];
    summaryRows.push([run, method, t, a.docs, a.fields, a.correct, pct(a.correct, a.fields), a.allCorrect, pct(a.allCorrect, a.docs), a.lenient, pct(a.lenient, a.fields), a.allLenient, pct(a.allLenient, a.docs), method === 'regex_baseline' ? '' : a.schemaValid, a.errors]);
  }
  const tokens = records.map((r) => r.token_count).filter(Number.isFinite);
  const mean = tokens.length ? Math.round(tokens.reduce((s, x) => s + x, 0) / tokens.length) : null;
  const weighted = mean ? Math.ceil(mean * Number(args.multiplier)) : null;
  timingRows.push([
    run, method, records.length,
    quantile(records.map((r) => r.delivery_ms), 0.5), quantile(records.map((r) => r.delivery_ms), 0.9),
    quantile(records.map((r) => r.extraction_ms), 0.5), quantile(records.map((r) => r.extraction_ms), 0.9), quantile(records.map((r) => r.extraction_ms), 1),
    quantile(records.map((r) => r.arrival_to_json_ms), 0.5), quantile(records.map((r) => r.arrival_to_json_ms), 0.9),
    quantile(records.map((r) => r.send_to_webhook_ms), 0.5), quantile(records.map((r) => r.send_to_webhook_ms), 0.9), quantile(records.map((r) => r.send_to_webhook_ms), 1),
    mean, quantile(tokens, 0.5), quantile(tokens, 1),
    weighted, weighted ? Math.round(((weighted * 100) / 10_000) * Number(args['usd-per-10k']) * 100) / 100 : null,
  ]);
}

const byFieldRows = [['method', 'type', 'field', 'correct', 'total', 'accuracy_pct']];
for (const [k, [c, n]] of Object.entries(fieldAcc)) byFieldRows.push([...k.split('|'), c, n, pct(c, n)]);

const tokenTypeRows = [['run', 'type', 'emails', 'tokens_mean', 'tokens_max']];
for (const [k, xs] of Object.entries(tokensByType)) tokenTypeRows.push([...k.split('|'), xs.length, Math.round(xs.reduce((s, x) => s + x, 0) / xs.length), Math.max(...xs)]);

// Consistency: how often two runs of the same method returned the same answer per field.
const consistencyRows = [['run_a', 'run_b', 'fields_compared', 'identical_answers', 'identical_pct', 'both_correct', 'both_wrong', 'one_correct']];
const aiRuns = runs.filter((r) => outputsByRun[r][manifest[0].id]?.method === 'mailslurp_ai');
for (let i = 0; i < aiRuns.length; i++) {
  for (let j = i + 1; j < aiRuns.length; j++) {
    if (aiRuns[i].endsWith('+retry') !== aiRuns[j].endsWith('+retry') || aiRuns[i].startsWith('pipeline') || aiRuns[j].startsWith('pipeline')) continue;
    let n = 0, same = 0, bothOk = 0, bothBad = 0, oneOk = 0;
    for (const entry of manifest) {
      const a = outputsByRun[aiRuns[i]][entry.id]?.output || {};
      const b = outputsByRun[aiRuns[j]][entry.id]?.output || {};
      for (const [field, kind] of Object.entries(KINDS[entry.type])) {
        n++;
        const okA = scoreField(kind, expected[entry.id][field], a[field]) === 'correct';
        const okB = scoreField(kind, expected[entry.id][field], b[field]) === 'correct';
        const sameAns = JSON.stringify(a[field] ?? null) === JSON.stringify(b[field] ?? null) || (okA && okB);
        same += sameAns ? 1 : 0;
        bothOk += okA && okB ? 1 : 0;
        bothBad += !okA && !okB ? 1 : 0;
        oneOk += okA !== okB ? 1 : 0;
      }
    }
    consistencyRows.push([aiRuns[i], aiRuns[j], n, same, pct(same, n), bothOk, bothBad, oneOk]);
  }
}

const outDir = join(RESULTS_DIR, 'scored');
mkdirSync(outDir, { recursive: true });
writeCsv(join(outDir, 'field_results.csv'), fieldRows);
writeCsv(join(outDir, 'failures.csv'), failureRows);
writeCsv(join(outDir, 'summary.csv'), summaryRows);
writeCsv(join(outDir, 'by_field.csv'), byFieldRows);
writeCsv(join(outDir, 'timing_and_cost.csv'), timingRows);
writeCsv(join(outDir, 'tokens_by_type.csv'), tokenTypeRows);
writeCsv(join(outDir, 'consistency.csv'), consistencyRows);

console.log('run'.padEnd(16), 'type'.padEnd(11), 'field acc', 'docs all-correct', ' lenient docs');
for (const r of summaryRows.slice(1)) console.log(String(r[0]).padEnd(16), String(r[2]).padEnd(11), `${r[6]}%`.padStart(9), `${r[7]}/${r[3]} (${r[8]}%)`.padStart(16), `${r[11]}/${r[3]}`.padStart(13));
console.log(`\nWrote CSVs to ${outDir}`);
