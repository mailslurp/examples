#!/usr/bin/env node
// Runs spaced verification-message attempts against each provider flow and appends one JSON line
// per attempt to results/<run>/attempts.jsonl.
//
//   node src/runner.js --list
//   node src/runner.js --attempts 10 --gap 300
//   node src/runner.js --flows clerk/email-code,appwrite/email-otp --attempts 2 --gap 120
//
// Providers run side by side; attempts against one provider are spaced by --gap seconds plus up to
// --jitter seconds, and never overlap. Keep the gap wide enough for each provider's own limits.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadEnv } from './env.js';
import { createMailSlurp, describeEmail, describeSms, DELIVERY_TIMEOUT_MS, waitForEmail, waitForSms } from './mailbox.js';
import { sleep } from './timing.js';
import supabase from './drivers/supabase.js';
import clerk from './drivers/clerk.js';
import appwrite from './drivers/appwrite.js';
import firebase from './drivers/firebase.js';
import { cognito, sns } from './drivers/playgrounds.js';

loadEnv();
const DRIVERS = [supabase, clerk, appwrite, firebase, cognito, sns];

const { values: args } = parseArgs({
  options: {
    list: { type: 'boolean', default: false },
    flows: { type: 'string', default: '' },
    providers: { type: 'string', default: '' },
    attempts: { type: 'string', default: '10' },
    gap: { type: 'string', default: '300' },
    jitter: { type: 'string', default: '60' },
    timeout: { type: 'string', default: String(DELIVERY_TIMEOUT_MS / 1000) },
    out: { type: 'string', default: '' },
    'allow-over-cap': { type: 'boolean', default: false }
  }
});

function allFlows() {
  const out = [];
  for (const driver of DRIVERS) {
    for (const [name, flow] of Object.entries(driver.flows)) {
      const reason = driver.unavailable() || flow.unavailable?.() || '';
      out.push({ driver, name, flow, id: `${driver.key}/${name}`, reason });
    }
  }
  return out;
}

if (args.list) {
  for (const { id, flow, reason } of allFlows()) {
    console.log(`${id.padEnd(32)} ${flow.channel.padEnd(6)} ${reason ? 'unavailable: ' + reason : 'ready'}`);
  }
  process.exit(0);
}

const wanted = args.flows ? new Set(args.flows.split(',').map(s => s.trim())) : null;
const providers = args.providers ? new Set(args.providers.split(',').map(s => s.trim())) : null;
const selected = allFlows().filter(({ id, driver }) => (!wanted || wanted.has(id)) && (!providers || providers.has(driver.key)));
for (const skipped of selected.filter(f => f.reason)) console.log(`skip ${skipped.id}: ${skipped.reason}`);
const runnable = selected.filter(f => !f.reason);
if (!runnable.length) { console.log('Nothing to run.'); process.exit(0); }

const runId = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = args.out || join('results', runId);
mkdirSync(outDir, { recursive: true });
const attemptsFile = join(outDir, 'attempts.jsonl');
const attempts = Number(args.attempts);
const gapMs = Number(args.gap) * 1000;
const jitterMs = Number(args.jitter) * 1000;
const timeoutMs = Number(args.timeout) * 1000;
writeFileSync(join(outDir, 'run.json'), JSON.stringify({
  run_id: runId, started_at: new Date().toISOString(), runner: process.env.GITHUB_ACTIONS ? 'github-actions' : 'workstation',
  node: process.version, attempts, gap_seconds: gapMs / 1000, jitter_seconds: jitterMs / 1000, timeout_seconds: timeoutMs / 1000,
  flows: runnable.map(f => f.id)
}, null, 2));

const mailslurp = createMailSlurp();
// SMS attempts read texts from the account that owns the receiving number.
const sms = process.env.MAILSLURP_SMS_API_KEY ? createMailSlurp(process.env.MAILSLURP_SMS_API_KEY) : mailslurp;
const ctx = { mailslurp, sms, cleanup: [] };
let stopping = false;
process.on('SIGINT', () => { stopping = true; console.log('Stopping after the current attempts...'); });

const ms = (a, b) => (a && b ? new Date(a).getTime() - new Date(b).getTime() : null);

