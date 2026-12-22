// Server-rendered pages for Northwind Tickets. Plain HTML forms, no client JavaScript,
// so every step works in any browser and is easy to drive from a test.
import { APP_NAME, events, formatMoney } from './catalog.js';

export const escape = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

const styles = `
*{box-sizing:border-box}
body{margin:0;font:16px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111827;background:#f6f7f9}
a{color:#1d3f8f}
header{background:#fff;border-bottom:1px solid #e5e7eb}
.bar{max-width:60rem;margin:0 auto;padding:.9rem 1.25rem;display:flex;align-items:center;gap:1.5rem}
.brand{display:flex;align-items:center;gap:.5rem;font-weight:700;font-size:1.1rem;color:#1d3f8f;text-decoration:none;margin-right:auto}
nav{display:flex;gap:1.25rem;align-items:center;font-size:.95rem}
nav a{color:#374151;text-decoration:none}
nav a:hover{color:#1d3f8f}
main{max-width:60rem;margin:0 auto;padding:2.5rem 1.25rem 4rem}
.narrow{max-width:27rem;margin:0 auto}
.panel{background:#fff;border:1px solid #e5e7eb;border-radius:8px;padding:1.75rem}
h1{font-size:1.6rem;line-height:1.25;margin:0 0 .5rem}
h2{font-size:1.15rem;margin:2rem 0 .75rem}
p{margin:0 0 1rem}
.lead{color:#4b5563;margin-bottom:1.5rem}
.address{display:inline-block;max-width:100%;overflow-wrap:anywhere}
label{display:block;font-weight:600;font-size:.95rem;margin:1rem 0 .35rem}
input{display:block;width:100%;font:inherit;padding:.6rem .75rem;border:1px solid #c7ccd4;border-radius:6px;background:#fff}
input:focus{outline:2px solid #1d3f8f;outline-offset:1px;border-color:#1d3f8f}
input.code{font-family:Menlo,Consolas,monospace;font-size:1.35rem;letter-spacing:.35rem;text-align:center}
.hint{font-size:.85rem;color:#6b7280;margin:.35rem 0 0}
button,.button{display:inline-block;font:inherit;font-weight:600;padding:.65rem 1.2rem;border-radius:6px;border:1px solid #1d3f8f;background:#1d3f8f;color:#fff;cursor:pointer;text-decoration:none}
button.secondary,.button.secondary{background:#fff;color:#1d3f8f}
form .actions{margin-top:1.5rem;display:flex;gap:.75rem;align-items:center;flex-wrap:wrap}
.links{margin-top:1.25rem;font-size:.92rem;display:flex;flex-direction:column;gap:.35rem}
.alert{border-radius:6px;padding:.75rem 1rem;margin:0 0 1.25rem;font-size:.95rem}
.alert.error{background:#fef2f2;border:1px solid #fecaca;color:#991b1b}
.alert.ok{background:#f0fdf4;border:1px solid #bbf7d0;color:#166534}
.events{list-style:none;padding:0;margin:0;border-top:1px solid #e5e7eb}
.events li{display:flex;gap:1rem;align-items:center;padding:1rem 0;border-bottom:1px solid #e5e7eb}
.events .what{flex:1}
.events .name{font-weight:600}
.events .meta{color:#6b7280;font-size:.92rem}
dl{display:grid;grid-template-columns:10rem 1fr;gap:.6rem 1rem;margin:0}
dt{color:#6b7280}
dd{margin:0}
.status-on{color:#166534;font-weight:600}
.status-off{color:#92400e;font-weight:600}
table.order{width:100%;border-collapse:collapse;margin:.5rem 0 1rem}
table.order td{padding:.45rem 0;border-bottom:1px solid #eef0f3}
table.order td:last-child{text-align:right}
.qr{display:flex;gap:1.5rem;align-items:flex-start;flex-wrap:wrap;margin:1rem 0}
.qr svg{width:180px;height:180px;border:1px solid #e5e7eb;border-radius:6px;padding:6px;background:#fff}
code.secret{display:block;font:1rem/1.4 Menlo,Consolas,monospace;letter-spacing:.08rem;word-break:break-all;background:#f3f4f6;border-radius:6px;padding:.6rem .75rem;margin:.35rem 0}
.backup{columns:2;font-family:Menlo,Consolas,monospace;font-size:.92rem;padding-left:1.2rem}
details{margin:.75rem 0}
summary{cursor:pointer;color:#1d3f8f}
footer{max-width:60rem;margin:0 auto;padding:0 1.25rem 2.5rem;color:#6b7280;font-size:.85rem}
`;

