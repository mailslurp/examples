import { defineConfig, devices } from "@playwright/test";

//<gen>gha_email_otp_config
// How long a code stays valid in the app under test. A code that arrives later is
// useless, so it is also the longest the test waits for an email.
export const otpLifetimeMs = Number(process.env.OTP_LIFETIME_MS ?? 120_000);

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true, // shards split by test, and each test has its own inbox
  retries: 0, // a retry sends another email; fix flakes instead of hiding them
  // Room for two email waits (the resend test) plus the browser steps.
  timeout: 2 * otpLifetimeMs + 60_000,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: process.env.APP_URL ?? "https://playground.mailslurp.com",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
//</gen>
