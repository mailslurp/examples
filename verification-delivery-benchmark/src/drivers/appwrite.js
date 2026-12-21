// Appwrite: the six-digit email OTP from account.createEmailToken, and the SMS code from
// account.createPhoneToken. Both client endpoints allow 10 requests per hour for each address or
// phone number (the phone route also counts per IP).
// https://appwrite.io/docs/products/auth/email-otp  https://appwrite.io/docs/products/auth/phone-sms
import { randomBytes } from 'node:crypto';
import { missingSettings } from '../env.js';
import { createInbox, deleteInbox, findPhone } from '../mailbox.js';
import { timed } from '../timing.js';

async function createToken(endpoint, project, path, body) {
  const response = await fetch(endpoint.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-appwrite-project': project },
    body: JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Appwrite ${path} ${response.status} ${json.type ?? ''}`.trim());
  return json;
}

// Appwrite IDs: up to 36 characters of a-z, 0-9, period, hyphen or underscore.
const uniqueId = () => randomBytes(10).toString('hex');

export default {
  provider: 'Appwrite',
  key: 'appwrite',
  unavailable: () => missingSettings(['APPWRITE_ENDPOINT', 'APPWRITE_PROJECT_ID']),
  flows: {
    'email-otp': {
      channel: 'email',
      label: 'Email OTP',
      codePattern: /(?<!\d)\d{6}(?!\d)/g,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark appwrite otp');
        const call = await timed(() => createToken(process.env.APPWRITE_ENDPOINT, process.env.APPWRITE_PROJECT_ID,
          '/account/tokens/email', { userId: uniqueId(), email: inbox.emailAddress }));
        return { inboxId: inbox.id, ...call, cleanup: () => deleteInbox(ctx.mailslurp, inbox.id) };
      }
    },
    'phone-sms': {
      channel: 'sms',
      label: 'Phone SMS code',
      codePattern: /(?<!\d)\d{6}(?!\d)/g,
      // Needs a MailSlurp account with an SMS-capable number and Appwrite phone auth enabled.
      unavailable: () => missingSettings(['MAILSLURP_SMS_API_KEY', 'APPWRITE_PHONE_ENDPOINT', 'APPWRITE_PHONE_PROJECT_ID']),
      async trigger(ctx) {
        const phone = await findPhone(ctx.sms);
        const call = await timed(() => createToken(process.env.APPWRITE_PHONE_ENDPOINT, process.env.APPWRITE_PHONE_PROJECT_ID,
          '/account/tokens/phone', { userId: uniqueId(), phone: phone.phoneNumber }));
        return { phoneNumberId: phone.id, country: phone.phoneCountry, ...call };
      }
    }
  }
};
