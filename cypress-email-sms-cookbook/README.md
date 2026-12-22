# Cypress email and SMS cookbook

End-to-end recipes for the flows that depend on a message: sign-up email codes, magic links, password resets, SMS codes, TOTP two-factor and receipt attachments. Each test signs up to [Northwind Tickets](../auth-test-app/), a small demo ticketing site built on Better Auth, with its own [MailSlurp](https://www.mailslurp.com/) inbox, so no test can read another test's email.

MailSlurp calls go through the official [`cypress-mailslurp`](https://www.npmjs.com/package/cypress-mailslurp) plugin (`cy.mailslurp()`), wrapped in a few custom commands. One spec shows the same flow through `cy.task`, which keeps the API key in Node.

| Recipe | File | What it proves |
| --- | --- | --- |
| One inbox per test | [`cypress/support/commands.ts`](cypress/support/commands.ts) | `cy.newInbox()` gives each test a fresh address; `afterEach` saves what a failed test's inbox received and deletes it |
| Wait for an email | [`cypress/support/commands.ts`](cypress/support/commands.ts) | `cy.waitForEmail()` waits by subject and time, turns a timeout into a readable error and records the wait |
| Sign-up code | [`cypress/e2e/signup-email-code.cy.ts`](cypress/e2e/signup-email-code.cy.ts) | Reads the 6-digit code without guessing; MailSlurp's code extractor agrees; a resent code replaces the first |
| Sign-up with `cy.task` | [`cypress/e2e/signup-with-tasks.cy.ts`](cypress/e2e/signup-with-tasks.cy.ts) | The same flow with MailSlurp called from Node ([`cypress/tasks/mailslurp.ts`](cypress/tasks/mailslurp.ts)) |
| Magic link | [`cypress/e2e/magic-link.cy.ts`](cypress/e2e/magic-link.cy.ts) | Picks the sign-in link among logo, help and duplicate links, checks its host, signs in once and fails the second time |
| Password reset | [`cypress/e2e/password-reset.cy.ts`](cypress/e2e/password-reset.cy.ts) | The emailed link sets a new password, the old password stops working and the link is single use |
| SMS code | [`cypress/e2e/sms-code.cy.ts`](cypress/e2e/sms-code.cy.ts) | Phone sign-in with the latest code after a resend; texts come from the app's test outbox through a Node task ([`cypress/tasks/outbox.ts`](cypress/tasks/outbox.ts)) |
| Real SMS | [`cypress/e2e/sms-real-number.cy.ts`](cypress/e2e/sms-real-number.cy.ts) | A real text from MailSlurp's SMS Playground to a MailSlurp phone number. Needs `MAILSLURP_SMS_API_KEY`, otherwise pending. **Not yet run:** type-checked only, no key with a phone number was available when it was written |
| TOTP two-factor | [`cypress/e2e/totp.cy.ts`](cypress/e2e/totp.cy.ts) | Enrols a MailSlurp virtual authenticator from the `otpauth://` link and signs in with a code from the next 30-second step; an offline RFC 6238 generator ([`cypress/tasks/totp.ts`](cypress/tasks/totp.ts)) matches it |
| Receipt and attachment | [`cypress/e2e/receipt-attachment.cy.ts`](cypress/e2e/receipt-attachment.cy.ts) | The HTML shows the right total and links back to the app; the PDF opens and belongs to the order |
| Third-party sender | [`cypress/e2e/playground-signup.cy.ts`](cypress/e2e/playground-signup.cy.ts) | A real Amazon Cognito confirmation email from MailSlurp's [Playground](https://playground.mailslurp.com), once as the test's only origin and once after starting on your app, with `cy.origin` |
| Message parsing | [`cypress/support/messages.ts`](cypress/support/messages.ts), [`test/messages.test.ts`](test/messages.test.ts) | Code and link extraction that refuses to guess, with unit tests for the awkward cases |

## Run it

Node.js 22.13 or later, Google Chrome, and a MailSlurp API key ([free account](https://app.mailslurp.com/sign-up/)).

```sh
npm run setup                     # installs this folder and ../auth-test-app
export MAILSLURP_API_KEY=your-key # or put it in .env (ignored by git)
npm test                          # type-checks, runs the unit tests, then every recipe in Chrome
npm run open                      # the same with the Cypress app, to watch a test run
```

[`scripts/with-app.mjs`](scripts/with-app.mjs) starts the demo app on port 4320, waits for `/healthz`, runs Cypress and stops the app. It also creates one random `TEST_OUTBOX_TOKEN` and gives it to both, so the Node task can read texts from the app's test-only outbox. Email goes through MailSlurp. Set `APP_URL` to use another port.

`npm run test:unit` runs only the parsing tests and needs no key.

## Settings worth knowing

- `defaultCommandTimeout` stays at 4 seconds. The email wait passes its own timeout to `.then()` (70 s), slightly longer than the API wait (60 s), so a missing email fails with the API's message rather than a generic Cypress timeout.
- Every other MailSlurp call inside `.then()` uses `API` (`{ timeout: 15_000 }`) from [`cypress/support/timeouts.ts`](cypress/support/timeouts.ts); without it a slow response fails after 4 seconds. TOTP codes with `minSecondsUntilExpire` get 30 seconds, because the API holds the call until a code with enough time left exists.
- Create inboxes after a test's first `cy.visit` when that visit goes to another origin (see `playground-signup.cy.ts`): Cypress reloads and restarts such a test, and an inbox created before the reload is never deleted.
- `cy.task("mailslurp:waitForEmail")` passes `{ timeout: 70_000 }` because `taskTimeout` defaults to 60 seconds.
- `retries` is 0: a retry sends a second email and can hide a slow one. If you turn retries on, `beforeEach` creates a new inbox for each attempt.
- The plugin reads `MAILSLURP_API_KEY` with `cy.env()`, which doesn't put it in the application under test. The `cy.task` version keeps it in Node entirely.

## Wait times

[`cypress/tasks/timings.ts`](cypress/tasks/timings.ts) records every email, SMS and TOTP wait when `TIMINGS_FILE` is set. Run the suite several times and summarise:

```sh
scripts/timing-runs.sh 5 timings/timings.csv
```

## Screenshots for the guide

[`capture/`](capture/) holds the spec that took the guide's screenshots (`npm run capture`). It masks addresses before each screenshot and isn't part of `npm test`.

## CI

[`.github/workflows/cypress-email-sms-cookbook.yml`](../.github/workflows/cypress-email-sms-cookbook.yml) runs the suite nightly and on changes with [`cypress-io/github-action`](https://github.com/cypress-io/github-action), `MAILSLURP_API_KEY` from repository secrets, and uploads screenshots, videos, timings and any failed test's received-email list. The real-SMS recipe runs only on manual runs when `MAILSLURP_SMS_API_KEY` is set.
