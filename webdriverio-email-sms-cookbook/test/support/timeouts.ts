// Timeouts shared by the config, the helpers and the specs.

//<gen>wdio_cookbook_timeouts
// How long to wait for a message. Match it to your app: a code that arrives after it has
// expired is a failure, not a slow pass. The demo app's codes last 5 minutes.
export const EMAIL_TIMEOUT_MS = 60_000;
export const SMS_TIMEOUT_MS = 60_000; // a real text goes through a carrier and can be slower than email

// Mocha's limit for a whole test. It must be longer than the longest message wait plus the
// page steps around it, or Mocha stops the test before the wait can report what went wrong.
export const TEST_TIMEOUT_MS = 2 * EMAIL_TIMEOUT_MS;

// WebdriverIO's default for waitForDisplayed, waitUntil and the element waits built into
// click and setValue. It is for the page, so it stays short: a missing button fails fast.
export const PAGE_TIMEOUT_MS = 10_000;
//</gen>