async function attempt(entry, index) {
  const { driver, name, flow, id } = entry;
  const row = { run_id: runId, provider: driver.provider, flow: name, flow_label: flow.label, channel: flow.channel, attempt: index + 1 };
  let triggered;
  try {
    triggered = await flow.trigger(ctx);
  } catch (error) {
    Object.assign(row, { status: 'trigger_error', error: String(error.message ?? error).slice(0, 200), attempted_at: new Date().toISOString() });
    return row;
  }
  const { triggerStartedAt, triggerReturnedAt } = triggered;
  Object.assign(row, {
    attempted_at: triggerStartedAt.toISOString(),
    trigger_returned_at: triggerReturnedAt.toISOString(),
    trigger_ms: triggerReturnedAt - triggerStartedAt
  });
  let code = null;
  try {
    const message = flow.channel === 'sms'
      ? await waitForSms(sms, triggered.phoneNumberId, triggerStartedAt, timeoutMs)
      : await waitForEmail(mailslurp, triggered.inboxId, triggerStartedAt, timeoutMs);
    const waitReturnedAt = new Date();
    row.wait_returned_at = waitReturnedAt.toISOString();
    if (!message) {
      row.status = 'timeout';
    } else {
      const details = flow.channel === 'sms'
        ? describeSms(message, { codePattern: flow.codePattern, country: triggered.country })
        : await describeEmail(mailslurp, message, { codePattern: flow.codePattern, linkMatcher: triggered.linkMatcher ?? flow.linkMatcher });
      const { _sample: sample, ...fields } = details;
      Object.assign(row, fields);
      row.status = 'delivered';
      const samplePath = join(outDir, 'samples', `${driver.key}-${name}.json`);
      if (sample && !existsSync(samplePath)) {
        mkdirSync(join(outDir, 'samples'), { recursive: true });
        writeFileSync(samplePath, JSON.stringify({ provider: driver.provider, flow: name, ...sample }, null, 2));
      }
      row.latency_ms = ms(row.received_at, row.trigger_returned_at);
      row.latency_from_start_ms = ms(row.received_at, row.attempted_at);
      row.observed_ms = ms(row.wait_returned_at, row.trigger_returned_at);
      row.header_to_received_ms = row.sent_header_at ? ms(row.received_at, row.sent_header_at) : null;
      if (flow.channel === 'sms' && flow.codePattern) code = (message.body.match(flow.codePattern) ?? [])[0] ?? null;
    }
  } catch (error) {
    Object.assign(row, { status: 'receive_error', error: String(error.message ?? error).slice(0, 200) });
  } finally {
    try { await triggered.after?.(code); } catch (error) { row.after_error = String(error.message ?? error).slice(0, 200); }
    try { await triggered.cleanup?.(); } catch { /* best effort */ }
  }
  return row;
}

function log(row) {
  const detail = row.status === 'delivered'
    ? `${row.latency_ms} ms, code ${row.code_length || '-'}, ${row.sender_domain || row.sms_sender || ''}`
    : row.error ?? '';
  console.log(`${new Date().toISOString()} ${row.provider}/${row.flow} #${row.attempt} ${row.status} ${detail}`);
}

// One queue per provider. Flows take turns so each flow's attempts spread across the whole run.
async function runProvider(entries) {
  const plan = [];
  for (let i = 0; i < attempts; i++) {
    for (const entry of entries) {
      const cap = entry.flow.maxAttemptsPerRun;
      if (cap && i >= cap && !args['allow-over-cap']) continue;
      plan.push([entry, i]);
    }
  }
  let next = Date.now() + Math.random() * jitterMs;
  for (const [entry, index] of plan) {
    if (stopping) break;
    const wait = next - Date.now();
    if (wait > 0) await sleep(wait);
    if (stopping) break;
    const started = Date.now();
    const row = await attempt(entry, index);
    appendFileSync(attemptsFile, JSON.stringify(row) + '\n');
    log(row);
    // A rate-limit response means we are too close to the provider's limit: stop this provider.
    if (row.status === 'trigger_error' && /\b429\b|rate.?limit|too many/i.test(row.error ?? '')) {
      console.log(`${entry.driver.provider}: rate limited, skipping its remaining attempts in this run.`);
      break;
    }
    next = Math.max(started + gapMs, Date.now()) + Math.random() * jitterMs;
  }
}

const byProvider = new Map();
for (const entry of runnable) {
  if (!byProvider.has(entry.driver.key)) byProvider.set(entry.driver.key, []);
  byProvider.get(entry.driver.key).push(entry);
}
console.log(`Run ${runId}: ${runnable.map(f => f.id).join(', ')}; ${attempts} attempts each; results in ${attemptsFile}`);
try {
  await Promise.all([...byProvider.values()].map(runProvider));
} finally {
  for (const task of ctx.cleanup.reverse()) { try { await task(); } catch { /* best effort */ } }
}
console.log(`Done. Summarise with: node src/summarize.js ${attemptsFile}`);
