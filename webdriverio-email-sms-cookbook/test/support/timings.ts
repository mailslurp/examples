// Records every email, SMS and TOTP wait. When TIMINGS_FILE is set, the afterTest hook in
// wdio.conf.ts writes one CSV row per wait (and one per test without waits). Each worker
// appends its own rows, so parallel workers can share the file.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname } from "node:path";

export type Wait = {
  kind: "email" | "sms" | "totp";
  label: string;
  /** api-wait: one held request to a wait endpoint; poll: list the inbox every 250 ms with browser.waitUntil. */
  strategy?: "api-wait" | "poll" | "outbox";
  /** From the start of the wait call until the test had the message. */
  waitMs: number;
  /** The message's received time (MailSlurp's createdAt, or the app's sentAt for a text) minus the time just before the click. */
  deliveryMs?: number;
};

const header = "run,file,test,status,test_ms,wait_kind,wait_label,strategy,wait_ms,delivery_ms\n";
let waits: Wait[] = [];

export function recordWait(wait: Wait) {
  waits.push(wait);
}

export function writeTimings(test: { file?: string; parent?: string; title: string }, passed: boolean, durationMs: number) {
  const mine = waits;
  waits = [];
  const file = process.env.TIMINGS_FILE;
  if (!file) return;
  if (!existsSync(file)) {
    mkdirSync(dirname(file), { recursive: true });
    try {
      writeFileSync(file, header, { flag: "wx" }); // another worker may have just created it
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
  const run = process.env.TIMINGS_RUN ?? "local";
  const title = JSON.stringify([test.parent, test.title].filter(Boolean).join(" > "));
  const base = [run, basename(test.file ?? ""), title, passed ? "passed" : "failed", Math.round(durationMs)];
  const rows = mine.length
    ? mine.map((w) => [...base, w.kind, JSON.stringify(w.label), w.strategy ?? "", w.waitMs, w.deliveryMs ?? ""])
    : [[...base, "", "", "", "", ""]];
  appendFileSync(file, rows.map((r) => r.join(",")).join("\n") + "\n");
}
