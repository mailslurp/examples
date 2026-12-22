// Writes one CSV row per email or SMS wait (and one per test) when TIMINGS_FILE is set.
// Tests record waits as annotations of type "wait", for example
// "email verification code: waited 4273 ms, delivered 1618 ms after the action".
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

const header = "run,project,file,test,status,test_ms,wait_kind,wait_label,wait_ms,delivery_ms\n";

export default class TimingsReporter implements Reporter {
  private file = process.env.TIMINGS_FILE;
  private run = process.env.TIMINGS_RUN ?? new Date().toISOString();

  onBegin() {
    if (!this.file || existsSync(this.file)) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, header);
  }

  onTestEnd(test: TestCase, result: TestResult) {
    if (!this.file) return;
    const project = test.parent.project()?.name ?? "";
    if (project === "unit") return;
    const file = test.location.file.split("/tests/").pop();
    const base = [this.run, project, file, JSON.stringify(test.title), result.status, result.duration];
    const waits = result.annotations
      .filter((a) => a.type === "wait")
      .map((a) => /^(\w+) (.+): waited (\d+) ms(?:, delivered (-?\d+) ms after the action)?$/.exec(a.description ?? ""))
      .filter((m) => m !== null)
      .map(([, kind, label, waitMs, deliveryMs]) => ({ kind, label, waitMs, deliveryMs }));
    if (!waits.length) appendFileSync(this.file, [...base, "", "", "", ""].join(",") + "\n");
    for (const w of waits) {
      appendFileSync(this.file, [...base, w.kind, JSON.stringify(w.label), w.waitMs, w.deliveryMs ?? ""].join(",") + "\n");
    }
  }
}
