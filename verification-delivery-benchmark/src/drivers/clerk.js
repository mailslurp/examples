// Clerk: the email verification code sent during sign-up, requested through Clerk's Frontend API
// the same way the <SignUp /> component does it. Nothing is completed, so no user is created.
// Development instances deliver at most 100 emails a month and have a daily recipient cap.
// https://clerk.com/docs/guides/development/managing-environments
// https://clerk.com/docs/guides/how-clerk-works/system-limits
import { randomBytes } from 'node:crypto';
import { missingSettings } from '../env.js';
import { createInbox, deleteInbox } from '../mailbox.js';
import { timed } from '../timing.js';

function frontendApi() {
  // A publishable key is pk_test_ or pk_live_ followed by the base64 Frontend API host and "$".
  const encoded = process.env.CLERK_PUBLISHABLE_KEY.split('_')[2];
  return 'https://' + Buffer.from(encoded, 'base64').toString().replace(/\$$/, '');
}

async function testingToken() {
  // Optional: a testing token lets automated requests past bot protection on development instances.
  if (!process.env.CLERK_SECRET_KEY) return '';
  const response = await fetch('https://api.clerk.com/v1/testing_tokens', {
    method: 'POST', headers: { Authorization: 'Bearer ' + process.env.CLERK_SECRET_KEY }
  });
  if (!response.ok) throw new Error('Clerk testing token request failed: ' + response.status);
  return (await response.json()).token;
}

async function fapi(path, params, body) {
  const url = new URL(frontendApi() + path);
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body ? new URLSearchParams(body) : undefined
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Clerk ${path} ${response.status} ${json.errors?.[0]?.code ?? ''}`.trim());
  return json;
}

export default {
  provider: 'Clerk',
  key: 'clerk',
  unavailable: () => missingSettings(['CLERK_PUBLISHABLE_KEY']),
  flows: {
    'email-code': {
      channel: 'email',
      label: 'Sign-up email code',
      codePattern: /(?<!\d)\d{6}(?!\d)/g,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark clerk signup');
        // A development instance identifies each browser with a dev-browser token.
        const devBrowser = await fapi('/v1/dev_browser', {});
        const params = { __clerk_db_jwt: devBrowser.token, __clerk_testing_token: await testingToken() };
        const signUp = await fapi('/v1/client/sign_ups', params, {
          email_address: inbox.emailAddress,
          password: randomBytes(18).toString('base64url') + 'aA1!'
        });
        const id = signUp.response.id;
        const call = await timed(() => fapi(`/v1/client/sign_ups/${id}/prepare_verification`, params, { strategy: 'email_code' }));
        return { inboxId: inbox.id, ...call, cleanup: () => deleteInbox(ctx.mailslurp, inbox.id) };
      }
    }
  }
};
