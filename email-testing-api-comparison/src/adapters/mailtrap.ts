// Mailtrap Email Sandbox: a shared sandbox that captures mail. Paid plans give the sandbox its own
// address, which accepts plus aliases (alias-hash+anything@inbox.mailtrap.io), so each test gets a
// unique recipient and searches the sandbox for it. Without that address, the app must send through
// the sandbox's SMTP credentials instead.
// Docs: https://docs.mailtrap.io/email-sandbox  SDK: https://github.com/mailtrap/mailtrap-nodejs
//
// NOT YET RUN: written against the official SDK's types and docs. It has not been run against a
// live account yet. Set MAILTRAP_API_TOKEN, MAILTRAP_ACCOUNT_ID, MAILTRAP_SANDBOX_ID and either
// MAILTRAP_SANDBOX_ADDRESS or MAILTRAP_SMTP_USER + MAILTRAP_SMTP_PASSWORD to run it.
import { MailtrapClient } from 'mailtrap';
import { linksFromHtml, poll, randomLabel, requireEnv, type EmailTestingAdapter } from '../adapter.js';

export function mailtrap(): EmailTestingAdapter {
  const env = requireEnv('Mailtrap', ['MAILTRAP_API_TOKEN', 'MAILTRAP_ACCOUNT_ID', 'MAILTRAP_SANDBOX_ID']);
  const sandboxId = Number(env.MAILTRAP_SANDBOX_ID);
  const client = new MailtrapClient({ token: env.MAILTRAP_API_TOKEN, accountId: Number(env.MAILTRAP_ACCOUNT_ID) });
  const sandboxAddress = process.env.MAILTRAP_SANDBOX_ADDRESS;

  return {
    name: 'Mailtrap',
    receives: sandboxAddress ? 'internet' : 'smtp',
    smtp: sandboxAddress ? undefined : {
      host: 'sandbox.smtp.mailtrap.io',
      port: 2525,
      user: requireEnv('Mailtrap', ['MAILTRAP_SMTP_USER']).MAILTRAP_SMTP_USER,
      password: requireEnv('Mailtrap', ['MAILTRAP_SMTP_PASSWORD']).MAILTRAP_SMTP_PASSWORD,
    },

    async createAddress() {
      const label = randomLabel();
      const address = sandboxAddress ? sandboxAddress.replace('@', `+${label}@`) : `${label}@example.test`;
      return { address, ref: String(sandboxId) };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const found = await poll(async () => {
        const messages = await client.sandbox.messages.get(sandboxId, { search: inbox.address });
        return messages.find((m) =>
          m.to_email.toLowerCase() === inbox.address.toLowerCase() &&
          m.subject.includes(subjectIncludes) &&
          new Date(m.created_at) >= since);
      }, timeoutMs, 1000);
      return {
        id: String(found.id),
        to: [found.to_email],
        from: found.from_email,
        subject: found.subject,
        receivedAt: new Date(found.created_at),
      };
    },

    async getText(email) {
      return client.sandbox.messages.getTextMessage(sandboxId, Number(email.id));
    },

    async getHtml(email) {
      return client.sandbox.messages.getHtmlMessage(sandboxId, Number(email.id));
    },

    async getLinks(email) {
      return linksFromHtml(await client.sandbox.messages.getHtmlMessage(sandboxId, Number(email.id)));
    },

    async getAttachments(email) {
      const attachments = await client.sandbox.attachments.getList(sandboxId, Number(email.id));
      return attachments.map((a) => ({ filename: a.filename, contentType: a.content_type, size: a.attachment_size }));
    },

    async cleanup(inbox) {
      const messages = await client.sandbox.messages.get(sandboxId, { search: inbox.address });
      for (const m of messages) {
        if (m.to_email.toLowerCase() === inbox.address.toLowerCase()) await client.sandbox.messages.deleteMessage(sandboxId, m.id);
      }
    },
  };
}
