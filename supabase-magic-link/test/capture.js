import { MailSlurp } from 'mailslurp-client';
import { verificationLink, messageLinks } from './links.js';

export async function api(path, method = 'GET', body) {
  const apiKey = process.env.MAILSLURP_API_KEY;
  if (!apiKey) throw new Error('Set MAILSLURP_API_KEY in the test runner.');
  const response = await fetch('https://api.mailslurp.com' + path, {
    method, headers: { 'x-api-key': apiKey, 'content-type': 'application/json' },
    body: JSON.stringify(body), redirect: 'error', signal: AbortSignal.timeout(45000)
  });
  if (!response.ok) throw Object.assign(new Error('MailSlurp ' + method + ' failed with HTTP ' + response.status), { status: response.status });
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

export async function checkSandbox({ inboxId, sender }) {
  if (!/^[0-9a-f-]{36}$/.test(inboxId)) throw new Error('Invalid inbox ID');
  const inbox = await api('/inboxes/' + inboxId);
  if (inbox.id !== inboxId || inbox.virtualInbox !== true || inbox.emailAddress !== sender)
    throw new Error('Use the virtual inbox address as the Supabase Auth sender.');
}

export async function capture({ inboxId, sender, project, preview, to }, since, action) {
  const mail = new MailSlurp({ apiKey: process.env.MAILSLURP_API_KEY });
  const timeout = 30000;
  const query = new URLSearchParams({ to, since: since.toISOString(), timeout });
  const sent = typeof mail.inboxController.waitForCapturedEmail === 'function'
    ? await mail.inboxController.waitForCapturedEmail({ inboxId, to, since, timeout })
    : await api('/inboxes/' + inboxId + '/sent/wait-for-captured?' + query);
  if (!sent.id || sent.inboxId !== inboxId || sent.virtualSend !== true ||
      sent.transport === 'SANDBOX_LOCAL' || sent.to?.length !== 1 || sent.to[0] !== to ||
      ![sent.sender?.emailAddress, sent.from].includes(sender) ||
      !(Date.parse(sent.createdAt) >= since.getTime()))
    throw new Error('Unexpected capture envelope or timestamp');
  const subject = { signup: /confirm/i, magiclink: /magic link|sign-in link/i, recovery: /reset/i }[action];
  if (!subject.test(sent.subject)) throw new Error('Unexpected Auth template subject');
  const { content } = await mail.sentController.getRawSentEmailJson({ emailId: sent.id });
  if (!content) throw new Error('Missing captured message body');
  const url = verificationLink(messageLinks(content), project, preview + '/', [action]);
  return { id: sent.id, url };
}

export async function checkIsolation({ inboxId }, recipient, ids) {
  const query = new URLSearchParams({ inboxId, recipient, capturedOnly: true, size: 10 });
  const page = await api('/sent/search?' + query);
  // This endpoint uses offset pagination with totalElements = -1. The full
  // expected result fits in one page, so compare rows, including the empty case.
  if (page.content?.length !== ids.length ||
      !ids.every(id => page.content.some(row => row.id === id && row.inboxId === inboxId)))
    throw new Error('Capture search did not match the expected sandbox and recipient');
}
