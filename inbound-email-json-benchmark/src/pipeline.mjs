// The hands-off version: each document type gets its own MailSlurp inbox with an AI
// transformer mapped to it. Every email that arrives is extracted automatically and the JSON
// result is pushed to a webhook. This script runs the webhook receiver itself, so it needs a
// public URL that forwards to --port (for example a cloudflared quick tunnel).
//
//   cloudflared tunnel --url http://localhost:8787
//   MAILSLURP_API_KEY=... node src/pipeline.mjs --run pipeline-r3 --public-url https://<tunnel>.trycloudflare.com
import http from 'node:http';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { client, sleep } from './lib/mailslurp.mjs';
import { loadInstructions, loadManifest, loadSchema, RESULTS_DIR, schemaValidator } from './lib/types.mjs';
import { readCorpusEmail } from './lib/eml.mjs';
import { exportResults } from '../recipes/export-results.mjs';

const { values: args } = parseArgs({
  options: {
    run: { type: 'string', default: 'pipeline' },
    'public-url': { type: 'string' },
    port: { type: 'string', default: '8787' },
    only: { type: 'string' },
    'gap-ms': { type: 'string', default: '1500' },
    'wait-minutes': { type: 'string', default: '10' },
    keep: { type: 'boolean', default: false },
  },
});
if (!args['public-url']) throw new Error('Pass --public-url (a public HTTPS URL that forwards to --port)');
const api = client();
const outDir = join(RESULTS_DIR, args.run);
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// 1. A tiny webhook receiver that records each delivery and when it arrived.
const deliveries = [];
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    if (req.method === 'POST' && req.url === '/hook') {
      deliveries.push({ receivedAt: Date.now(), messageId: req.headers['x-message-id'], signature: req.headers['x-signature'], event: req.headers['x-event'], payload: JSON.parse(body || '{}') });
      res.writeHead(200).end('ok');
    } else res.writeHead(404).end();
  });
});
await new Promise((r) => server.listen(Number(args.port), r));

let entries = loadManifest();
if (args.only) entries = entries.filter((e) => args.only.split(',').includes(e.id));
const types = [...new Set(entries.map((e) => e.type))];
const created = { transformers: [], mappings: [], webhooks: [], inboxes: [] };
const inboxFor = {};
const startedAt = new Date().toISOString();

