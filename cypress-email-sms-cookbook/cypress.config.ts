import { defineConfig } from "cypress";
import { artifactTasks } from "./cypress/tasks/artifacts.ts";
import { mailslurpTasks } from "./cypress/tasks/mailslurp.ts";
import { outboxTasks } from "./cypress/tasks/outbox.ts";
import { timingTasks } from "./cypress/tasks/timings.ts";
import { totpTasks } from "./cypress/tasks/totp.ts";

//<gen>cypress_cookbook_config
// scripts/with-app.mjs starts the demo app (../auth-test-app) on APP_URL and shares
// TEST_OUTBOX_TOKEN with it, then runs Cypress. Email goes through MailSlurp; texts
// stay in the app's memory and a Node task reads them with the token.
const APP_URL = process.env.APP_URL ?? "http://localhost:4320";

export default defineConfig({
  // Keep the default 4 s for page queries. Only the email and SMS waits get long
  // timeouts, set on those commands, so a missing button still fails fast.
  defaultCommandTimeout: 4_000,
  retries: { runMode: 0, openMode: 0 }, // a retry sends another email and can hide a slow one
  video: true,
  videoCompression: true,
  env: {
    // Read in the browser by cypress-mailslurp through cy.env(), which keeps it
    // out of the application under test. The cy.task recipes read process.env instead.
    MAILSLURP_API_KEY: process.env.MAILSLURP_API_KEY,
    // Optional: a key for an account with a US phone number, for sms-real-number.cy.ts.
    MAILSLURP_SMS_API_KEY: process.env.MAILSLURP_SMS_API_KEY,
    MAILSLURP_PHONE_ID: process.env.MAILSLURP_PHONE_ID,
  },
  expose: {
    // Public, non-secret flags for specs: whether a real-SMS key is configured.
    smsKeyPresent: Boolean(process.env.MAILSLURP_SMS_API_KEY),
  },
  e2e: {
    baseUrl: APP_URL,
    setupNodeEvents(on, config) {
      on("task", {
        ...outboxTasks({ appUrl: APP_URL, token: process.env.TEST_OUTBOX_TOKEN }),
        ...mailslurpTasks({ apiKey: process.env.MAILSLURP_API_KEY }),
        ...totpTasks,
        ...timingTasks(on),
        ...artifactTasks(config.projectRoot),
      });
      on("before:browser:launch", (browser, launchOptions) => {
        // DEVICE_SCALE_FACTOR=2 gives sharp (2x) screenshots and videos.
        const scale = process.env.DEVICE_SCALE_FACTOR;
        if (scale && browser.family === "chromium") {
          launchOptions.args.push(`--force-device-scale-factor=${scale}`, "--window-size=1440,900");
        }
        return launchOptions;
      });
      return config;
    },
  },
});
//</gen>