const ticketIcon = `<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1d3f8f" d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2.2a2.3 2.3 0 0 0 0 4.6V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3.2a2.3 2.3 0 0 0 0-4.6z"/><path fill="#fff" d="M9 8h1.5v1.5H9zm0 3.25h1.5v1.5H9zm0 3.25h1.5V16H9z"/></svg>`;

export function page({ title, user, body, narrow = false }) {
  const nav = user
    ? `<a href="/">Events</a><a href="/account">My account</a><form method="post" action="/sign-out" style="margin:0"><button class="secondary" type="submit">Sign out</button></form>`
    : `<a href="/">Events</a><a href="/sign-in">Sign in</a><a class="button" href="/sign-up">Create account</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} | ${APP_NAME}</title>
<style>${styles}</style>
</head>
<body>
<header><div class="bar"><a class="brand" href="/">${ticketIcon}<span>${APP_NAME}</span></a><nav aria-label="Main">${nav}</nav></div></header>
<main>${narrow ? `<div class="narrow">${body}</div>` : body}</main>
<footer>${APP_NAME} is a demo ticketing site for testing sign-up, sign-in and account recovery emails and texts.</footer>
</body>
</html>`;
}

const alert = (message, kind = 'error') =>
  message ? `<div class="alert ${kind}" role="${kind === 'error' ? 'alert' : 'status'}">${escape(message)}</div>` : '';

export function homePage({ user }) {
  const list = events
    .map(
      (event) => `<li><div class="what"><div class="name">${escape(event.name)}</div><div class="meta">${escape(event.venue)} &middot; ${escape(event.date)}</div></div>
<div class="meta">from ${formatMoney(event.priceCents)}</div><a class="button secondary" href="${user ? '/account#tickets' : '/sign-up'}">Get tickets</a></li>`,
    )
    .join('\n');
  return page({
    title: 'Live music and theatre in Wellington',
    user,
    body: `<h1>Live music and theatre in Wellington</h1>
<p class="lead">Book seats for this season's concerts and plays. Your tickets and receipts live in your account.</p>
<ul class="events">${list}</ul>`,
  });
}

export function signUpPage({ error, values = {} }) {
  return page({
    title: 'Create your account',
    narrow: true,
    body: `<div class="panel"><h1>Create your account</h1>
<p class="lead">We'll email you a code to confirm your address.</p>
${alert(error)}
<form method="post" action="/sign-up">
<label for="name">Full name</label><input id="name" name="name" autocomplete="name" required value="${escape(values.name)}">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required value="${escape(values.email)}">
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="10" required>
<p class="hint">At least 10 characters.</p>
<div class="actions"><button type="submit">Create account</button></div>
</form>
<div class="links"><span>Already have an account? <a href="/sign-in">Sign in</a></span></div></div>`,
  });
}

export function verifyEmailPage({ email, error, notice }) {
  return page({
    title: 'Check your email',
    narrow: true,
    body: `<div class="panel"><h1>Check your email</h1>
<p class="lead">We sent a 6-digit code to <strong class="address" data-testid="pending-email">${escape(email)}</strong>. It expires in 5 minutes.</p>
${alert(error)}${alert(notice, 'ok')}
<form method="post" action="/verify-email">
<input type="hidden" name="email" value="${escape(email)}">
<label for="code">Verification code</label>
<input id="code" name="code" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
<div class="actions"><button type="submit">Verify email</button></div>
</form>
<form method="post" action="/verify-email/resend" class="links"><input type="hidden" name="email" value="${escape(email)}"><span>Didn't get it? <button class="secondary" type="submit">Send a new code</button></span></form></div>`,
  });
}

export function signInPage({ error, notice, values = {} }) {
  return page({
    title: 'Sign in',
    narrow: true,
    body: `<div class="panel"><h1>Sign in</h1>
${alert(error)}${alert(notice, 'ok')}
<form method="post" action="/sign-in">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required value="${escape(values.email)}">
<label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<div class="actions"><button type="submit">Sign in</button></div>
</form>
<div class="links">
<a href="/magic-link">Email me a sign-in link</a>
<a href="/sign-in/phone">Sign in with a text message</a>
<a href="/forgot-password">Forgot your password?</a>
<span>New to ${APP_NAME}? <a href="/sign-up">Create an account</a></span>
</div></div>`,
  });
}

