// Creates a receiving inbox and sends it one sample invoice email with its PDF attached, so the
// Python and curl examples have something to extract. Prints the inbox and email IDs.
//
//   MAILSLURP_API_KEY=... node quickstart/send-sample.mjs [inv-04]
import { client } from '../src/lib/mailslurp.mjs';
import { loadManifest } from '../src/lib/types.mjs';
import { readCorpusEmail } from '../src/lib/eml.mjs';

const api = client();
const entry = loadManifest().find((e) => e.id === (process.argv[2] || 'inv-04'));
const email = await readCorpusEmail(entry);

const sender = await api('/inboxes', { method: 'POST', params: { expiresIn: 3600_000 } });
const inbox = await api('/inboxes', { method: 'POST', params: { name: 'Invoice intake', expiresIn: 3600_000 } });
const attachmentIds = [];
for (const a of email.attachments) {
  const ids = await api('/attachments', { method: 'POST', body: { base64Contents: a.content.toString('base64'), contentType: a.contentType, filename: a.filename } });
  attachmentIds.push(...ids);
}
await api(`/inboxes/${sender.id}/confirm`, {
  method: 'POST',
  body: {
    to: [inbox.emailAddress],
    subject: email.subject,
    fromName: email.fromName,
    bodyParts: [{ contentType: 'text/plain', contentBody: email.text }, { contentType: 'text/html', contentBody: email.html }],
    attachments: attachmentIds,
  },
});
const received = await api('/waitForLatestEmail', { params: { inboxId: inbox.id, timeout: 60_000 } });
console.log(`INBOX_ID=${inbox.id}\nEMAIL_ID=${received.id}\nSENDER_ID=${sender.id}`);
