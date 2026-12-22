// testmail.app: every address in your namespace already exists ({namespace}.{tag}@inbox.testmail.app),
// so each test invents a tag and asks the JSON API for mail with that tag. Live queries wait for the
// first matching email. There is no delete call: messages expire with the namespace's retention.
// Docs: https://testmail.app/docs/
//
// NOT YET RUN: written against the public docs. It has not been run against a live account yet.
// Set TESTMAIL_API_KEY and TESTMAIL_NAMESPACE to run it.
import { linksFromHtml, randomLabel, requireEnv, type EmailTestingAdapter, type ReceivedEmail } from '../adapter.js';

interface TestmailEmail {
  id?: string;
  oid?: string;
  tag: string;
  to?: string;
  from: string;
  subject: string;
  text?: string;
  html?: string;
  timestamp: number;
  attachments?: { filename: string; contentType: string; size: number }[];
}

export function testmail(): EmailTestingAdapter {
  const { TESTMAIL_API_KEY, TESTMAIL_NAMESPACE } = requireEnv('testmail.app', ['TESTMAIL_API_KEY', 'TESTMAIL_NAMESPACE']);
  const received = new Map<string, TestmailEmail>();
  const email = (e: ReceivedEmail) => received.get(e.id)!;

  return {
    name: 'testmail.app',
    receives: 'internet',

    async createAddress() {
      const tag = randomLabel();
      return { address: `${TESTMAIL_NAMESPACE}.${tag}@inbox.testmail.app`, ref: tag };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const query = new URLSearchParams({
        apikey: TESTMAIL_API_KEY,
        namespace: TESTMAIL_NAMESPACE,
        tag: inbox.ref,
        timestamp_from: String(since.getTime()),
        livequery: 'true',
      });
      // A live query long-polls and answers with a 307 back to itself about once a minute;
      // fetch follows those redirects, and the abort signal enforces our own timeout.
      const response = await fetch(`https://api.testmail.app/api/json?${query}`, { signal: AbortSignal.timeout(timeoutMs) });
      const body = await response.json();
      if (body.result !== 'success') throw new Error(`testmail.app: ${body.message}`);
      const match = (body.emails as TestmailEmail[]).find((e) => e.subject.includes(subjectIncludes));
      if (!match) throw new Error('testmail.app returned mail for this tag, but none with the expected subject');
      const id = match.id ?? match.oid ?? `${match.tag}-${match.timestamp}`;
      received.set(id, match);
      // The recipient comes back as the tag the message was delivered to.
      const to = match.to ? [match.to] : [`${TESTMAIL_NAMESPACE}.${match.tag}@inbox.testmail.app`];
      return { id, to, from: match.from, subject: match.subject, receivedAt: new Date(match.timestamp) };
    },

    async getText(e) {
      return email(e).text ?? '';
    },

    async getHtml(e) {
      return email(e).html ?? '';
    },

    async getLinks(e) {
      return linksFromHtml(email(e).html ?? '');
    },

    async getAttachments(e) {
      return (email(e).attachments ?? []).map((a) => ({ filename: a.filename, contentType: a.contentType, size: a.size }));
    },

    async cleanup() {
      // No delete endpoint: mail expires automatically after the namespace's retention period.
    },
  };
}
