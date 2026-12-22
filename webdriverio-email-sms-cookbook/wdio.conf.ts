// WebdriverIO config for the email and SMS recipes. `npm test` runs it.
import { existsSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { browser } from "@wdio/globals";
import { startApp, stopApp } from "./test/support/app.ts";
import { PAGE_TIMEOUT_MS, TEST_TIMEOUT_MS } from "./test/support/timeouts.ts";

if (existsSync(".env")) process.loadEnvFile(".env"); // MAILSLURP_API_KEY, kept out of git

//<gen>wdio_cookbook_config
const APP_URL = process.env.APP_URL ?? "http://localhost:4340";
const scale = process.env.DEVICE_SCALE_FACTOR; // 2 for sharp screenshots

export const config: WebdriverIO.Config = {
  runner: "local",
  specs: ["./test/specs/**/*.e2e.ts"],
  // Each spec file runs in its own worker process with its own browser. Every test creates
  // its own inbox, so four workers at once never read each other's email.
  maxInstances: Number(process.env.MAX_INSTANCES ?? 4),
  capabilities: [
    {
      browserName: "chrome",
      "goog:chromeOptions": {
        args: ["--headless=new", "--window-size=1280,960", ...(scale ? [`--force-device-scale-factor=${scale}`] : [])],
      },
    },
  ],
  baseUrl: APP_URL,
  // "info" logs every WebDriver command with its arguments. Keep it at "warn" unless you are
  // debugging, and mask secrets you type with setValue(value, { mask: true }).
  logLevel: "warn",
  outputDir: "output/logs",
  // For the page: waitForDisplayed, waitUntil and the waits built into click and setValue.
  waitforTimeout: PAGE_TIMEOUT_MS,
  framework: "mocha",
  mochaOpts: {
    ui: "bdd",
    // A whole test, so longer than the email wait (60 s) plus the page steps around it.
    timeout: TEST_TIMEOUT_MS,
    // Root hooks for every spec: delete each test's inboxes after it, passed or failed.
    require: ["./test/support/hooks.ts", ...(process.env.TIMINGS_FILE ? ["./test/support/timing-hooks.ts"] : [])],
  },
  reporters: ["spec"],

  // The launcher runs these once per run, outside the workers.
  onPrepare: async () => {
    if (!process.env.MAILSLURP_API_KEY) throw new Error("Set MAILSLURP_API_KEY (a repository secret in CI).");
    await startApp(APP_URL);
  },
  onComplete: async () => {
    await stopApp();
  },

  // Runs in the worker after each test: keep a screenshot of the page a failed test ended on.
  afterTest: async (test, _context, { passed }) => {
    if (passed) return;
    mkdirSync("output/screenshots", { recursive: true });
    const name = `${basename(test.file ?? "spec")} -- ${test.title}`.replace(/[^\w .-]+/g, "_");
    await browser.saveScreenshot(join("output/screenshots", `${name}.png`));
  },
};
//</gen>
