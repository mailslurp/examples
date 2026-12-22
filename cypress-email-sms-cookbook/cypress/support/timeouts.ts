// Timeouts shared by the custom commands and specs. Kept apart from commands.ts so a
// spec can import them without registering the commands and hooks a second time.

//<gen>cypress_cookbook_timeouts
// How long to wait for a message. Match it to your app: a code that arrives after it
// has expired is a failure, not a slow pass. The demo app's codes last 5 minutes.
export const EMAIL_TIMEOUT_MS = 60_000;
export const SMS_TIMEOUT_MS = 30_000;

// A callback passed to .then() gets defaultCommandTimeout (4 s here) to settle its promise.
// That suits page work, not network calls: give every MailSlurp API call this instead.
export const API = { timeout: 15_000 };
//</gen>
