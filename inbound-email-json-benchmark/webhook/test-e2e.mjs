// End-to-end check for the webhook receivers. Start a receiver and a public tunnel first:
//
//   AI_TRANSFORM_ID=<printed below> node webhook/node/server.mjs      (or python3 webhook/python/server.py)
//   cloudflared tunnel --url http://localhost:8080
//
// Then run:  node webhook/test-e2e.mjs --public-url https://<tunnel>.trycloudflare.com --receiver node
//
// Because the receiver needs the transformer ID at start-up, run with --setup first: it creates
// the transformer, prints its ID and saves the setup to webhook/.e2e-setup.json. The main run
// then creates two inboxes:
//   A: NEW_EMAIL webhook -> the receiver calls AI extraction itself
//   B: AI transformer mapping + NEW_AI_TRANSFORM_RESULT webhook -> MailSlurp extracts, the receiver saves
// sends one invoice to each, waits for both lines in results.jsonl and deletes everything.
import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { client, sleep } from '../src/lib/mailslurp.mjs';
import { loadInstructions, loadManifest, loadSchema } from '../src/lib/types.mjs';
import { readCorpusEmail, readExpected } from '../src/lib/eml.mjs';

const { values: args } = parseArgs({ options: { setup: { type: 'boolean' }, cleanup: { type: 'boolean' }, 'public-url': { type: 'string' }, receiver: { type: 'string', default: 'node' } } });
const api = client();
const SETUP = new URL('./.e2e-setup.json', import.meta.url);

if (args.setup) {
  const t = await api('/ai/transformer', { method: 'POST', body: { name: 'inbound-json webhook e2e invoice', instructions: [loadInstructions('invoice')], outputSchema: loadSchema('invoice') } });
  writeFileSync(SETUP, JSON.stringify({ transformerId: t.id }));
  console.log(`AI_TRANSFORM_ID=${t.id}`);
  process.exit(0);
}
const { transformerId } = JSON.parse(readFileSync(SETUP, 'utf8'));
if (args.cleanup) {
  await api(`/ai/transformer/${transformerId}`, { method: 'DELETE' }).catch(() => {});
  rmSync(SETUP);
  console.log('deleted transformer');
  process.exit(0);
}

const resultsFile = new URL(`./${args.receiver}/results.jsonl`, import.meta.url);
const before = existsSync(resultsFile) ? readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean).length : 0;
const hook = `${args['public-url'].replace(/\/$/, '')}/`;
const created = { inboxes: [], webhooks: [], mappings: [] };
try {
  const sender = await api('/inboxes', { method: 'POST', params: { expiresIn: 3600_000 } });
  const a = await api('/inboxes', { method: 'POST', params: { expiresIn: 3600_000 } });
  const b = await api('/inboxes', { method: 'POST', params: { expiresIn: 3600_000 } });
  created.inboxes.push(sender.id, a.id, b.id);
  created.webhooks.push((await api(`/inboxes/${a.id}/webhooks`, { method: 'POST', body: { url: hook, eventName: 'NEW_EMAIL' } })).id);
  const mapping = await api('/ai/transformer/mappings', { method: 'POST', body: { aiTransformId: transformerId, entityType: 'INBOX', entityId: b.id, contentSelector: 'BODY_ATTACHMENTS', triggerSelector: 'PER_MESSAGE' } });
  created.mappings.push(mapping.id);
  created.webhooks.push((await api(`/ai-transformers/${transformerId}/webhooks`, { method: 'POST', body: { url: hook, eventName: 'NEW_AI_TRANSFORM_RESULT' } })).id);

  const entries = loadManifest().filter((e) => ['inv-01', 'inv-04'].includes(e.id));
  const targets = { 'inv-01': a, 'inv-04': b };
  const start = Date.now();
  for (const entry of entries) {
    const email = await readCorpusEmail(entry);
    const ids = [];
    for (const att of email.attachments) ids.push(...(await api('/attachments', { method: 'POST', body: { base64Contents: att.content.toString('base64'), contentType: att.contentType, filename: att.filename } })));
    await api(`/inboxes/${sender.id}/confirm`, { method: 'POST', body: { to: [targets[entry.id].emailAddress], subject: email.subject, fromName: email.fromName, bodyParts: [{ contentType: 'text/plain', contentBody: email.text }, ...(email.html ? [{ contentType: 'text/html', contentBody: email.html }] : [])], attachments: ids } });
  }
  let lines = [];
  while (Date.now() - start < 180_000) {
    lines = existsSync(resultsFile) ? readFileSync(resultsFile, 'utf8').trim().split('\n').filter(Boolean).slice(before).map((l) => JSON.parse(l)) : [];
    if (lines.length >= 2) break;
    await sleep(1000);
  }
  const elapsed = Date.now() - start;
  const report = { receiver: args.receiver, seconds: Math.round(elapsed / 100) / 10, events: lines.map((l) => l.event), checks: [] };
  for (const l of lines) {
    const id = l.event === 'NEW_EMAIL' ? 'inv-01' : 'inv-04';
    const exp = readExpected(entries.find((e) => e.id === id));
    report.checks.push({ id, event: l.event, invoice_number: l.json.invoice_number, total: l.json.total, matches: l.json.invoice_number === exp.invoice_number && l.json.total === exp.total });
  }
  console.log(JSON.stringify(report, null, 2));
  writeFileSync(new URL(`./${args.receiver}/e2e-report.json`, import.meta.url), JSON.stringify(report, null, 2) + '\n');
  if (lines.length < 2 || !report.checks.every((c) => c.matches)) process.exitCode = 1;
} finally {
  for (const id of created.webhooks) await api(`/webhooks/${id}`, { method: 'DELETE' }).catch(() => {});
  for (const id of created.mappings) await api(`/ai/transformer/mappings/${id}`, { method: 'DELETE' }).catch(() => {});
  for (const id of created.inboxes) await api(`/inboxes/${id}`, { method: 'DELETE' }).catch(() => {});
}
