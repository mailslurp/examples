// Firebase Authentication: email-link sign-in, address verification and password reset, requested
// through the documented Identity Toolkit REST API (accounts:sendOobCode).
// Daily limits on the no-cost Spark plan: 5 email-link sign-in emails, 1,000 verification emails
// and 150 password reset emails. https://firebase.google.com/docs/auth/limits
import { randomBytes } from 'node:crypto';
import { missingSettings } from '../env.js';
import { createInbox, deleteInbox } from '../mailbox.js';
import { timed } from '../timing.js';

const CONTINUE_URL = process.env.FIREBASE_CONTINUE_URL ?? 'http://localhost:4193/';
const isActionLink = link => /\/__\/auth\/action\?/.test(link) || /oobCode=/.test(link);

async function toolkit(method, body) {
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${method}?key=${process.env.FIREBASE_API_KEY}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Firebase ${method} ${response.status} ${json.error?.message ?? ''}`.trim());
  return json;
}

const password = () => randomBytes(18).toString('base64url') + 'aA1!';

// One account with a known password for the password-reset flow, deleted at the end of the run.
let member;
async function ensureMember(ctx) {
  if (member) return member;
  const inbox = await createInbox(ctx.mailslurp, 'benchmark firebase member', 8);
  const secret = password();
  await toolkit('signUp', { email: inbox.emailAddress, password: secret, returnSecureToken: true });
  member = { inbox, secret };
  ctx.cleanup.push(async () => {
    const { idToken } = await toolkit('signInWithPassword', { email: inbox.emailAddress, password: member.secret, returnSecureToken: true }).catch(() => ({}));
    if (idToken) await toolkit('delete', { idToken }).catch(() => {});
    await deleteInbox(ctx.mailslurp, inbox.id);
  });
  return member;
}

export default {
  provider: 'Firebase',
  key: 'firebase',
  unavailable: () => missingSettings(['FIREBASE_API_KEY']),
  flows: {
    'email-link': {
      channel: 'email',
      label: 'Email link sign-in',
      // Spark projects can send only five of these a day.
      maxAttemptsPerRun: 3,
      codePattern: false,
      linkMatcher: isActionLink,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark firebase link');
        const call = await timed(() => toolkit('sendOobCode', {
          requestType: 'EMAIL_SIGNIN', email: inbox.emailAddress, continueUrl: CONTINUE_URL, canHandleCodeInApp: true
        }));
        return { inboxId: inbox.id, ...call, cleanup: () => deleteInbox(ctx.mailslurp, inbox.id) };
      }
    },
    'verify-email': {
      channel: 'email',
      label: 'Address verification',
      codePattern: false,
      linkMatcher: isActionLink,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark firebase verify');
        const { idToken } = await toolkit('signUp', { email: inbox.emailAddress, password: password(), returnSecureToken: true });
        const call = await timed(() => toolkit('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken }));
        return {
          inboxId: inbox.id, ...call, cleanup: async () => {
            await toolkit('delete', { idToken }).catch(() => {});
            await deleteInbox(ctx.mailslurp, inbox.id);
          }
        };
      }
    },
    'password-reset': {
      channel: 'email',
      label: 'Password reset',
      codePattern: false,
      linkMatcher: isActionLink,
      async trigger(ctx) {
        const { inbox } = await ensureMember(ctx);
        const call = await timed(() => toolkit('sendOobCode', { requestType: 'PASSWORD_RESET', email: inbox.emailAddress }));
        return { inboxId: inbox.id, ...call };
      }
    }
  }
};
