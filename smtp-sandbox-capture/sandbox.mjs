import { MailSlurp } from "mailslurp-client";
import nodemailer from "nodemailer";

const apiKey = process.env.MAILSLURP_API_KEY;
if (!apiKey) throw new Error("Set MAILSLURP_API_KEY");
const ms = new MailSlurp({ apiKey });

const inbox = await ms.createInboxWithOptions({
  virtualInbox: true,
  expiresIn: 600_000,
});
const inboxId = inbox.id;
if (!inbox.virtualInbox || !inboxId) throw new Error("Expected a sandbox");

// Older SDKs can use the same two endpoints directly.
async function request(path, method = "GET") {
  const base = "https://api.mailslurp.com/inboxes/";
  const response = await fetch(base + encodeURIComponent(inboxId) + path, {
    method, headers: { "x-api-key": apiKey },
    redirect: "error", signal: AbortSignal.timeout(40000),
  });
  if (!response.ok) throw new Error("Sandbox HTTP " + response.status);
  return response.json();
}

const api = ms.inboxController;
const { credential, password } = api.getOrCreateSandboxSmtpAccess
  ? await api.getOrCreateSandboxSmtpAccess({ inboxId })
  : await request("/smtp-capture-credentials/setup", "POST");
const { id, username, host, port } = credential;
if (!password || !id || credential.inboxId !== inboxId ||
    username !== "mscap_" + id || host !== "mailslurp.mx" ||
    ![465, 2465].includes(port)) throw new Error("Expected capture-only SMTP");

const client = nodemailer.createTransport({
  host, port, secure: true, auth: { user: username, pass: password },
});
await client.verify();

const to = crypto.randomUUID() + "@example.test";
const subject = "Reset your password";
const text = "Your test code is 672195";
const since = new Date();
await client.sendMail({
  from: "accounts@example.test", to, subject, text,
});

const args = { to, subjectContains: subject, timeout: 30000 };
const query = new URLSearchParams({ ...args, since: since.toISOString() });
const mail = api.waitForCapturedEmail
  ? await api.waitForCapturedEmail({ inboxId, since, ...args })
  : await request("/sent/wait-for-captured?" + query);
if (!mail.virtualSend || mail.transport === "SANDBOX_LOCAL" ||
    mail.inboxId !== inboxId || mail.subject !== subject ||
    mail.to?.length !== 1 || mail.to[0] !== to) {
  throw new Error("Unexpected capture");
}
const { content } = await ms.sentController.getRawSentEmailJson({
  emailId: mail.id,
});
if (content.trim() !== text) throw new Error("Incorrect test code");
console.log("SMTP capture verified");