export function magicLinkPage({ error, sentTo }) {
  const body = sentTo
    ? `<h1>Check your inbox</h1><p class="lead" role="status">We sent a sign-in link to <strong class="address" data-testid="sent-to">${escape(sentTo)}</strong>. It expires in 10 minutes and works once.</p><p><a href="/magic-link">Use a different email</a></p>`
    : `<h1>Sign in with an email link</h1><p class="lead">No password needed. We'll email you a link that signs you in.</p>
${alert(error)}
<form method="post" action="/magic-link">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
<div class="actions"><button type="submit">Email me a link</button></div>
</form><div class="links"><a href="/sign-in">Sign in with a password instead</a></div>`;
  return page({ title: 'Sign in with an email link', narrow: true, body: `<div class="panel">${body}</div>` });
}

export function forgotPasswordPage({ error, sentTo }) {
  const body = sentTo
    ? `<h1>Check your inbox</h1><p class="lead" role="status">If an account exists for <strong class="address" data-testid="sent-to">${escape(sentTo)}</strong>, we've emailed a link to reset the password. It expires in 60 minutes.</p><p><a href="/sign-in">Back to sign in</a></p>`
    : `<h1>Reset your password</h1><p class="lead">Enter the email you use for ${APP_NAME} and we'll send you a reset link.</p>
${alert(error)}
<form method="post" action="/forgot-password">
<label for="email">Email</label><input id="email" name="email" type="email" autocomplete="email" required>
<div class="actions"><button type="submit">Send reset link</button></div>
</form><div class="links"><a href="/sign-in">Back to sign in</a></div>`;
  return page({ title: 'Reset your password', narrow: true, body: `<div class="panel">${body}</div>` });
}

export function resetPasswordPage({ token, error }) {
  const body = token
    ? `<h1>Choose a new password</h1>${alert(error)}
<form method="post" action="/reset-password">
<input type="hidden" name="token" value="${escape(token)}">
<label for="password">New password</label><input id="password" name="password" type="password" autocomplete="new-password" minlength="10" required>
<label for="confirm">Confirm new password</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="10" required>
<div class="actions"><button type="submit">Save new password</button></div>
</form>`
    : `<h1>This reset link has expired</h1>${alert(error || 'The link is invalid or has already been used.')}<p><a href="/forgot-password">Request a new link</a></p>`;
  return page({ title: 'Choose a new password', narrow: true, body: `<div class="panel">${body}</div>` });
}

export function phoneSignInPage({ error, values = {} }) {
  return page({
    title: 'Sign in with a text message',
    narrow: true,
    body: `<div class="panel"><h1>Sign in with a text message</h1>
<p class="lead">We'll text a 6-digit code to your mobile. New here? The code creates your account.</p>
${alert(error)}
<form method="post" action="/sign-in/phone">
<label for="phone">Mobile number</label><input id="phone" name="phone" type="tel" autocomplete="tel" placeholder="+64 21 123 4567" required value="${escape(values.phone)}">
<p class="hint">Include your country code, for example +1 for the US.</p>
<div class="actions"><button type="submit">Text me a code</button></div>
</form><div class="links"><a href="/sign-in">Sign in with email instead</a></div></div>`,
  });
}

export function phoneVerifyPage({ phone, error, notice }) {
  return page({
    title: 'Enter the code we texted you',
    narrow: true,
    body: `<div class="panel"><h1>Enter the code we texted you</h1>
<p class="lead">We sent a 6-digit code to <strong class="address" data-testid="pending-phone">${escape(phone)}</strong>. It expires in 5 minutes.</p>
${alert(error)}${alert(notice, 'ok')}
<form method="post" action="/sign-in/phone/verify">
<input type="hidden" name="phone" value="${escape(phone)}">
<label for="code">Code</label>
<input id="code" name="code" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
<div class="actions"><button type="submit">Verify and sign in</button></div>
</form>
<form method="post" action="/sign-in/phone" class="links"><input type="hidden" name="phone" value="${escape(phone)}"><input type="hidden" name="resend" value="1"><span>No text? <button class="secondary" type="submit">Send a new code</button></span></form></div>`,
  });
}

export function twoFactorChallengePage({ error }) {
  return page({
    title: 'Two-factor authentication',
    narrow: true,
    body: `<div class="panel"><h1>Two-factor authentication</h1>
<p class="lead">Open your authenticator app and enter the 6-digit code for ${APP_NAME}.</p>
${alert(error)}
<form method="post" action="/two-factor">
<label for="code">Authentication code</label>
<input id="code" name="code" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
<div class="actions"><button type="submit">Verify</button></div>
</form></div>`,
  });
}

