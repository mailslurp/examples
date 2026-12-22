// Generates the test set: one .eml per email, its attachments as separate files, and the
// expected JSON. Output is deterministic, so regenerating gives the same corpus.
//
//   node src/generate.mjs
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import MailComposer from 'nodemailer/lib/mail-composer/index.js';
import { invoices } from './corpus/invoices.mjs';
import { receipts } from './corpus/receipts.mjs';
import { shipping } from './corpus/shipping.mjs';
import { forwarded } from './corpus/forwarded.mjs';
import { orders } from './corpus/orders.mjs';
import { opsReports } from './corpus/ops_reports.mjs';
import { CORPUS_DIR, schemaValidator, TYPES } from './lib/types.mjs';

const SETS = { invoice: invoices, receipt: receipts, shipping, forwarded, order: orders, ops_report: opsReports };
const TO = 'Northwind Supply intake <intake@northwind-supply.example>';
function buildEml(msg, id, index) {
  const sent = new Date(Date.UTC(2026, 2, 1 + (index % 28), 9, index % 60, 0));
  const mail = new MailComposer({
    from: msg.from,
    to: TO,
    subject: msg.subject,
    date: sent,
    messageId: `<${id}@corpus.northwind-supply.example>`,
    text: msg.text,
    ...(msg.html ? { html: msg.html } : {}),
    attachments: msg.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content })),
    headers: { 'X-Benchmark-Id': id },
  });
  // A fixed MIME boundary keeps the output byte-for-byte stable between runs.
  const node = mail.compile();
  node.baseBoundary = id.replace(/[^a-z0-9]/gi, '');
  return new Promise((resolve, reject) => node.build((err, buf) => (err ? reject(err) : resolve(buf))));
}

rmSync(CORPUS_DIR, { recursive: true, force: true });
const manifest = [];
let index = 0;
for (const type of TYPES) {
  const invalid = schemaValidator(type);
  for (const doc of SETS[type]) {
    const msg = await doc.render(doc.expected);
    const problem = invalid(doc.expected);
    if (problem) throw new Error(`${doc.id} expected JSON fails the ${type} schema: ${problem}`);
    const dir = join(CORPUS_DIR, type, doc.id);
    mkdirSync(join(dir, 'attachments'), { recursive: true });
    const eml = await buildEml(msg, doc.id, index++);
    writeFileSync(join(dir, 'message.eml'), eml);
    writeFileSync(join(dir, 'expected.json'), JSON.stringify(doc.expected, null, 2) + '\n');
    for (const a of msg.attachments) writeFileSync(join(dir, 'attachments', a.filename), a.content);
    if (!msg.attachments.length) rmSync(join(dir, 'attachments'), { recursive: true });
    manifest.push({
      id: doc.id,
      type,
      subject: msg.subject,
      from: msg.from,
      attachments: msg.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, bytes: a.content.length })),
      hasHtml: Boolean(msg.html),
      fields: Object.keys(doc.expected).length,
      note: doc.note,
    });
  }
}
writeFileSync(join(CORPUS_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
const fields = manifest.reduce((n, m) => n + m.fields, 0);
console.log(`Wrote ${manifest.length} emails (${fields} expected fields, ${manifest.filter((m) => m.attachments.length).length} with attachments) to ${CORPUS_DIR}`);