try {
  // 2. Transformer, intake inbox, mapping and result webhook for each document type.
  for (const type of types) {
    const transformer = await api('/ai/transformer', { method: 'POST', body: { name: `inbound-json-benchmark ${type}`, instructions: [loadInstructions(type)], outputSchema: loadSchema(type) } });
    created.transformers.push(transformer.id);
    const inbox = await api('/inboxes', { method: 'POST', params: { name: `Benchmark ${type} intake`, expiresIn: 6 * 3600_000 } });
    created.inboxes.push(inbox.id);
    inboxFor[type] = inbox;
    const mapping = await api('/ai/transformer/mappings', {
      method: 'POST',
      body: { name: `${type} intake`, aiTransformId: transformer.id, entityType: 'INBOX', entityId: inbox.id, contentSelector: 'BODY_ATTACHMENTS', triggerSelector: 'PER_MESSAGE' },
    });
    created.mappings.push(mapping.id);
    const webhook = await api(`/ai-transformers/${transformer.id}/webhooks`, {
      method: 'POST',
      body: { url: `${args['public-url'].replace(/\/$/, '')}/hook`, eventName: 'NEW_AI_TRANSFORM_RESULT', name: `benchmark ${type} results` },
    });
    created.webhooks.push(webhook.id);
  }
  const sender = await api('/inboxes', { method: 'POST', params: { name: 'Benchmark sender', expiresIn: 6 * 3600_000 } });
  created.inboxes.push(sender.id);

  // 3. Send every email to the intake inbox for its type.
  const sentAt = {};
  for (const entry of entries) {
    const email = await readCorpusEmail(entry);
    const attachmentIds = [];
    for (const a of email.attachments) {
      attachmentIds.push(...(await api('/attachments', { method: 'POST', body: { base64Contents: a.content.toString('base64'), contentType: a.contentType, filename: a.filename } })));
    }
    const bodyParts = [{ contentType: 'text/plain', contentBody: email.text }];
    if (email.html) bodyParts.push({ contentType: 'text/html', contentBody: email.html });
    sentAt[entry.id] = Date.now();
    await api(`/inboxes/${sender.id}/confirm`, {
      method: 'POST',
      body: { to: [inboxFor[entry.type].emailAddress], subject: email.subject, fromName: email.fromName, bodyParts, attachments: attachmentIds, customHeaders: { 'X-Benchmark-Id': entry.id } },
    });
    console.log(`sent ${entry.id}`);
    await sleep(Number(args['gap-ms']));
  }

  // 4. Wait for one result webhook per email.
  const deadline = Date.now() + Number(args['wait-minutes']) * 60_000;
  while (new Set(deliveries.map((d) => d.payload.aiTransformResultId)).size < entries.length && Date.now() < deadline) {
    await sleep(2000);
  }
  console.log(`${deliveries.length} webhook deliveries received`);

  // 5. Match each delivery to its email, check the signature and record the timings.
  const records = {};
  for (const d of deliveries) {
    const resultId = d.payload.aiTransformResultId;
    const result = await api(`/ai/transformer/results/${resultId}`);
    const email = await api(`/emails/${result.emailId}`);
    const id = email.headers?.['X-Benchmark-Id'] ?? email.headers?.['x-benchmark-id'];
    const entry = entries.find((e) => e.id === id);
    if (!entry) continue;
    if (records[id]) { records[id].duplicate_deliveries = (records[id].duplicate_deliveries || 0) + 1; continue; }
    const { isValid } = await api('/webhooks/verify', { method: 'POST', body: { messageId: d.messageId, signature: d.signature } });
    records[id] = {
      run: args.run,
      method: 'mailslurp_ai',
      mode: 'pipeline_webhook',
      id,
      type: entry.type,
      send_to_webhook_ms: d.receivedAt - sentAt[id],
      arrival_to_result_ms: new Date(result.createdAt) - new Date(email.createdAt),
      signature_valid: isValid,
      payload_contains_result: typeof d.payload.result === 'string',
      output: result.value ?? null,
      schema_error: result.value ? schemaValidator(entry.type)(result.value) : 'no result',
    };
  }
  for (const entry of entries) {
    if (!records[entry.id]) records[entry.id] = { run: args.run, method: 'mailslurp_ai', mode: 'pipeline_webhook', id: entry.id, type: entry.type, error: 'no webhook received before the deadline' };
  }
  writeFileSync(join(outDir, 'outputs.jsonl'), entries.map((e) => JSON.stringify(records[e.id])).join('\n') + '\n');
  if (deliveries[0]) {
    const sample = structuredClone(deliveries[0].payload);
    for (const k of ['userId', 'webhookId', 'aiTransformId', 'aiTransformMappingId', 'entityId', 'aiTransformResultId', 'messageId']) if (sample[k]) sample[k] = `<${k}>`;
    writeFileSync(join(outDir, 'sample-webhook-payload.json'), JSON.stringify(sample, null, 2) + '\n');
  }
  writeFileSync(join(outDir, 'run.json'), JSON.stringify({
    run: args.run, method: 'mailslurp_ai', mode: 'inbox mapping (BODY_ATTACHMENTS, PER_MESSAGE) + NEW_AI_TRANSFORM_RESULT webhook',
    emails: entries.length, webhookDeliveries: deliveries.length, gapMs: Number(args['gap-ms']), startedAt, finishedAt: new Date().toISOString(),
  }, null, 2) + '\n');
  console.log(`Wrote ${join(outDir, 'outputs.jsonl')}`);

  // 6. The same results as a spreadsheet: one CSV export per transformer.
  for (const [i, type] of types.entries()) {
    try {
      writeFileSync(join(outDir, `export-${type}.csv`), await exportResults(api, created.transformers[i]));
    } catch (err) {
      console.log(`CSV export for ${type} failed: ${err.message}`);
    }
  }
} finally {
  if (!args.keep) {
    for (const id of created.webhooks) await api(`/webhooks/${id}`, { method: 'DELETE' }).catch(() => {});
    for (const id of created.mappings) await api(`/ai/transformer/mappings/${id}`, { method: 'DELETE' }).catch(() => {});
    for (const id of created.transformers) await api(`/ai/transformer/${id}`, { method: 'DELETE' }).catch(() => {});
    for (const id of created.inboxes) await api(`/inboxes/${id}`, { method: 'DELETE' }).catch(() => {});
  } else {
    writeFileSync(join(outDir, 'kept-resources.json'), JSON.stringify(created, null, 2));
  }
  server.close();
}
