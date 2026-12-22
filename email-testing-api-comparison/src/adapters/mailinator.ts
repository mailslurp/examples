// Mailinator: every inbox name on a domain already exists. Paid teams get a private domain, so each
// test invents an inbox name there and reads it through the API. (The free public domain is shared
// with everyone on the internet and is not suitable for private automated tests.)
// Docs: https://www.mailinator.com/documentation/docs/api/  SDK: https://github.com/manybrain/mailinator-javascript-client
//
// NOT YET RUN: written against the official SDK's types and OpenAPI spec. It has not been run against
// a live account yet. Set MAILINATOR_API_TOKEN and MAILINATOR_DOMAIN (your private domain) to run it.
import {
  DeleteInboxMessagesRequest, GetInboxMessageAttachmentsRequest, GetInboxMessageLinksRequest,
  GetInboxMessageRequest, GetInboxRequest, MailinatorClient, Sort, type Message,
} from 'mailinator-client';
import { randomLabel, requireEnv, type EmailTestingAdapter } from '../adapter.js';

export function mailinator(): EmailTestingAdapter {
  const { MAILINATOR_API_TOKEN, MAILINATOR_DOMAIN } = requireEnv('Mailinator', ['MAILINATOR_API_TOKEN', 'MAILINATOR_DOMAIN']);
  const client = new MailinatorClient(MAILINATOR_API_TOKEN);
  const message = async (inbox: string, id: string) =>
    (await client.request(new GetInboxMessageRequest(MAILINATOR_DOMAIN, inbox, id))).result as Message;
  const part = (m: Message, type: string) =>
    m.parts.find((p) => String((p.headers as Record<string, string>)['content-type'] ?? '').includes(type))?.body ?? '';

  return {
    name: 'Mailinator',
    receives: 'internet',

    async createAddress() {
      const inbox = randomLabel();
      return { address: `${inbox}@${MAILINATOR_DOMAIN}`, ref: inbox };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        // `wait` long-polls: the API holds the request open until mail arrives or the interval ends.
        const wait = `${Math.max(1, Math.min(60, Math.floor((deadline - Date.now()) / 1000)))}s`;
        const response = await client.request(new GetInboxRequest(
          MAILINATOR_DOMAIN, inbox.ref, undefined, 10, Sort.DESC, true, undefined, false, undefined, wait));
        const found = (response.result?.msgs ?? []).find((m) => m.subject.includes(subjectIncludes) && m.time >= since.getTime());
        if (found) {
          return { id: found.id, to: [`${found.to}@${MAILINATOR_DOMAIN}`], from: found.from, subject: found.subject, receivedAt: new Date(found.time) };
        }
      }
      throw new Error(`No matching email within ${timeoutMs} ms`);
    },

    async getText(email, inbox) {
      return part(await message(inbox.ref, email.id), 'text/plain');
    },

    async getHtml(email, inbox) {
      return part(await message(inbox.ref, email.id), 'text/html');
    },

    async getLinks(email, inbox) {
      return (await client.request(new GetInboxMessageLinksRequest(MAILINATOR_DOMAIN, inbox.ref, email.id))).result?.links ?? [];
    },

    async getAttachments(email, inbox) {
      const response = await client.request(new GetInboxMessageAttachmentsRequest(MAILINATOR_DOMAIN, inbox.ref, email.id));
      return (response.result?.attachments ?? []).map((a) => ({ filename: a.filename, contentType: a['content-type'], size: 0 }));
    },

    async cleanup(inbox) {
      await client.request(new DeleteInboxMessagesRequest(MAILINATOR_DOMAIN, inbox.ref));
    },
  };
}
