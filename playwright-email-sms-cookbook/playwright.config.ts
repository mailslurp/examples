import { defineConfig, devices } from "@playwright/test";
import { randomBytes } from "node:crypto";

//<gen>cookbook_config
// The demo app (../auth-test-app) sends real email through MailSlurp and keeps
// texts in memory. TEST_OUTBOX_TOKEN unlocks its test-only SMS outbox; the
// config sets it once so the web server and every worker share the same value.
export const APP_URL = process.env.APP_URL ?? "http://localhost:4317";
process.env.TEST_OUTBOX_TOKEN ??= randomBytes(16).toString("hex");

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true, // safe: every test has its own inbox and phone number
  workers: process.env.CI ? 4 : undefined,
  retries: 0, // a retry sends another email and can hide a slow one
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [
    [process.env.CI ? "github" : "list"],
    ["html", { open: "never" }],
    ["./reporters/timings.ts"],
  ],
  use: {
    baseURL: APP_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "unit", testMatch: /unit\/.*\.spec\.ts/ },
    { name: "chromium", testIgnore: /unit\//, use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "node ../auth-test-app/server.js",
    url: `${APP_URL}/healthz`,
    reuseExistingServer: false,
    timeout: 30_000,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5_000 },
    env: {
      PORT: new URL(APP_URL).port || "4317",
      APP_URL,
      // Without a key the app still starts (unit tests run); email tests then fail with a clear message.
      MAIL_TRANSPORT: process.env.MAILSLURP_API_KEY ? "mailslurp" : "memory",
      MAILSLURP_API_KEY: process.env.MAILSLURP_API_KEY ?? "",
      SMS_TRANSPORT: "memory",
      TEST_OUTBOX_TOKEN: process.env.TEST_OUTBOX_TOKEN,
    },
  },
});
//</gen>
