# WebdriverIO email and SMS cookbook

End-to-end recipes for the flows that depend on a message: sign-up email codes, magic links, password resets, SMS codes, TOTP two-factor and receipt attachments. Each test signs up to [Northwind Tickets](../auth-test-app/), a small demo ticketing site built on Better Auth, with its own [MailSlurp](https://www.mailslurp.com/) inbox, so no test can read another test's email, even with several spec files running at once.

WebdriverIO specs run in Node, so the tests call the official [`mailslurp-client`](https://www.npmjs.com/package/mailslurp-client) directly: no plugin, task bridge or browser-side key. WebdriverIO 10, Mocha, TypeScript and headless Chrome.

| Recipe | File | What it proves |
| --- | --- | --- |
| One inbox per test | [`test/support/mailslurp.ts`](test/support/mailslurp.ts), [`test/support/hooks.ts`](test/support/hooks.ts) | `newInbox()` gives each test a fresh address; a Mocha root `afterEach` saves what a failed test's inbox received, deletes the inboxes and clears cookies |
| Wait for an email | [`test/support/mailslurp.ts`](test/support/mailslurp.ts) | `waitForEmail()` holds one API request until the email arrives, turns a timeout into a readable error and records the wait; `pollForEmail()` does the same with `browser.waitUntil` |
| Sign-up code | [`test/specs/signup-email-code.e2e.ts`](test/specs/signup-email-code.e2e.ts) | Reads the 6-digit code without guessing; MailSlurp's code extractor agrees; a resent code replaces the first |
| Magic link | [`test/specs/magic-link.e2e.ts`](test/specs/magic-link.e2e.ts) | Picks the sign-in link among logo, help and duplicate links, checks its host, signs in once with `browser.url` and fails the second time |
| Password reset | [`test/specs/password-reset.e2e.ts`](test/specs/password-reset.e2e.ts) | The emailed link sets a new password, the old password stops working and the link is single use |
| SMS code | [`test/specs/sms-code.e2e.ts`](test/specs/sms-code.e2e.ts) | Phone sign-in with the latest code after a resend; texts come from the app's test outbox ([`test/support/outbox.ts`](test/support/outbox.ts)) |
| Real SMS | [`test/specs/sms-real-number.e2e.ts`](test/specs/sms-real-number.e2e.ts) | A real text from MailSlurp's SMS Playground to a MailSlurp phone number. Needs `MAILSLURP_SMS_API_KEY`, otherwise skipped with the reason in its title. **Not yet run:** type-checked only, no key with a phone number was available when it was written |
| TOTP two-factor | [`test/specs/totp.e2e.ts`](test/specs/totp.e2e.ts) | Enrols a MailSlurp virtual authenticator from the `otpauth://` link and signs in with a code from the next 30-second step; an offline RFC 6238 generator ([`test/support/totp.ts`](test/support/totp.ts)) is tested against the RFC's vectors |
| Receipt and attachment | [`test/specs/receipt-attachment.e2e.ts`](test/specs/receipt-attachment.e2e.ts) | The HTML, loaded into the browser, shows the right total and links back to the app; the PDF opens and belongs to the order |
| Third-party sender | [`test/specs/playground-signup.e2e.ts`](test/specs/playground-signup.e2e.ts) | A real Amazon Cognito confirmation email from MailSlurp's [Playground](https://playground.mailslurp.com); the test deletes the Cognito user afterwards |
| Wait strategies | [`test/specs/wait-strategies.e2e.ts`](test/specs/wait-strategies.e2e.ts) | Alternates the API wait and `browser.waitUntil` polling on resent codes, for the timings CSV |
| Message parsing | [`test/support/messages.ts`](test/support/messages.ts), [`test/unit/messages.test.ts`](test/unit/messages.test.ts) | Code and link extraction that refuses to guess, with unit tests for the awkward cases |

## Run it

Node.js 22.23.4 or later (WebdriverIO 10's minimum), Google Chrome, and a MailSlurp API key ([free account](https://app.mailslurp.com/sign-up/)).

```sh
npm run setup                     # installs this folder and ../auth-test-app
export MAILSLURP_API_KEY=your-key # or put it in .env (ignored by git)
npm test                          # type-checks, runs the unit tests, then every recipe in Chrome
npx wdio run wdio.conf.ts --spec test/specs/magic-link.e2e.ts   # one recipe
```

[`wdio.conf.ts`](wdio.conf.ts) starts the demo app on port 4340 in `onPrepare` and stops it in `onComplete`. It creates a sender inbox for the app's email for the run (deleted afterwards) and one random `TEST_OUTBOX_TOKEN`, which the workers inherit, so the SMS helper can read texts from the app's test-only outbox. Set `APP_URL` to use another port.

`npm run test:unit` runs only the parsing and TOTP tests and needs no key.

## Settings worth knowing

- `mochaOpts.timeout` (120 s) is the limit for a whole test. It has to be longer than the email wait (60 s) plus the page steps around it; WebdriverIO's own default is 10 s, which stops a test before a slow email can report what went wrong.
- `waitforTimeout` (10 s) is for the page: `waitForDisplayed`, `waitUntil` and the element waits inside `click` and `setValue`. The email waits pass their own timeout.
- `maxInstances: 4` runs four spec files at once, each in its own worker and browser. Every test creates its own inbox, so they never share email. The tests in one file share a browser session; the root hook clears cookies between them.
- `logLevel: "warn"`. At `info` WebdriverIO logs every WebDriver command with its arguments, including typed text. Passwords go through `setValue(value, { mask: true })`, which logs `**MASKED**` instead. The MailSlurp key never reaches the browser.
- WebdriverIO 10's selectors are strict: `$()` fails when more than one element matches. `$("button=Verify email")` and the `data-testid` selectors match exactly one.
- No retries: a retry sends a second email and can hide a slow one.

## Wait times

[`test/support/timings.ts`](test/support/timings.ts) records every email, SMS and TOTP wait when `TIMINGS_FILE` is set. Run the suite several times and summarise:

```sh
scripts/timing-runs.sh 5 timings/timings.csv
```

## Screenshots for the guide

[`capture/`](capture/) holds the spec that took the guide's screenshots (`npm run capture`, with [`wdio.capture.conf.ts`](wdio.capture.conf.ts) at a device scale factor of 2). It masks addresses before each screenshot and isn't part of `npm test`.

## CI

[`.github/workflows/webdriverio-email-sms-cookbook.yml`](../.github/workflows/webdriverio-email-sms-cookbook.yml) runs the suite nightly and on changes with `MAILSLURP_API_KEY` from repository secrets, and uploads logs, failure screenshots, timings and any failed test's received-email list. The real-SMS recipe runs only on manual runs when `MAILSLURP_SMS_API_KEY` is set.
