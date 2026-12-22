// Mailosaur: one inbox ("server") per account plan, with unlimited addresses on its domain.
// Each test generates a random address and searches the shared inbox by recipient.
// Docs: https://mailosaur.com/docs/email-testing/nodejs  SDK: https://github.com/mailosaur/mailosaur-node
//
// NOT YET RUN: written against the official SDK's types and docs. It has not been run against a
// live account yet. Set MAILOSAUR_API_KEY and MAILOSAUR_SERVER_ID to run it.
import MailosaurClient, { type Message } from 'mailosaur';
import { requireEnv, type EmailTestingAdapter } from '../adapter.js';

export function mailosaur(): EmailTestingAdapter {
  const { MAILOSAUR_API_KEY, MAILOSAUR_SERVER_ID } = requireEnv('Mailosaur', ['MAILOSAUR_API_KEY', 'MAILOSAUR_SERVER_ID']);
  const client = new MailosaurClient(MAILOSAUR_API_KEY);
  const received = new Map<string, Message>();
  const sentTo = new Map<string, string[]>();
  const full = async (id: string) => received.get(id) ?? client.messages.getById(id);

  return {
    name: 'Mailosaur',
    receives: 'internet',

    async createAddress() {
      const address = client.servers.generateEmailAddress(MAILOSAUR_SERVER_ID);
      return { address, ref: MAILOSAUR_SERVER_ID };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const message = await client.messages.get(
        inbox.ref,
        { sentTo: inbox.address, subject: subjectIncludes },
        { timeout: timeoutMs, receivedAfter: since },
      );
      received.set(message.id!, message);
      sentTo.set(inbox.address, [...(sentTo.get(inbox.address) ?? []), message.id!]);
      return {
        id: message.id!,
        to: (message.to ?? []).map((a) => a.email ?? ''),
        from: message.from?.[0]?.email ?? '',
        subject: message.subject ?? '',
        receivedAt: message.received ? new Date(message.received) : undefined,
      };
    },

    async getText(email) {
      return (await full(email.id)).text?.body ?? '';
    },

    async getHtml(email) {
      return (await full(email.id)).html?.body ?? '';
    },

    async getLinks(email) {
      return ((await full(email.id)).html?.links ?? []).map((link) => link.href ?? '');
    },

    async getAttachments(email) {
      return ((await full(email.id)).attachments ?? []).map((a) => ({
        filename: a.fileName ?? '', contentType: a.contentType ?? '', size: a.length ?? 0,
      }));
    },

    async cleanup(inbox) {
      for (const id of sentTo.get(inbox.address) ?? []) await client.messages.del(id);
      sentTo.delete(inbox.address);
    },
  };
}
