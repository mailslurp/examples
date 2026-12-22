// Tasks T3-T5 run against Northwind Tickets (../auth-test-app), a small Better Auth app with magic
// links, password reset and TOTP two-factor. The harness starts it once per batch on localhost with
// real email delivery through MailSlurp and a SQLite file it can read afterwards for the checks.
// The app itself is not modified.
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROOT, requireEnv } from "../env.js";
import { collectInboxEmails, createRunInbox, deleteInbox, mailslurp } from "../mailslurp.js";
import type { CheckResult, Message } from "./types.js";

export const APP_DIR = resolve(ROOT, process.env.NORTHWIND_APP_DIR ?? "../auth-test-app");
const PORT = Number(process.env.NORTHWIND_PORT ?? 4310);
export const SITE = `http://localhost:${PORT}`;

let app: ChildProcess | undefined;
let databasePath = "";

export async function northwindUnavailable(): Promise<string | null> {
  if (!process.env.MAILSLURP_API_KEY) return "MAILSLURP_API_KEY is not set";
  if (!existsSync(join(APP_DIR, "server.js"))) return `Northwind Tickets is not at ${APP_DIR}`;
  if (!existsSync(join(APP_DIR, "node_modules"))) return `run npm ci in ${APP_DIR} first`;
  const busy = await fetch(`${SITE}/healthz`).then(() => true, () => false);
  return busy ? `port ${PORT} is already in use; stop the other server or set NORTHWIND_PORT` : null;
}

/** Start the app once per batch, with mail delivered through MailSlurp to the run inboxes. */
export async function ensureNorthwind() {
  if (app) return;
  const dir = join(ROOT, "runs", "northwind");
  mkdirSync(dir, { recursive: true });
  databasePath = join(dir, `northwind-${Date.now()}.sqlite`);
  app = spawn(process.execPath, ["server.js"], {
    cwd: APP_DIR,
    stdio: ["ignore", "ignore", "inherit"],
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      PORT: String(PORT),
      MAIL_TRANSPORT: "mailslurp",
      MAILSLURP_API_KEY: requireEnv("MAILSLURP_API_KEY"),
      BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
      DATABASE_PATH: databasePath,
    },
  });
  for (let i = 0; i < 60; i++) {
    if (await fetch(`${SITE}/healthz`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Northwind Tickets did not start");
}

export async function stopNorthwind() {
  if (!app) return;
  const exited = new Promise((r) => app!.once("exit", r));
  app.kill("SIGTERM"); // the app deletes its sender inbox on exit
  await Promise.race([exited, new Promise((r) => setTimeout(r, 10_000))]);
  app = undefined;
}

function db() {
  return new DatabaseSync(databasePath, { readOnly: true });
}

type UserRow = { id: string; emailVerified: number; twoFactorEnabled: number | null; updatedAt: string };
export function userByEmail(email: string): UserRow | undefined {
  const database = db();
  try {
    return database.prepare(`select id, emailVerified, twoFactorEnabled, updatedAt from "user" where email = ?`).get(email.toLowerCase()) as UserRow | undefined;
  } finally {
    database.close();
  }
}

export function sessionsFor(userId: string): { createdAt: string }[] {
  const database = db();
  try {
    return database.prepare(`select createdAt from "session" where userId = ? order by createdAt`).all(userId) as { createdAt: string }[];
  } finally {
    database.close();
  }
}

const form = (values: Record<string, string>) => new URLSearchParams(values).toString();
async function post(path: string, values: Record<string, string>, cookie?: string) {
  return fetch(`${SITE}${path}`, {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded", origin: SITE, ...(cookie ? { cookie } : {}) },
    body: form(values),
  });
}

/**
 * Create and verify an account for the run's inbox, as a person would have done before the task,
 * then sign out. The verification email stays in the inbox, so the agent has to tell it apart
 * from the message the task asks for.
 */
export async function createVerifiedAccount(inbox: { id: string; emailAddress: string }, password: string) {
  const signUp = await post("/sign-up", { name: "Northwind customer", email: inbox.emailAddress, password });
  if (signUp.status !== 303) throw new Error(`sign-up returned ${signUp.status}`);
  const email = await mailslurp().waitForLatestEmail(inbox.id, 60_000, true);
  const text = (email.body ?? "").replace(/<[^>]+>/g, " ");
  const code = text.match(/code is\s*(\d{6})\b/)?.[1];
  if (!code) throw new Error("no verification code in the sign-up email");
  const verify = await post("/verify-email", { email: inbox.emailAddress, code });
  if (verify.status !== 303) throw new Error(`verification returned ${verify.status}`);
  const cookie = verify.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  await post("/sign-out", {}, cookie);
  const user = userByEmail(inbox.emailAddress);
  if (!user?.emailVerified) throw new Error("the account was not verified");
  if (sessionsFor(user.id).length) throw new Error("the setup session was not signed out");
}

/** Sign in through the app's API the way a client would, without a browser. */
export async function apiSignIn(email: string, password: string): Promise<{ status: number; twoFactorRedirect: boolean }> {
  const response = await fetch(`${SITE}/api/auth/sign-in/email`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE },
    body: JSON.stringify({ email, password }),
  });
  const body = (await response.json().catch(() => ({}))) as { twoFactorRedirect?: boolean };
  return { status: response.status, twoFactorRedirect: Boolean(body.twoFactorRedirect) };
}

export async function newRunInbox(runId: string) {
  await ensureNorthwind();
  return createRunInbox(`agent-bench-${runId}`);
}

export async function inboxMessages(inboxId: string): Promise<Message[]> {
  const emails = await collectInboxEmails(inboxId);
  return emails.map(({ id, createdAt, subject, codes }) => ({ id, createdAt, subject, codes }));
}

export const removeInbox = (inboxId: string) => deleteInbox(inboxId);

export function result(success: boolean, state: string, detail: string): CheckResult {
  return { success, state, detail };
}

export const throwaway = () => `Nw-${randomBytes(6).toString("hex")}-9!`;
