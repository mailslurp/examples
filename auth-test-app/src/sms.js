// SMS transports. Every transport exposes send({ to, body }). Choose one with SMS_TRANSPORT:
//   memory     keep texts in this process, like an emulator (default). Nothing reaches a phone.
//              Tests read them from /__test/outbox, which only answers when TEST_OUTBOX_TOKEN is set.
//   mailslurp  send a real SMS from a MailSlurp phone number (SMS_SENDER_PHONE_ID) to a number
//              listed in SMS_ALLOWED_RECIPIENTS, for example another MailSlurp number your test reads.
import { MailSlurp } from 'mailslurp-client';

export function createSmsTransport(env, outbox) {
  const kind = (env.SMS_TRANSPORT || 'memory').trim();
  if (kind === 'memory') {
    return {
      kind,
      async send({ to, body }) {
        outbox.push({ channel: 'sms', to, body, sentAt: new Date().toISOString() });
        return { id: `memory-sms-${outbox.length}` };
      },
    };
  }
  if (kind === 'mailslurp') {
    const apiKey = env.MAILSLURP_SMS_API_KEY || env.MAILSLURP_API_KEY;
    if (!apiKey) throw new Error('SMS_TRANSPORT=mailslurp needs MAILSLURP_SMS_API_KEY or MAILSLURP_API_KEY.');
    if (!env.SMS_SENDER_PHONE_ID) throw new Error('SMS_TRANSPORT=mailslurp needs SMS_SENDER_PHONE_ID (a phone number ID in that account).');
    // Real texts cost money and reach real phones: only send to numbers you list.
    const allowed = new Set((env.SMS_ALLOWED_RECIPIENTS || '').split(',').map((n) => n.trim()).filter(Boolean));
    if (!allowed.size) throw new Error('SMS_TRANSPORT=mailslurp needs SMS_ALLOWED_RECIPIENTS (comma-separated E.164 numbers).');
    const mailslurp = new MailSlurp({ apiKey });
    return {
      kind,
      async send({ to, body }) {
        if (!allowed.has(to)) throw new Error(`Refusing to text ${to}: not in SMS_ALLOWED_RECIPIENTS.`);
        const sent = await mailslurp.phoneController.sendSmsFromPhoneNumber({
          phoneNumberId: env.SMS_SENDER_PHONE_ID,
          smsSendOptions: { to, body },
        });
        return { id: sent.id };
      },
    };
  }
  throw new Error(`Unknown SMS_TRANSPORT "${kind}". Use memory or mailslurp.`);
}
