// Self-test: runs every flow over HTTP against an in-process server with the memory
// transports, so it needs no network or credentials. Run with `npm run self-test`.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { createApp } from '../src/app.js';

const token = randomBytes(16).toString('hex');
let app;
let base;

before(async () => {
  app = await createApp({
    env: { MAIL_TRANSPORT: 'memory', SMS_TRANSPORT: 'memory', TEST_OUTBOX_TOKEN: token },
    baseURL: 'http://localhost:0',
    secret: randomBytes(32).toString('hex'),
  });
  const { port } = await app.listen(0);
  base = `http://localhost:${port}`;
  // The auth base URL must match the real port, so start a second app on it.
  await app.close();
  app = await createApp({
    env: { MAIL_TRANSPORT: 'memory', SMS_TRANSPORT: 'memory', TEST_OUTBOX_TOKEN: token },
    baseURL: base,
    secret: randomBytes(32).toString('hex'),
  });
  await app.listen(port);
});
after(() => app.close());

// A tiny browser: keeps cookies and lets us inspect each redirect.
function browser() {
  const jar = new Map();
  const request = async (path, { method = 'GET', form } = {}) => {
    const res = await fetch(new URL(path, base), {
      method,
      redirect: 'manual',
      headers: {
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        origin: base,
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: form ? new URLSearchParams(form) : undefined,
    });
    for (const cookie of res.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const [name, ...value] = pair.split('=');
      if (/max-age=0/i.test(cookie) || value.join('=') === '') jar.delete(name);
      else jar.set(name, value.join('='));
    }
    return res;
  };
  const follow = async (path, options) => {
    let res = await request(path, options);
    while (res.status >= 300 && res.status < 400) res = await request(res.headers.get('location'));
    return { res, html: await res.text(), url: res.url };
  };
  return { request, follow };
}

async function outbox(query) {
  const res = await fetch(`${base}/__test/outbox?${new URLSearchParams(query)}`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.status, 200);
  return res.json();
}

const codeFrom = (text) => {
  const match = /code is\s+(\d{6})\b/.exec(text);
  assert.ok(match, `no labelled code in: ${text}`);
  return match[1];
};

// RFC 6238 TOTP with the authenticator defaults (SHA-1, 6 digits, 30 seconds).
function totp(secret, time = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const char of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(char).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

const email = `self-test-${Date.now()}@example.test`;
const password = 'first-password-123';
const newPassword = 'second-password-456';
let totpSecret;

test('the outbox is hidden without the token', async () => {
  const res = await fetch(`${base}/__test/outbox`);
  assert.equal(res.status, 404);
});

test('sign up and verify the email with a 6-digit code', async () => {
  const b = browser();
  const signUp = await b.request('/sign-up', { method: 'POST', form: { name: 'Ada Lovelace', email, password } });
  assert.equal(signUp.status, 303);
  const [message] = await outbox({ channel: 'email', to: email });
  assert.equal(message.subject, 'Verify your email for Northwind Tickets');
  assert.match(message.html, /expires in 5 minutes/);
  const { html } = await b.follow('/verify-email', { method: 'POST', form: { email, code: codeFrom(message.text) } });
  assert.match(html, /Welcome back, Ada Lovelace/);
  assert.match(html, /Verified/);
});

test('a wrong code is rejected', async () => {
  const b = browser();
  const res = await b.request('/verify-email', { method: 'POST', form: { email, code: '000000' } });
  assert.equal(res.status, 400);
});

test('magic link signs in once', async () => {
  const b = browser();
  const since = new Date().toISOString();
  await b.request('/magic-link', { method: 'POST', form: { email } });
  const [message] = await outbox({ channel: 'email', to: email, since });
  assert.equal(message.subject, 'Sign in to Northwind Tickets');
  const link = message.text.match(/https?:\/\/\S+magic-link\/verify\S+/)[0];
  assert.equal(new URL(link).origin, base);
  const { html } = await b.follow(link);
  assert.match(html, /My account/);
  const reuse = await browser().follow(link);
  assert.match(reuse.html, /invalid or has expired/);
});

test('password reset by emailed link', async () => {
  const b = browser();
  const since = new Date().toISOString();
  await b.request('/forgot-password', { method: 'POST', form: { email } });
  const [message] = await outbox({ channel: 'email', to: email, since });
  assert.equal(message.subject, 'Reset your Northwind Tickets password');
  const link = message.text.match(/https?:\/\/\S+reset-password\/\S+/)[0];
  const landing = await b.request(link);
  const resetPage = new URL(landing.headers.get('location'), base);
  assert.equal(resetPage.pathname, '/reset-password');
  const resetToken = resetPage.searchParams.get('token');
  const { html } = await b.follow('/reset-password', { method: 'POST', form: { token: resetToken, password: newPassword, confirm: newPassword } });
  assert.match(html, /Your password has been changed/);
  const old = await browser().request('/sign-in', { method: 'POST', form: { email, password } });
  assert.equal(old.status, 401);
  const fresh = await browser().request('/sign-in', { method: 'POST', form: { email, password: newPassword } });
  assert.equal(fresh.headers.get('location'), '/account');
});

test('phone sign-in with an SMS code, and a resend replaces the first code', async () => {
  const b = browser();
  const phone = '+14155550142';
  await b.request('/sign-in/phone', { method: 'POST', form: { phone: '+1 (415) 555-0142' } });
  const [first] = await outbox({ channel: 'sms', to: phone });
  assert.match(first.body, /^Northwind Tickets: your sign-in code is \d{6}\./);
  await b.request('/sign-in/phone', { method: 'POST', form: { phone, resend: '1' } });
  const texts = await outbox({ channel: 'sms', to: phone });
  const latest = texts.at(-1);
  const firstCode = codeFrom(first.body);
  const latestCode = codeFrom(latest.body);
  if (firstCode !== latestCode) {
    const stale = await b.request('/sign-in/phone/verify', { method: 'POST', form: { phone, code: firstCode } });
    assert.equal(stale.status, 400);
  }
  const { html } = await b.follow('/sign-in/phone/verify', { method: 'POST', form: { phone, code: latestCode } });
  assert.match(html, /\+14155550142/);
});

test('TOTP two-factor enrolment and sign-in', async () => {
  const b = browser();
  await b.request('/sign-in', { method: 'POST', form: { email, password: newPassword } });
  await b.request('/account/two-factor', { method: 'POST', form: { password: newPassword } });
  const setup = await b.follow('/account/two-factor/setup');
  const uri = setup.html.match(/value="(otpauth:\/\/[^"]+)"/)[1].replaceAll('&amp;', '&');
  const secret = new URL(uri).searchParams.get('secret');
  totpSecret = secret;
  assert.equal(new URL(uri).searchParams.get('issuer'), 'Northwind Tickets');
  const enrolled = await b.follow('/account/two-factor/verify', { method: 'POST', form: { code: totp(secret) } });
  assert.match(enrolled.html, /data-testid="two-factor-status">On/);

  const next = browser();
  const signIn = await next.request('/sign-in', { method: 'POST', form: { email, password: newPassword } });
  assert.equal(signIn.headers.get('location'), '/two-factor');
  const wrong = await next.request('/two-factor', { method: 'POST', form: { code: '000000' } });
  assert.equal(wrong.status, 400);
  const { html } = await next.follow('/two-factor', { method: 'POST', form: { code: totp(secret) } });
  assert.match(html, /My account/);
});

test('receipt email carries a PDF', async () => {
  const b = browser();
  await b.request('/sign-in', { method: 'POST', form: { email, password: newPassword } });
  await b.request('/two-factor', { method: 'POST', form: { code: totp(totpSecret) } });
  const since = new Date().toISOString();
  const { html } = await b.follow('/account/receipt', { method: 'POST' });
  assert.match(html, /We have emailed your receipt/);
  const [message] = await outbox({ channel: 'email', to: email, since });
  assert.match(message.subject, /^Your tickets for .+ \(order NW-\d{6}\)$/);
  assert.equal(message.attachments.length, 1);
  assert.equal(message.attachments[0].contentType, 'application/pdf');
  assert.ok(message.attachments[0].size > 1000);
});