export function accountPage({ user, order, notice, error }) {
  const verified = user.emailVerified ? '<span class="status-on">Verified</span>' : '<span class="status-off">Not verified</span>';
  const phoneEmail = user.email.endsWith('@phone.northwind.test');
  const twoFactor = user.twoFactorEnabled
    ? '<span class="status-on" data-testid="two-factor-status">On</span>'
    : '<span class="status-off" data-testid="two-factor-status">Off</span> &middot; <a href="/account/two-factor">Set up an authenticator app</a>';
  return page({
    title: 'My account',
    user,
    body: `<h1>${user.name ? `Welcome back, ${escape(user.name)}` : 'Welcome back'}</h1>
<p class="lead">Manage your sign-in details and tickets.</p>
${alert(error)}${alert(notice, 'ok')}
<div class="panel"><h2 style="margin-top:0">Account</h2>
<dl>
${user.name ? `<dt>Name</dt><dd data-testid="account-name">${escape(user.name)}</dd>` : ''}
${phoneEmail ? '' : `<dt>Email</dt><dd><span class="address" data-testid="account-email">${escape(user.email)}</span> &middot; ${verified}</dd>`}
${user.phoneNumber ? `<dt>Mobile</dt><dd><span data-testid="account-phone">${escape(user.phoneNumber)}</span> &middot; ${user.phoneNumberVerified ? '<span class="status-on">Verified</span>' : '<span class="status-off">Not verified</span>'}</dd>` : ''}
<dt>Two-factor</dt><dd>${twoFactor}</dd>
</dl></div>
<h2 id="tickets">Your tickets</h2>
<div class="panel">
<p><strong>${escape(order.event.name)}</strong><br><span class="hint">${escape(order.event.venue)} &middot; ${escape(order.event.date)}</span></p>
<table class="order">
<tr><td>Order</td><td data-testid="order-number">${escape(order.number)}</td></tr>
<tr><td>${escape(order.ticketType)} x ${order.quantity}</td><td>${formatMoney(order.subtotalCents)}</td></tr>
<tr><td>Booking fees</td><td>${formatMoney(order.feesCents)}</td></tr>
<tr><td><strong>Total paid (${order.currency})</strong></td><td><strong data-testid="order-total">${formatMoney(order.totalCents)}</strong></td></tr>
</table>
${phoneEmail ? '' : `<form method="post" action="/account/receipt"><button class="secondary" type="submit">Email my receipt</button></form>`}
</div>`,
  });
}

export function twoFactorPasswordPage({ user, error }) {
  return page({
    title: 'Set up two-factor authentication',
    user,
    narrow: true,
    body: `<div class="panel"><h1>Set up two-factor authentication</h1>
<p class="lead">After you turn this on, signing in will ask for a code from an authenticator app such as Google Authenticator, 1Password or Authy.</p>
${alert(error)}
<form method="post" action="/account/two-factor">
<label for="password">Confirm your password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
<div class="actions"><button type="submit">Continue</button><a href="/account">Cancel</a></div>
</form></div>`,
  });
}

export function twoFactorEnrolPage({ user, qrSvg, secret, totpURI, backupCodes, error }) {
  return page({
    title: 'Scan the QR code',
    user,
    narrow: true,
    body: `<div class="panel"><h1>Scan the QR code</h1>
<p class="lead">Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
${alert(error)}
<div class="qr">${qrSvg}</div>
<details open><summary>Can't scan it? Enter this setup key</summary>
<code class="secret" data-testid="totp-secret">${escape(secret)}</code>
<label for="totp-uri">Setup link</label><input id="totp-uri" data-testid="totp-uri" readonly value="${escape(totpURI)}">
</details>
${backupCodes?.length ? `<details><summary>Backup codes</summary><p class="hint">Each code signs you in once if you lose your phone. Store them somewhere safe.</p><ul class="backup" data-testid="backup-codes">${backupCodes.map((c) => `<li>${escape(c)}</li>`).join('')}</ul></details>` : ''}
<form method="post" action="/account/two-factor/verify">
<label for="code">Code from your app</label>
<input id="code" name="code" class="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required>
<div class="actions"><button type="submit">Turn on two-factor</button></div>
</form></div>`,
  });
}

export function helpPage({ user }) {
  return page({
    title: 'Help centre',
    user,
    narrow: true,
    body: `<div class="panel"><h1>Help centre</h1><p>Questions about an order or your account? This is a demo site, so there's no one to answer them, but the sign-in and recovery emails link here just like a real one would.</p><p><a href="/">Back to events</a></p></div>`,
  });
}

export function notFoundPage({ user }) {
  return page({ title: 'Page not found', user, narrow: true, body: `<div class="panel"><h1>Page not found</h1><p><a href="/">Back to events</a></p></div>` });
}
