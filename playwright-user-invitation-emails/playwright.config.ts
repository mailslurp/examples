import { defineConfig } from "@playwright/test";

const app = { port: 4630, url: "http://127.0.0.1:4630" };
// A second copy of the app whose invites expire after five seconds, for the expiry test.
const shortTtlApp = { port: 4631, url: "http://127.0.0.1:4631", ttlMs: 5_000 };

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  workers: 4,
  retries: 0, // a retry would send more invitations
  timeout: 120_000,
  reporter: [["list"]],
  globalSetup: "./tests/global-setup.ts", // creates the app's sender inbox
  use: { trace: "off", video: "off", screenshot: "off", viewport: { width: 900, height: 480 } },
  projects: [
    { name: "invites", testIgnore: /expiry\.spec\.ts/, use: { baseURL: app.url } },
    { name: "expiry", testMatch: /expiry\.spec\.ts/, use: { baseURL: shortTtlApp.url } },
  ],
  webServer: [
    { command: "node app/server.mjs", url: `${app.url}/sign-in`, reuseExistingServer: false,
      env: { PORT: String(app.port), TEST_HOOKS: "1" } },
    { command: "node app/server.mjs", url: `${shortTtlApp.url}/sign-in`, reuseExistingServer: false,
      env: { PORT: String(shortTtlApp.port), TEST_HOOKS: "1", INVITE_TTL_MS: String(shortTtlApp.ttlMs) } },
  ],
});
