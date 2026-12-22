// Sends every corpus email from one MailSlurp inbox to a fresh receiving inbox, waits for it
// to arrive, then asks MailSlurp AI extraction for JSON using the schema for its type.
//
//   MAILSLURP_API_KEY=... node src/run.mjs --run invoke-r1 [--only inv-01,rcp-02] [--concurrency 3] [--content-selector BODY_ATTACHMENTS]
//
// Writes results/<run>/outputs.jsonl (one line per email) and results/<run>/run.json.
import { mkdirSync, writeFileSync, appendFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { client, pool } from './lib/mailslurp.mjs';
import { loadInstructions, loadManifest, loadSchema, RESULTS_DIR, schemaValidator } from './lib/types.mjs';
import { readCorpusEmail } from './lib/eml.mjs';

const { values: args } = parseArgs({ options: { run: { type: 'string' }, only: { type: 'string' }, concurrency: { type: 'string', default: '3' }, 'content-selector': { type: 'string', default: 'BODY_ATTACHMENTS' } } });
if (!args.run) throw new Error('Pass --run <name>, for example --run invoke-r1');
const api = client();
const outDir = join(RESULTS_DIR, args.run);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const outFile = join(outDir, 'outputs.jsonl');

let entries = loadManifest();
if (args.only) entries = entries.filter((e) => args.only.split(',').includes(e.id));
const types = [...new Set(entries.map((e) => e.type))];
const startedAt = new Date().toISOString();
const models = await api('/ai/models');

// One reusable transformer per document type: instructions plus the output schema.
const transformers = {};
for (const type of types) {
  const t = await api('/ai/transformer', {
    method: 'POST',
    body: { name: `inbound-json-benchmark ${type}`, instructions: [loadInstructions(type)], outputSchema: loadSchema(type) },
  });
  transformers[type] = t.id;
}
const sender = await api('/inboxes', { method: 'POST', params: { name: 'Benchmark sender', expiresIn: 3 * 3600_000 } });

async function processEmail(entry) {
  const record = { run: args.run, method: 'mailslurp_ai', id: entry.id, type: entry.type };
  let inbox;
  try {
    const email = await readCorpusEmail(entry);
    inbox = await api('/inboxes', { method: 'POST', params: { expiresIn: 3600_000 } });
    const attachmentIds = [];
    for (const a of email.attachments) {
      const ids = await api('/attachments', { method: 'POST', body: { base64Contents: a.content.toString('base64'), contentType: a.contentType, filename: a.filename } });
      attachmentIds.push(...ids);
    }
    const bodyParts = [{ contentType: 'text/plain', contentBody: email.text }];
    if (email.html) bodyParts.push({ contentType: 'text/html', contentBody: email.html });

    const sentAt = Date.now();
    await api(`/inboxes/${sender.id}/confirm`, {
      method: 'POST',
      body: { to: [inbox.emailAddress], subject: email.subject, fromName: email.fromName, bodyParts, attachments: attachmentIds, customHeaders: { 'X-Benchmark-Id': entry.id } },
    });
    const received = await api('/waitForLatestEmail', { params: { inboxId: inbox.id, timeout: 120_000 } });
    const arrivedAt = Date.now();
    record.delivery_ms = arrivedAt - sentAt;
    record.attachments_received = received.attachments?.length ?? 0;

    const extractStart = Date.now();
    try {
      const res = await api('/ai/transformer/invoke', {
        method: 'POST',
        body: { aiTransformId: transformers[entry.type], entityType: 'EMAIL', entityId: received.id, contentSelector: args['content-selector'], saveResults: false },
        retries: 0,
      });
      record.extraction_ms = Date.now() - extractStart;
      record.arrival_to_json_ms = Date.now() - arrivedAt;
      record.token_count = res.tokenCount ?? null;
      record.output = res.result ?? null;
      record.schema_error = res.result ? schemaValidator(entry.type)(res.result) : 'no result';
    } catch (err) {
      record.extraction_ms = Date.now() - extractStart;
      record.error = String(err.message || err);
    }
  } catch (err) {
    record.error = String(err.message || err);
  } finally {
    if (inbox) await api(`/inboxes/${inbox.id}`, { method: 'DELETE' }).catch(() => {});
  }
  appendFileSync(outFile, JSON.stringify(record) + '\n');
  console.log(`${record.id.padEnd(7)} ${record.error ? 'ERROR ' + record.error.slice(0, 120) : `ok  delivery ${record.delivery_ms} ms, extraction ${record.extraction_ms} ms, ${record.token_count} tokens`}`);
  return record;
}

let records;
try {
  records = await pool(entries, Number(args.concurrency), processEmail);
} finally {
  for (const id of Object.values(transformers)) await api(`/ai/transformer/${id}`, { method: 'DELETE' }).catch(() => {});
  await api(`/inboxes/${sender.id}`, { method: 'DELETE' }).catch(() => {});
}
const meta = {
  run: args.run,
  method: 'mailslurp_ai',
  endpoint: `POST /ai/transformer/invoke (entityType EMAIL, contentSelector ${args['content-selector']})`,
  models,
  emails: records.length,
  errors: records.filter((r) => r.error).length,
  concurrency: Number(args.concurrency),
  startedAt,
  finishedAt: new Date().toISOString(),
};
writeFileSync(join(outDir, 'run.json'), JSON.stringify(meta, null, 2) + '\n');
console.log(`Done: ${meta.emails} emails, ${meta.errors} errors -> ${outFile}`);
