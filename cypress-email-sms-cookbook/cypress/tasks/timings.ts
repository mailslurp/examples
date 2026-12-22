// Collects every email/SMS/TOTP wait the specs record and, when TIMINGS_FILE is set,
// writes one CSV row per wait (and one per test without waits) after each spec.
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type Wait = { spec: string; test: string[]; kind: string; label: string; waitMs: number; deliveryMs?: number };

const header = "run,browser,file,test,status,test_ms,wait_kind,wait_label,wait_ms,delivery_ms\n";

export function timingTasks(on: Cypress.PluginEvents) {
  const waits: Wait[] = [];
  const file = process.env.TIMINGS_FILE;
  const run = process.env.TIMINGS_RUN ?? new Date().toISOString();
  let browser = "";
  on("before:run", (details) => {
    browser = details.browser?.name ?? "";
  });

  on("after:spec", (spec: Cypress.Spec, results: CypressCommandLine.RunResult) => {
    if (!file || !results) return;
    if (!existsSync(file)) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, header);
    }
    for (const test of results.tests ?? []) {
      const title = test.title.join(" > ");
      const base = [run, browser, spec.relative.replace(/^cypress\/e2e\//, ""), JSON.stringify(title), test.state, test.duration ?? ""];
      const mine = waits.filter((w) => w.spec === spec.relative && w.test.join(" > ") === title);
      if (!mine.length) appendFileSync(file, [...base, "", "", "", ""].join(",") + "\n");
      for (const w of mine) {
        appendFileSync(file, [...base, w.kind, JSON.stringify(w.label), w.waitMs, w.deliveryMs ?? ""].join(",") + "\n");
      }
    }
  });

  return {
    "timings:recordWait"(wait: Wait) {
      waits.push(wait);
      return null;
    },
  };
}
