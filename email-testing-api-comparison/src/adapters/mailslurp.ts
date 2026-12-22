// MailSlurp: a real, private inbox per test, created and deleted through the API.
// Docs: https://docs.mailslurp.com/  SDK: https://www.npmjs.com/package/mailslurp-client
import { MailSlurp, MatchOptionFieldEnum, MatchOptionShouldEnum } from 'mailslurp-client';
import { requireEnv, type EmailTestingAdapter } from '../adapter.js';

export function mailslurp(): EmailTestingAdapter {
  const { MAILSLURP_API_KEY } = requireEnv('MailSlurp', ['MAILSLURP_API_KEY']);
  const mail = new MailSlurp({ apiKey: MAILSLURP_API_KEY });

  return {
    name: 'MailSlurp',
    receives: 'internet',

    async createAddress() {
      const inbox = await mail.createInboxWithOptions({ expiresIn: 15 * 60_000 });
      return { address: inbox.emailAddress, ref: inbox.id };
    },

    async waitForEmail(inbox, { subjectIncludes, since, timeoutMs }) {
      const email = await mail.waitController.waitForMatchingFirstEmail({
        inboxId: inbox.ref,
        since,
        timeout: timeoutMs,
        unreadOnly: false,
        matchOptions: { matches: [{ field: MatchOptionFieldEnum.SUBJECT, should: MatchOptionShouldEnum.CONTAIN, value: subjectIncludes }] },
      });
      return { id: email.id, to: email.to, from: email.from ?? '', subject: email.subject ?? '', receivedAt: new Date(email.createdAt) };
    },

    async getText(email) {
      const { lines } = await mail.emailController.getEmailTextLines({ emailId: email.id, decodeHtmlEntities: true });
      return lines.join('\n');
    },

    async getHtml(email) {
      return mail.emailController.getEmailHTML({ emailId: email.id });
    },

    async getLinks(email) {
      return (await mail.emailController.getEmailLinks({ emailId: email.id })).links;
    },

    async getAttachments(email) {
      const attachments = await mail.emailController.getEmailAttachments({ emailId: email.id });
      return attachments.map((a) => ({ filename: a.name, contentType: a.contentType, size: a.contentLength }));
    },

    async cleanup(inbox) {
      await mail.deleteInbox(inbox.ref);
    },
  };
}
