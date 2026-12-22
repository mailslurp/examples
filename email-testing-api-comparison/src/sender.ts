// Sends one known message (HTML, a link and a small PDF) to a test address, so the contract test
// can check that each adapter reads text, HTML, links and attachments the same way.
// smtp-mode services get it through their own SMTP server; internet-mode services get it from a
// MailSlurp sending inbox over normal internet mail (needs MAILSLURP_API_KEY).
import nodemailer from 'nodemailer';
import { MailSlurp } from 'mailslurp-client';
import type { EmailTestingAdapter } from './adapter.js';

export const fixture = {
  subject: 'Your receipt for order 1042',
  link: 'https://www.mailslurp.com/examples/',
  text: 'Thanks for your order. Your receipt is attached.\nView your order: https://www.mailslurp.com/examples/',
  html: '<p>Thanks for your order. Your receipt is attached.</p><p><a href="https://www.mailslurp.com/examples/">View your order</a></p>',
  attachment: {
    filename: 'receipt-1042.pdf',
    contentType: 'application/pdf',
    // A minimal one-page PDF.
    content: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n'),
  },
};

/** Sends the fixture and returns a function that removes anything the sender created. */
export async function sendFixture(service: EmailTestingAdapter, to: string): Promise<() => Promise<void>> {
  if (service.smtp) {
    const { host, port, user, password } = service.smtp;
    const transport = nodemailer.createTransport({ host, port, auth: user ? { user, pass: password } : undefined, ignoreTLS: !user });
    await transport.sendMail({
      from: '"Northwind Tickets" <tickets@northwind.test>', to,
      subject: fixture.subject, text: fixture.text, html: fixture.html,
      attachments: [{ ...fixture.attachment }],
    });
    transport.close();
    return async () => {};
  }
  const apiKey = process.env.MAILSLURP_API_KEY;
  if (!apiKey) throw new Error('Sending the fixture to an internet-mode service needs MAILSLURP_API_KEY');
  const mail = new MailSlurp({ apiKey });
  const sender = await mail.createInboxWithOptions({ expiresIn: 10 * 60_000 });
  const [attachmentId] = await mail.uploadAttachment({
    base64Contents: fixture.attachment.content.toString('base64'),
    contentType: fixture.attachment.contentType,
    filename: fixture.attachment.filename,
  });
  await mail.sendEmail(sender.id, {
    to: [to], subject: fixture.subject, body: fixture.html, isHTML: true, attachments: [String(attachmentId)],
  });
  return async () => { await mail.deleteInbox(sender.id); };
}
