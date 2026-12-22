// Starts and stops the Northwind Tickets demo app (../auth-test-app) from wdio.conf.ts. Runs in the
// WebdriverIO launcher process, once per run, before any worker starts.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MailSlurp } from "mailslurp-client";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
let app: ChildProcess | undefined;
let senderInboxId: string | undefined;

//<gen>wdio_cookbook_start_app
export async function startApp(appUrl: string) {
  const mailslurp = new MailSlurp({ apiKey: process.env.MAILSLURP_API_KEY! });
  // The run creates the inbox the app sends from and deletes it in stopApp. The expiry is a
  // safety net in case the run is killed before then.
  const sender = await mailslurp.createInboxWithOptions({
    name: "Northwind Tickets",
    description: "Sender inbox for one WebdriverIO cookbook run",
    expiresIn: 60 * 60_000,
  });
  senderInboxId = sender.id;

  // Workers are started after onPrepare and inherit process.env, so they can read the token.
  process.env.TEST_OUTBOX_TOKEN ??= randomBytes(16).toString("hex");
  process.env.APP_URL = appUrl;

  mkdirSync(join(root, "output"), { recursive: true });
  const log = createWriteStream(join(root, "output", "northwind-app.log"));
  app = spawn(process.execPath, [join(root, "..", "auth-test-app", "server.js")], {
    env: {
      ...process.env,
      PORT: new URL(appUrl).port,
      APP_URL: appUrl,
      MAIL_TRANSPORT: "mailslurp",
      MAIL_SENDER_INBOX_ID: sender.id,
      SMS_TRANSPORT: "memory",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  app.stdout!.pipe(log);
  app.stderr!.pipe(log);

  const started = Date.now();
  while (!(await fetch(`${appUrl}/healthz`).then((r) => r.ok, () => false))) {
    if (app.exitCode !== null || Date.now() - started > 30_000) {
      await stopApp();
      throw new Error(`The demo app did not start on ${appUrl}; see output/northwind-app.log`);
    }
    await new Promise((r) => setTimeout(r, 200));
  }
}

export async function stopApp() {
  if (app && app.exitCode === null) {
    const exited = new Promise((r) => app!.once("exit", r));
    app.kill("SIGTERM"); // a clean shutdown, never a hard kill
    const timer = setTimeout(() => app!.kill("SIGKILL"), 10_000);
    await exited;
    clearTimeout(timer);
  }
  if (senderInboxId) {
    await new MailSlurp({ apiKey: process.env.MAILSLURP_API_KEY! }).deleteInbox(senderInboxId);
    senderInboxId = undefined;
  }
}
//</gen>
