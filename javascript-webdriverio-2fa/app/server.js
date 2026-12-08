// A small sign-in app with authenticator-app (TOTP) two-factor authentication, for the TOTP spec.
// Users sign up, scan or copy an otpauth:// URL into an authenticator, confirm one code to turn 2FA on,
// then need a fresh code at every sign-in. Users and sessions live in memory; nothing is sent anywhere.
// Run it on its own with `npm start`, or let wdio.conf.js start it for the tests.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { generateSecret, generateURI, verify } from "otplib";

const ISSUER = "WDIO 2FA Demo";
const users = new Map(); // email -> { password, secret, enabled, lastTimeStep }
const sessions = new Map(); // session id -> { email, stage: "setup" | "mfa" | "signed-in", failures }

//<gen>wdio_totp_app_verify
// Accept the current 30-second code or its neighbor (clock drift), and never the same code twice.
async function checkCode(user, token) {
  if (!/^\d{6}$/.test(token)) return false;
  const result = await verify({
    secret: user.secret,
    token,
    epochTolerance: 30,
    afterTimeStep: user.lastTimeStep,
  });
  if (!result.valid) return false;
  user.lastTimeStep = result.timeStep;
  return true;
}
//</gen>

const escape = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function page(title, body) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escape(title)} - ${ISSUER}</title>
<style>
body{font-family:system-ui,sans-serif;background:#f4f6fb;color:#1c2333;margin:0;padding:48px 16px}
main{max-width:520px;margin:0 auto;background:#fff;border:1px solid #dde3ee;border-radius:12px;padding:28px 32px}
h1{font-size:1.4rem;margin:0 0 16px}label{display:block;font-weight:600;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;padding:10px;border:1px solid #b9c3d6;border-radius:8px;font-size:1rem}
button{margin-top:18px;padding:10px 18px;border:0;border-radius:8px;background:#2f5bea;color:#fff;font-size:1rem}
code{display:block;word-break:break-all;background:#eef2fa;padding:10px;border-radius:8px;font-size:.85rem}
[role=alert]{color:#b42318;font-weight:600}[role=status]{color:#067647;font-weight:600}p.brand{color:#5b6477;margin:0 0 8px}
</style></head><body><main><p class="brand">${ISSUER}</p>${body}</main></body></html>`;
}

const signInForm = (message = "") => page("Sign in", `<h1>Sign in</h1>${message}
<form method="post" action="/signin">
<label for="email">Email</label><input id="email" name="email" type="email" required>
<label for="password">Password</label><input id="password" name="password" type="password" required>
<button type="submit">Sign in</button></form>
<p><a href="/signup">Create an account</a></p>`);

const signUpForm = () => page("Create an account", `<h1>Create an account</h1>
<form method="post" action="/signup">
<label for="email">Email</label><input id="email" name="email" type="email" required>
<label for="password">Password</label><input id="password" name="password" type="password" required>
<button type="submit">Create account</button></form>`);

const setupForm = (email, user, message = "") => {
  const otpauthUrl = generateURI({ issuer: ISSUER, label: email, secret: user.secret });
  return page("Set up two-factor authentication", `<h1>Set up two-factor authentication</h1>${message}
<p>Add this account to your authenticator app. Most apps scan a QR code made from this link:</p>
<code id="otpauth-url">${escape(otpauthUrl)}</code>
<p>Or enter the key by hand: <strong id="secret">${escape(user.secret)}</strong></p>
<form method="post" action="/setup-2fa">
<label for="code">Code from your app</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required>
<button type="submit">Turn on 2FA</button></form>`);
};

const codeForm = (message = "") => page("Two-factor authentication", `<h1>Enter your authenticator code</h1>${message}
<form method="post" action="/2fa">
<label for="code">6-digit code</label><input id="code" name="code" inputmode="numeric" autocomplete="one-time-code" required>
<button type="submit">Verify</button></form>`);

async function readForm(req) {
  let body = "";
  for await (const chunk of req) body += chunk;
  return Object.fromEntries(new URLSearchParams(body));
}

function currentSession(req) {
  const id = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
  return id ? { id, ...sessions.get(id) } : null;
}

function startSession(res, data) {
  const id = randomUUID();
  sessions.set(id, data);
  res.setHeader("set-cookie", `sid=${id}; HttpOnly; SameSite=Lax; Path=/`);
  return id;
}

function send(res, status, html) {
  res.writeHead(status, { "content-type": "text/html; charset=utf-8" }).end(html);
}

function redirect(res, location) {
  res.writeHead(303, { location }).end();
}

export function createApp() {
  return createServer(async (req, res) => {
    const { pathname, searchParams } = new URL(req.url, "http://localhost");
    const session = currentSession(req);
    const user = session?.email ? users.get(session.email) : undefined;

    if (req.method === "GET" && pathname === "/") {
      const message = searchParams.has("enabled")
        ? `<p role="status">Two-factor authentication is on. Sign in to continue.</p>`
        : "";
      return send(res, 200, signInForm(message));
    }
    if (req.method === "GET" && pathname === "/signup") return send(res, 200, signUpForm());

    if (req.method === "POST" && pathname === "/signup") {
      const { email, password } = await readForm(req);
      if (users.has(email)) return send(res, 409, signInForm(`<p role="alert">That account already exists.</p>`));
      users.set(email, { password, secret: generateSecret(), enabled: false, lastTimeStep: undefined });
      startSession(res, { email, stage: "setup" });
      return redirect(res, "/setup-2fa");
    }

    if (pathname === "/setup-2fa" && session?.stage === "setup" && user) {
      if (req.method === "GET") return send(res, 200, setupForm(session.email, user));
      const { code } = await readForm(req);
      if (!(await checkCode(user, code))) {
        return send(res, 401, setupForm(session.email, user, `<p role="alert">That code is incorrect.</p>`));
      }
      user.enabled = true;
      sessions.delete(session.id);
      return redirect(res, "/?enabled=1");
    }

    if (req.method === "POST" && pathname === "/signin") {
      const { email, password } = await readForm(req);
      const account = users.get(email);
      if (!account || account.password !== password) {
        return send(res, 401, signInForm(`<p role="alert">Incorrect email or password.</p>`));
      }
      startSession(res, { email, stage: account.enabled ? "mfa" : "setup", failures: 0 });
      return redirect(res, account.enabled ? "/2fa" : "/setup-2fa");
    }

    if (pathname === "/2fa" && session?.stage === "mfa" && user) {
      if (req.method === "GET") return send(res, 200, codeForm());
      const { code } = await readForm(req);
      if (!(await checkCode(user, code))) {
        const failures = (session.failures ?? 0) + 1;
        if (failures >= 5) {
          sessions.delete(session.id);
          return send(res, 429, signInForm(`<p role="alert">Too many incorrect codes. Sign in again.</p>`));
        }
        sessions.set(session.id, { ...sessions.get(session.id), failures });
        return send(res, 401, codeForm(`<p role="alert">That code is incorrect.</p>`));
      }
      sessions.set(session.id, { email: session.email, stage: "signed-in" });
      return redirect(res, "/account");
    }

    if (req.method === "GET" && pathname === "/account" && session?.stage === "signed-in") {
      return send(res, 200, page("Account", `<h1>Your account</h1><p role="status">Signed in as ${escape(session.email)}</p>`));
    }

    if (req.method === "GET" && pathname === "/favicon.ico") return res.writeHead(204).end();
    return redirect(res, "/");
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 4320);
  createApp().listen(port, "127.0.0.1", () => console.log(`TOTP demo app on http://127.0.0.1:${port}`));
}
