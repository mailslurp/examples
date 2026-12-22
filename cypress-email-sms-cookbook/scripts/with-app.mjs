#!/usr/bin/env node
// Start the Northwind Tickets demo app (../auth-test-app), wait until it answers, run a
// command (usually `cypress run`), then stop the app. The app and Cypress share one random
// TEST_OUTBOX_TOKEN, which unlocks the app's test-only SMS outbox for the Node tasks.
//
//   node scripts/with-app.mjs cypress run --browser chrome
//   node scripts/with-app.mjs            # just run the app until Ctrl+C
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (existsSync(join(root, ".env"))) process.loadEnvFile(join(root, ".env"));

//<gen>cypress_cookbook_with_app
const appUrl = process.env.APP_URL ?? "http://localhost:4320";
const env = {
  ...process.env,
  APP_URL: appUrl,
  PORT: new URL(appUrl).port || "4320",
  // Real email through MailSlurp when there is a key; otherwise the app keeps mail in memory.
  MAIL_TRANSPORT: process.env.MAIL_TRANSPORT ?? (process.env.MAILSLURP_API_KEY ? "mailslurp" : "memory"),
  SMS_TRANSPORT: process.env.SMS_TRANSPORT ?? "memory",
  TEST_OUTBOX_TOKEN: process.env.TEST_OUTBOX_TOKEN ?? randomBytes(16).toString("hex"),
};
//</gen>
env.PATH = [join(root, "node_modules", ".bin"), env.PATH].join(delimiter);

const healthy = () => fetch(`${appUrl}/healthz`).then((r) => r.ok, () => false);
if (await healthy()) {
  console.error(`Something is already answering on ${appUrl}. Stop it or set APP_URL to a free port.`);
  process.exit(1);
}

const app = spawn(process.execPath, [join(root, "..", "auth-test-app", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
const prefix = (stream, out) => stream.on("data", (chunk) => out.write(String(chunk).replace(/^(?=.)/gm, "[app] ")));
prefix(app.stdout, process.stdout);
prefix(app.stderr, process.stderr);
const appExited = new Promise((resolve) => app.once("exit", resolve));

const started = Date.now();
while (!(await healthy())) {
  if (app.exitCode !== null || Date.now() - started > 30_000) {
    console.error(`The demo app did not start on ${appUrl}.`);
    app.kill("SIGTERM");
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 200));
}

const stopApp = async () => {
  if (app.exitCode === null) app.kill("SIGTERM"); // the app deletes its sender inbox on exit
  await appExited;
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stopApp().then(() => process.exit(130)));

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.log(`Northwind Tickets is running at ${appUrl}. Press Ctrl+C to stop.`);
  await appExited;
} else {
  const child = spawn(command, args, { env, stdio: "inherit" });
  const code = await new Promise((resolve) => child.once("exit", (c) => resolve(c ?? 1)));
  await stopApp();
  process.exit(code);
}
