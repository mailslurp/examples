import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';
import { createAdapter } from './src/adapters/index.js';

// Read keys from .env if present. Variables already set in the shell win.
if (existsSync('.env')) process.loadEnvFile('.env');

// Services that only accept mail through their own SMTP server get the local Northwind Tickets demo
// app (../auth-test-app), started here and pointed at that server.
function smtpSettings() {
  try {
    return createAdapter().smtp;
  } catch {
    return undefined; // missing keys: the tests skip themselves
  }
}
const smtp = smtpSettings();
const northwindPort = Number(process.env.NORTHWIND_PORT || 4319);
const northwindAvailable = existsSync('../auth-test-app/server.js');

export default defineConfig({
  testDir: './tests',
  timeout: 150_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  projects: [
    { name: 'unit', testMatch: /unit\/.*\.spec\.ts/ },
    { name: 'e2e', testMatch: /(signup|contract)\.spec\.ts/ },
  ],
  webServer: smtp && northwindAvailable && !process.env.NORTHWIND_URL ? {
    command: 'node ../auth-test-app/server.js',
    url: `http://localhost:${northwindPort}/healthz`,
    reuseExistingServer: false,
    env: {
      PORT: String(northwindPort),
      MAIL_TRANSPORT: 'smtp',
      SMTP_HOST: smtp.host,
      SMTP_PORT: String(smtp.port),
      SMTP_USER: smtp.user ?? '',
      SMTP_PASSWORD: smtp.password ?? '',
      SMS_TRANSPORT: 'memory',
    },
  } : undefined,
});
