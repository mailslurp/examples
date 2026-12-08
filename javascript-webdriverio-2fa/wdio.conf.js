import { mkdir } from "node:fs/promises";
import { createApp } from "./app/server.js";

export const TOTP_APP_PORT = Number(process.env.TOTP_APP_PORT ?? 4320);
let totpApp;

//<gen>wdio_2fa_config
export const config = {
  runner: "local",
  specs: ["./test/specs/**/*.e2e.js"],
  maxInstances: 3,
  capabilities: [
    {
      browserName: "chrome",
      "goog:chromeOptions": {
        args: ["--headless=new", "--window-size=1280,900"],
      },
    },
  ],
  logLevel: "error",
  waitforTimeout: 15_000,
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    // Each spec waits for a real email or SMS, or for a fresh 30-second TOTP window.
    timeout: 120_000,
  },

  // Start the local TOTP demo app once, before any worker starts.
  onPrepare: async () => {
    totpApp = createApp();
    await new Promise((resolve) => totpApp.listen(TOTP_APP_PORT, "127.0.0.1", resolve));
  },
  onComplete: () => totpApp?.close(),

  // Keep a screenshot of the final screen of every test, pass or fail.
  afterTest: async (test) => {
    await mkdir("./screenshots", { recursive: true });
    const name = `${test.parent} ${test.title}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    await browser.saveScreenshot(`./screenshots/${name}.png`);
  },
};
//</gen>
