// Mailpit: a local SMTP catcher (Docker or a single binary). Every message lands in one shared
// mailbox, so each test uses its own address and filters by recipient.
// Docs: https://mailpit.axllent.org/docs/api-v1/  (the full spec is served at /api/v1/openapi.json)
import { linksFromHtml, poll, randomLabel, type EmailTestingAdapter } from '../adapter.js';

export function mailpit(): EmailTestingAdapter {
  const api = process.env.MAILPIT_URL || 'http://127.0.0.1:8025';
  const smtpPort = Number(process.env.MAILPIT_SMTP_PORT || 1025);
  const get = async (path: string) => {
    const response = await fetch(api + path);
    if (!response.ok) throw new Error(`Mailpit ${path} returned ${response.status}`);
    return response.json();
  };
  const message = (id: string) => get(`/api/v1/message/${id}`);

  return {
    name: 'Mailpit',
    receives: 'smtp',
    smtp: { host: '127.0.0.1', port: smtpPort },

    async createAddress() {
      const address = `${randomLabel()}@example.test`;
      return { address, ref: address };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const query = encodeURIComponent(`to:"${inbox.address}" subject:"${subjectIncludes}"`);
      const found = await poll(async () => {
        const { messages } = await get(`/api/v1/search?query=${query}&limit=10`);
        return messages.find((m: { Created: string }) => new Date(m.Created) >= since);
      }, timeoutMs, 250);
      return {
        id: found.ID,
        to: found.To.map((a: { Address: string }) => a.Address),
        from: found.From.Address,
        subject: found.Subject,
        receivedAt: new Date(found.Created),
      };
    },

    async getText(email) {
      return (await message(email.id)).Text;
    },

    async getHtml(email) {
      return (await message(email.id)).HTML;
    },

    async getLinks(email) {
      return linksFromHtml((await message(email.id)).HTML);
    },

    async getAttachments(email) {
      const { Attachments } = await message(email.id);
      return Attachments.map((a: { FileName: string; ContentType: string; Size: number }) => ({
        filename: a.FileName, contentType: a.ContentType, size: a.Size,
      }));
    },

    async cleanup(inbox) {
      const query = encodeURIComponent(`to:"${inbox.address}"`);
      await fetch(`${api}/api/v1/search?query=${query}`, { method: 'DELETE' });
    },
  };
}
