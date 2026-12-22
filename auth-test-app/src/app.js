// The Northwind Tickets HTTP server: server-rendered pages that call Better Auth on the server.
import { createServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import QRCode from 'qrcode';
import { createAuth } from './auth.js';
import { orderFor } from './catalog.js';
import { receiptEmail } from './emails.js';
import { createMailTransport } from './mail.js';
import { receiptPdf } from './receipt.js';
import { createSmsTransport } from './sms.js';
import * as views from './views.js';

const notices = {
  'password-reset': 'Your password has been changed. Sign in with your new password.',
  'two-factor-on': 'Two-factor authentication is on. You will be asked for a code each time you sign in.',
  receipt: 'We have emailed your receipt.',
  welcome: 'Your email is verified and you are signed in.',
  'signed-out': 'You have signed out.',
};

const friendly = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match an account.',
  USER_ALREADY_EXISTS: 'An account already exists for that email. Try signing in instead.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'An account already exists for that email. Try signing in instead.',
  PASSWORD_TOO_SHORT: 'Choose a password with at least 10 characters.',
  INVALID_OTP: 'That code is incorrect. Check the latest message and try again.',
  OTP_EXPIRED: 'That code has expired. Request a new one.',
  TOO_MANY_ATTEMPTS: 'Too many incorrect codes. Request a new one.',
  INVALID_CODE: 'That code is incorrect. Check your authenticator app and try again.',
  INVALID_PASSWORD: 'That password is incorrect.',
  INVALID_TOKEN: 'The link is invalid or has already been used.',
  INVALID_PHONE_NUMBER: 'Enter a mobile number with its country code, for example +1 415 555 0123.',
};

const messageFor = (error) => friendly[error?.body?.code] || error?.body?.message || 'Something went wrong. Please try again.';

