// Mocha root hooks, loaded through mochaOpts.require in wdio.conf.ts, so they apply to every
// spec without each spec importing them.
import { browser } from "@wdio/globals";
import { deleteTestInboxes } from "./mailslurp.ts";

//<gen>wdio_cookbook_root_hooks
export const mochaHooks = {
  async afterEach(this: Mocha.Context) {
    // Runs after every test, passed or failed: save what a failed test's inbox received,
    // then delete the inboxes the test created.
    await deleteTestInboxes(this.currentTest);
    // WebdriverIO keeps one browser session for a whole spec file, so the next test would
    // start signed in. Clear the app's cookies between tests.
    await browser.deleteCookies();
  },
};
//</gen>

