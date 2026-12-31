import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const definition = JSON.parse(await readFile(new URL('./mailslurp-qa-receipts.swagger.json', import.meta.url)));
const key = process.env.MAILSLURP_API_KEY;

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
const createAction = definition.paths[create].post;
const waitAction = definition.paths[wait].get;
assert.equal(definition.swagger, '2.0');
assert.deepEqual(definition.schemes, ['https']);
assert.deepEqual(definition.securityDefinitions.apiKey, { type: 'apiKey', in: 'header', name: 'x-api-key' });
assert.deepEqual(definition.security, [{ apiKey: [] }]);
for (const [action, status, inputs, outputs] of [
  [createAction, 201, ['expiresIn'], ['id', 'emailAddress']],
  [waitAction, 200, ['inboxId', 'timeout', 'since'], ['id', 'to', 'subject', 'createdAt']],
]) {
  assert.deepEqual(action.parameters.filter(p => p.required && p.in === 'query').map(p => p.name), inputs);
  assert.deepEqual(Object.keys(action.responses[status].schema.properties), outputs);
}
assert.ok(waitAction.responses[408], 'Missing receipt timeout response');
if (process.argv.includes('--check')) {
  console.log('PASS: connector security, required inputs and receipt outputs match the example.');
  process.exit(0);
}
if (!key) throw new Error('Set MAILSLURP_API_KEY to a QA workspace key.');

async function freshInbox() {
  const response = await request('POST', create, { expiresIn: 600000 });
  assert.equal(response.status, 201, 'Inbox creation returned HTTP ' + response.status);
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