export async function createApp(config) {
  const outbox = [];
  const mail = await createMailTransport(config.env, outbox);
  const sms = createSmsTransport(config.env, outbox);
  const database = new DatabaseSync(config.databasePath || ':memory:');
  const auth = await createAuth({ database, baseURL: config.baseURL, secret: config.secret, mail, sms });
  const authHandler = toNodeHandler(auth);
  const origin = new URL(config.baseURL).origin;
  // TOTP enrolments that have been started but not yet confirmed, keyed by session.
  const pendingEnrolments = new Map();

  const send = (res, status, html, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
    res.end(html);
  };
  const redirect = (res, location, cookies = []) => {
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    res.writeHead(303, { Location: location, 'Cache-Control': 'no-store' });
    res.end();
  };
  const readForm = async (req) => {
    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 100_000) throw new Error('Form too large');
    }
    return new URLSearchParams(raw);
  };
  // Call a Better Auth server endpoint and keep the cookies it sets.
  const call = async (endpoint, input) => {
    const { headers, response } = await endpoint({ ...input, returnHeaders: true });
    return { response, cookies: headers.getSetCookie() };
  };
  const sameOrigin = (req) => {
    const requestOrigin = req.headers.origin;
    if (requestOrigin) return requestOrigin === origin;
    return req.headers['sec-fetch-site'] !== 'cross-site';
  };
  const normalisePhone = (value) => String(value || '').replace(/[\s().-]/g, '');
  const outboxAllowed = (req) => {
    const token = config.env.TEST_OUTBOX_TOKEN;
    const given = (req.headers.authorization || '').replace(/^Bearer /, '');
    if (!token || given.length !== token.length) return false;
    return timingSafeEqual(Buffer.from(given), Buffer.from(token));
  };

  async function route(req, res) {
    const url = new URL(req.url, origin);
    const path = url.pathname;
    if (path.startsWith('/api/auth/')) return authHandler(req, res);
    if (path === '/healthz') return send(res, 200, 'ok', { 'Content-Type': 'text/plain' });

    if (path === '/__test/outbox' && req.method === 'GET') {
      // Test-only view of the in-memory mail and SMS outbox. Without TEST_OUTBOX_TOKEN it does not exist.
      if (!outboxAllowed(req)) return send(res, 404, views.notFoundPage({}));
      const channel = url.searchParams.get('channel');
      const to = url.searchParams.get('to');
      const since = url.searchParams.get('since');
      const items = outbox.filter((m) => (!channel || m.channel === channel) && (!to || m.to === to) && (!since || m.sentAt >= since));
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(items));
    }

    const headers = fromNodeHeaders(req.headers);
    const session = await auth.api.getSession({ headers }).catch(() => null);
    const user = session?.user;

    if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, views.notFoundPage({ user }));
    const form = req.method === 'POST' ? await readForm(req) : new URLSearchParams();
    const notice = notices[url.searchParams.get('notice')];

    switch (`${req.method} ${path}`) {
      case 'GET /':
        return send(res, 200, views.homePage({ user }));
      case 'GET /help':
      case 'GET /help/account-security':
        return send(res, 200, views.helpPage({ user }));

      case 'GET /sign-up':
        return user ? redirect(res, '/account') : send(res, 200, views.signUpPage({}));
      case 'POST /sign-up': {
        const values = { name: form.get('name')?.trim(), email: form.get('email')?.trim().toLowerCase() };
        try {
          await auth.api.signUpEmail({ body: { ...values, password: form.get('password'), callbackURL: '/account' }, headers });
        } catch (error) {
          return send(res, 400, views.signUpPage({ error: messageFor(error), values }));
        }
        return redirect(res, `/verify-email?email=${encodeURIComponent(values.email)}`);
      }

      case 'GET /verify-email':
        return send(res, 200, views.verifyEmailPage({ email: url.searchParams.get('email'), notice: url.searchParams.get('resent') ? 'We sent you a new code.' : undefined }));
      case 'POST /verify-email': {
        const email = form.get('email');
        try {
          const { cookies } = await call(auth.api.verifyEmailOTP, { body: { email, otp: String(form.get('code') || '').trim() }, headers });
          return redirect(res, '/account?notice=welcome', cookies);
        } catch (error) {
          return send(res, 400, views.verifyEmailPage({ email, error: messageFor(error) }));
        }
      }
      case 'POST /verify-email/resend': {
        const email = form.get('email');
        await auth.api.sendVerificationOTP({ body: { email, type: 'email-verification' } }).catch(() => {});
        return redirect(res, `/verify-email?email=${encodeURIComponent(email)}&resent=1`);
      }

      case 'GET /sign-in':
        return user
          ? redirect(res, '/account')
          : send(res, 200, views.signInPage({ notice, error: url.searchParams.get('error') ? 'That sign-in link is invalid or has expired.' : undefined }));
      case 'POST /sign-in': {
        const values = { email: form.get('email')?.trim().toLowerCase() };
        try {
          const { response, cookies } = await call(auth.api.signInEmail, { body: { ...values, password: form.get('password') }, headers });
          return redirect(res, response?.twoFactorRedirect ? '/two-factor' : '/account', cookies);
        } catch (error) {
          if (error?.body?.code === 'EMAIL_NOT_VERIFIED') {
            // Better Auth has just sent a fresh verification code (sendOnSignIn).
            return redirect(res, `/verify-email?email=${encodeURIComponent(values.email)}&resent=1`);
          }
          return send(res, 401, views.signInPage({ error: messageFor(error), values }));
        }
      }

      case 'GET /magic-link':
        return send(res, 200, views.magicLinkPage({}));
      case 'POST /magic-link': {
        const email = form.get('email')?.trim().toLowerCase();
        try {
          await auth.api.signInMagicLink({
            body: { email, callbackURL: '/account', newUserCallbackURL: '/account', errorCallbackURL: '/sign-in' },
            headers,
          });
        } catch (error) {
          return send(res, 400, views.magicLinkPage({ error: messageFor(error) }));
        }
        return send(res, 200, views.magicLinkPage({ sentTo: email }));
      }

      case 'GET /forgot-password':
        return send(res, 200, views.forgotPasswordPage({}));
      case 'POST /forgot-password': {
        const email = form.get('email')?.trim().toLowerCase();
        await auth.api.requestPasswordReset({ body: { email, redirectTo: '/reset-password' } }).catch(() => {});
        return send(res, 200, views.forgotPasswordPage({ sentTo: email }));
      }
      case 'GET /reset-password':
        return send(res, url.searchParams.get('token') ? 200 : 400, views.resetPasswordPage({ token: url.searchParams.get('token') }));
      case 'POST /reset-password': {
        const token = form.get('token');
        if (form.get('password') !== form.get('confirm')) {
          return send(res, 400, views.resetPasswordPage({ token, error: 'The two passwords do not match.' }));
        }
        try {
          await auth.api.resetPassword({ body: { newPassword: form.get('password'), token } });
        } catch (error) {
          return send(res, 400, views.resetPasswordPage({ token: error?.body?.code === 'INVALID_TOKEN' ? null : token, error: messageFor(error) }));
        }
        return redirect(res, '/sign-in?notice=password-reset');
      }

      case 'GET /sign-in/phone':
        return send(res, 200, views.phoneSignInPage({}));
      case 'POST /sign-in/phone': {
        const phoneNumber = normalisePhone(form.get('phone'));
        try {
          await auth.api.sendPhoneNumberOTP({ body: { phoneNumber } });
        } catch (error) {
          return send(res, 400, views.phoneSignInPage({ error: messageFor(error), values: { phone: form.get('phone') } }));
        }
        const resent = form.get('resend') ? '&resent=1' : '';
        return redirect(res, `/sign-in/phone/verify?phone=${encodeURIComponent(phoneNumber)}${resent}`);
      }
      case 'GET /sign-in/phone/verify':
        return send(res, 200, views.phoneVerifyPage({ phone: url.searchParams.get('phone'), notice: url.searchParams.get('resent') ? 'We texted you a new code.' : undefined }));
      case 'POST /sign-in/phone/verify': {
        const phoneNumber = normalisePhone(form.get('phone'));
        try {
          const { cookies } = await call(auth.api.verifyPhoneNumber, { body: { phoneNumber, code: String(form.get('code') || '').trim() }, headers });
          return redirect(res, '/account', cookies);
        } catch (error) {
          return send(res, 400, views.phoneVerifyPage({ phone: phoneNumber, error: messageFor(error) }));
        }
      }

      case 'GET /two-factor':
        return send(res, 200, views.twoFactorChallengePage({}));
      case 'POST /two-factor': {
        try {
          const { cookies } = await call(auth.api.verifyTOTP, { body: { code: String(form.get('code') || '').trim() }, headers });
          return redirect(res, '/account', cookies);
        } catch (error) {
          return send(res, 400, views.twoFactorChallengePage({ error: messageFor(error) }));
        }
      }

      case 'POST /sign-out': {
        const { cookies } = await call(auth.api.signOut, { headers }).catch(() => ({ cookies: [] }));
        return redirect(res, '/sign-in?notice=signed-out', cookies);
      }
    }

    // Everything below needs a signed-in user.
    if (path.startsWith('/account')) {
      if (!user) return redirect(res, '/sign-in');
      switch (`${req.method} ${path}`) {
        case 'GET /account':
          return send(res, 200, views.accountPage({ user, order: orderFor(user), notice }));
        case 'POST /account/receipt': {
          const order = orderFor(user);
          const name = user.name || 'there';
          const pdf = await receiptPdf({ order, name: user.name || user.email, email: user.email });
          try {
            await mail.send({ to: user.email, ...receiptEmail({ order, name, origin, pdf }) });
          } catch (error) {
            console.error(`[mail] receipt failed: ${error.message}`);
            return send(res, 502, views.accountPage({ user, order, error: 'We could not send your receipt. Please try again.' }));
          }
          return redirect(res, '/account?notice=receipt');
        }
        case 'GET /account/two-factor':
          return user.twoFactorEnabled ? redirect(res, '/account') : send(res, 200, views.twoFactorPasswordPage({ user }));
        case 'POST /account/two-factor': {
          try {
            const result = await auth.api.enableTwoFactor({ body: { password: form.get('password') }, headers });
            pendingEnrolments.set(session.session.id, result);
          } catch (error) {
            return send(res, 400, views.twoFactorPasswordPage({ user, error: messageFor(error) }));
          }
          return redirect(res, '/account/two-factor/setup');
        }
        case 'GET /account/two-factor/setup':
        case 'POST /account/two-factor/verify': {
          const pending = pendingEnrolments.get(session.session.id);
          if (!pending) return redirect(res, '/account/two-factor');
          let error;
          if (req.method === 'POST') {
            try {
              const { cookies } = await call(auth.api.verifyTOTP, { body: { code: String(form.get('code') || '').trim() }, headers });
              pendingEnrolments.delete(session.session.id);
              return redirect(res, '/account?notice=two-factor-on', cookies);
            } catch (e) {
              error = messageFor(e);
            }
          }
          const secret = new URL(pending.totpURI).searchParams.get('secret');
          const qrSvg = await QRCode.toString(pending.totpURI, { type: 'svg', margin: 1 });
          return send(res, error ? 400 : 200, views.twoFactorEnrolPage({ user, qrSvg, secret, totpURI: pending.totpURI, backupCodes: pending.backupCodes, error }));
        }
      }
    }
    return send(res, 404, views.notFoundPage({ user }));
  }

  const server = createServer((req, res) => {
    route(req, res).catch((error) => {
      console.error(error);
      if (!res.headersSent) send(res, 500, views.page({ title: 'Something went wrong', body: '<div class="panel"><h1>Something went wrong</h1><p>Please try again.</p></div>', narrow: true }));
      else res.end();
    });
  });

  return {
    auth,
    outbox,
    mail,
    sms,
    server,
    listen(port, host = '127.0.0.1') {
      return new Promise((resolve, reject) => server.once('error', reject).listen(port, host, () => resolve(server.address())));
    },
    async close() {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
      await mail.close();
      database.close();
    },
  };
}
