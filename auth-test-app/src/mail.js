// Mail transports. Every transport exposes send({ to, subject, text, html, attachments })
// and close(). Choose one with MAIL_TRANSPORT:
//   mailslurp  send through the MailSlurp API from a sender inbox (default when MAILSLURP_API_KEY is set)
//   smtp       send to any SMTP server, for example a local Mailpit on port 1025
//   memory     keep messages in this process (for the self-test; nothing is delivered)
import nodemailer from 'nodemailer';
import { MailSlurp } from 'mailslurp-client';
import { APP_NAME } from './catalog.js';

export async function createMailTransport(env, outbox) {
  const kind = (env.MAIL_TRANSPORT || (env.MAILSLURP_API_KEY ? 'mailslurp' : 'memory')).trim();
  if (kind === 'mailslurp') return mailslurpTransport(env);
  if (kind === 'smtp') return smtpTransport(env);
  if (kind === 'memory') return memoryTransport(outbox);
  throw new Error(`Unknown MAIL_TRANSPORT "${kind}". Use mailslurp, smtp or memory.`);
}

// Real delivery: the app sends from its own MailSlurp inbox, so messages travel
// over the internet to the recipient like any production email.
async function mailslurpTransport(env) {
  if (!env.MAILSLURP_API_KEY) throw new Error('MAIL_TRANSPORT=mailslurp needs MAILSLURP_API_KEY.');
  const mailslurp = new MailSlurp({ apiKey: env.MAILSLURP_API_KEY });
  // Only deliver to inboxes in the same MailSlurp account (or to MAIL_ALLOWED_RECIPIENTS),
  // so a demo app can never be used to email arbitrary people.
  const pattern = env.MAIL_ALLOWED_RECIPIENTS ? new RegExp(env.MAIL_ALLOWED_RECIPIENTS, 'i') : null;
  const ownInboxes = new Map();
  const allowed = async (to) => {
    if (pattern) return pattern.test(to);
    if (!ownInboxes.has(to)) {
      const found = await mailslurp.inboxController.getInboxByEmailAddress({ emailAddress: to }).catch(() => ({}));
      ownInboxes.set(to, Boolean(found.inboxId));
    }
    return ownInboxes.get(to);
  };
  let senderId = env.MAIL_SENDER_INBOX_ID;
  let ownsSender = false;
  if (!senderId) {
    const sender = await mailslurp.createInboxWithOptions({
      name: APP_NAME,
      description: 'Sender inbox for the Northwind Tickets demo app',
      expiresIn: 24 * 60 * 60 * 1000,
    });
    senderId = sender.id;
    ownsSender = true;
  }
  return {
    kind: 'mailslurp',
    async send({ to, subject, text, html, attachments = [] }) {
      if (!(await allowed(to))) throw new Error(`Refusing to email ${to}: it is not an inbox in this MailSlurp account. Set MAIL_ALLOWED_RECIPIENTS to allow it.`);
      const attachmentIds = [];
      for (const file of attachments) {
        const [id] = await mailslurp.attachmentController.uploadAttachment({
          uploadAttachmentOptions: {
            base64Contents: Buffer.from(file.content).toString('base64'),
            contentType: file.contentType,
            filename: file.filename,
          },
        });
        attachmentIds.push(id);
      }
      const sent = await mailslurp.inboxController.sendEmailAndConfirm({
        inboxId: senderId,
        sendEmailOptions: {
          to: [to],
          subject,
          // A multipart/alternative message: clients pick the HTML part, tests can read either.
          bodyParts: [
            { contentType: 'text/plain; charset=utf-8', contentBody: text },
            { contentType: 'text/html; charset=utf-8', contentBody: html },
          ],
          attachments: attachmentIds.length ? attachmentIds : undefined,
        },
      });
      return { id: sent.id };
    },
    async close() {
      if (ownsSender) await mailslurp.deleteInbox(senderId).catch(() => {});
    },
  };
}

function smtpTransport(env) {
  const port = Number(env.SMTP_PORT || 1025);
  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST || '127.0.0.1',
    port,
    secure: env.SMTP_SECURE === 'true' || port === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
    // Mailpit and most local catchers do not offer TLS.
    ignoreTLS: env.SMTP_IGNORE_TLS !== 'false' && !env.SMTP_USER,
  });
  const from = env.MAIL_FROM || `"${APP_NAME}" <tickets@northwind.test>`;
  return {
    kind: 'smtp',
    async send({ to, subject, text, html, attachments = [] }) {
      const info = await transporter.sendMail({ from, to, subject, text, html, attachments });
      return { id: info.messageId };
    },
    async close() {
      transporter.close();
    },
  };
}

function memoryTransport(outbox) {
  return {
    kind: 'memory',
    async send(message) {
      const record = { channel: 'email', ...message, attachments: (message.attachments ?? []).map(({ filename, contentType, content }) => ({ filename, contentType, size: content.length })), sentAt: new Date().toISOString() };
      outbox.push(record);
      return { id: `memory-email-${outbox.length}` };
    },
    async close() {},
  };
}
