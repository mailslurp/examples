import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const definition = JSON.parse(await readFile(new URL('./mailslurp-qa-receipts.swagger.json', import.meta.url)));
const key = process.env.MAILSLURP_API_KEY;
if (!key) throw new Error('Set MAILSLURP_API_KEY to a QA workspace key.');

const api = new URL('https://' + definition.host);
assert.equal(api.origin, 'https://api.mailslurp.com');
async function request(method, path, query = {}, body) {
  const url = new URL(path, api);
  url.search = new URLSearchParams(query);
  return fetch(url, {
    method,
    redirect: 'error',
    headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(75_000),
  });
}

const create = '/inboxes';
const wait = '/waitForLatestEmail';
assert.equal(definition.paths[create].post.operationId, 'CreateReceiptInbox');
assert.equal(definition.paths[wait].get.operationId, 'WaitForNotification');
async function freshInbox() {
  const response = await request('POST', create, { expiresIn: 600000 });
  assert.ok(response.ok, 'Inbox creation returned HTTP ' + response.status);
  const inbox = await response.json();
  assert.ok(inbox.id && inbox.emailAddress);
  return inbox;
}

const [sender, recipient, empty] = await Promise.all([freshInbox(), freshInbox(), freshInbox()]);
const since = new Date().toISOString();
const subject = 'QA notification ' + randomUUID();
const send = await request('POST', '/inboxes/' + sender.id, {}, {
  to: [recipient.emailAddress], subject, body: 'Notification for the receipt example.',
});
assert.ok(send.ok, 'Send returned HTTP ' + send.status);

const delivered = await request('GET', wait, { inboxId: recipient.id, timeout: 60000, since });
assert.equal(delivered.status, 200);
const email = await delivered.json();
assert.ok(email.to.includes(recipient.emailAddress), 'Recipient mismatch');
assert.ok(email.subject === subject, 'Subject mismatch');
assert.ok(Date.parse(email.createdAt) >= Date.parse(since), 'Message predates the run');
console.log('PASS: received the expected notification at the designated address.');

const missing = await request('GET', wait, { inboxId: empty.id, timeout: 5000, since });
assert.equal(missing.status, 408, 'Expected the empty inbox to time out');
console.log('PASS: the empty inbox returned HTTP 408.');
