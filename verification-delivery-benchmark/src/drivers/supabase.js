// Supabase Auth: signup confirmation, magic link and password reset emails.
// Supabase limits email per project per hour (2 with the built-in sender, 30 by default once custom
// SMTP is set) and allows one OTP, magic link or recovery request per address every 60 seconds.
// https://supabase.com/docs/guides/auth/rate-limits
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { missingSettings } from '../env.js';
import { createInbox, deleteInbox, DELIVERY_TIMEOUT_MS, waitForEmail } from '../mailbox.js';
import { timed } from '../timing.js';

const REDIRECT = process.env.SUPABASE_REDIRECT_URL ?? 'http://localhost:3000/';
const isVerifyLink = link => /\/auth\/v1\/verify\?/.test(link);

function auth() {
  return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  }).auth;
}

function check(result) {
  if (result.error) throw new Error(`${result.error.status ?? ''} ${result.error.code ?? result.error.message}`.trim());
  return result;
}

// One confirmed account, shared by the magic-link and password-reset flows.
let member;
async function ensureMember(ctx) {
  if (member) return member;
  const inbox = await createInbox(ctx.mailslurp, 'benchmark supabase member', 8);
  const since = new Date();
  check(await auth().signUp({ email: inbox.emailAddress, password: randomBytes(18).toString('base64url') + 'aA1!', options: { emailRedirectTo: REDIRECT } }));
  const email = await waitForEmail(ctx.mailslurp, inbox.id, since, DELIVERY_TIMEOUT_MS);
  if (!email) throw new Error('Supabase signup confirmation for the shared account did not arrive.');
  const { links } = await ctx.mailslurp.emailController.getEmailLinks({ emailId: email.id });
  const link = links.find(isVerifyLink);
  if (!link) throw new Error('No Supabase verification link in the confirmation email.');
  // Requesting the verify URL confirms the address; the redirect to localhost is not followed.
  await fetch(link, { redirect: 'manual' });
  member = { inbox, lastRequest: Date.now() };
  ctx.cleanup.push(() => deleteInbox(ctx.mailslurp, inbox.id));
  return member;
}

async function cooldown() {
  // Supabase allows one email request per address per 60 seconds.
  const wait = member.lastRequest + 65000 - Date.now();
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
}

export default {
  provider: 'Supabase',
  key: 'supabase',
  unavailable: () => missingSettings(['SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY']),
  flows: {
    'signup-confirmation': {
      channel: 'email',
      label: 'Signup confirmation',
      codePattern: /(?<![\w#])\d{6,10}(?![\w])/g,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark supabase signup');
        const call = await timed(async () => check(await auth().signUp({
          email: inbox.emailAddress,
          password: randomBytes(18).toString('base64url') + 'aA1!',
          options: { emailRedirectTo: REDIRECT }
        })));
        return { inboxId: inbox.id, ...call, linkMatcher: isVerifyLink, cleanup: () => deleteInbox(ctx.mailslurp, inbox.id) };
      }
    },
    'magic-link': {
      channel: 'email',
      label: 'Magic link',
      codePattern: /(?<![\w#])\d{6,10}(?![\w])/g,
      async trigger(ctx) {
        const { inbox } = await ensureMember(ctx);
        await cooldown();
        const call = await timed(async () => check(await auth().signInWithOtp({
          email: inbox.emailAddress, options: { shouldCreateUser: false, emailRedirectTo: REDIRECT }
        })));
        member.lastRequest = Date.now();
        return { inboxId: inbox.id, ...call, linkMatcher: isVerifyLink };
      }
    },
    'password-reset': {
      channel: 'email',
      label: 'Password reset',
      codePattern: /(?<![\w#])\d{6,10}(?![\w])/g,
      async trigger(ctx) {
        const { inbox } = await ensureMember(ctx);
        await cooldown();
        const call = await timed(async () => check(await auth().resetPasswordForEmail(inbox.emailAddress, { redirectTo: REDIRECT })));
        member.lastRequest = Date.now();
        return { inboxId: inbox.id, ...call, linkMatcher: isVerifyLink };
      }
    }
  }
};
