# Playwright email and SMS cookbook

End-to-end recipes for the flows that depend on a message: email verification codes, magic links, password resets, SMS codes, TOTP two-factor and receipt attachments. Each test signs up to [Northwind Tickets](../auth-test-app/), a small demo ticketing site built on Better Auth, with its own [MailSlurp](https://www.mailslurp.com/) inbox, so the tests run in parallel and never read each other's mail.

| Recipe | File | What it proves |
| --- | --- | --- |
| One inbox per test | [`tests/fixtures.ts`](tests/fixtures.ts) | Every test gets a fresh address; failed tests attach what the inbox received; the inbox is deleted afterwards |
| Sign-up code | [`tests/signup-email-code.spec.ts`](tests/signup-email-code.spec.ts) | Three shoppers sign up at once; each reads only its own code; a resent code replaces the first |
| Magic link | [`tests/magic-link.spec.ts`](tests/magic-link.spec.ts) | The right link is chosen among logo, help and duplicate links, points at the app's origin, signs in once and fails the second time |
| Password reset | [`tests/password-reset.spec.ts`](tests/password-reset.spec.ts) | The emailed link sets a new password, the old password stops working and the link is single use |
| SMS code | [`tests/sms-code.spec.ts`](tests/sms-code.spec.ts) | Phone sign-in with the latest code after a resend; the earlier code is rejected |
| Real SMS | [`tests/sms-real-number.spec.ts`](tests/sms-real-number.spec.ts) | A real text from MailSlurp's SMS Playground to a MailSlurp phone number (needs `MAILSLURP_SMS_API_KEY`, otherwise skipped) |
| TOTP two-factor | [`tests/totp.spec.ts`](tests/totp.spec.ts) | Enrols MailSlurp's virtual authenticator from the `otpauth://` link and signs in with a fresh code in the next 30-second step |
| Receipt and attachment | [`tests/receipt-attachment.spec.ts`](tests/receipt-attachment.spec.ts) | The HTML shows the right total, links back to the app, and carries a PDF that opens |
| Third-party sender | [`tests/playground-signup.spec.ts`](tests/playground-signup.spec.ts) | A real Amazon Cognito confirmation email from MailSlurp's [Playground](https://playground.mailslurp.com), with the user deleted afterwards |
| Message parsing | [`tests/lib/messages.ts`](tests/lib/messages.ts), [`tests/unit/`](tests/unit/) | Code and link extraction that refuses to guess, with unit tests for the awkward cases |

## Run it

Node.js 22.13 or later and a MailSlurp API key ([free account](https://app.mailslurp.com/sign-up/)).

```sh
npm run setup                     # installs this folder, ../auth-test-app and Chromium
export MAILSLURP_API_KEY=your-key
npm test                          # type-checks, then runs every recipe
npm run report                    # opens the HTML report
```

Playwright's `webServer` starts the demo app on port 4317 for you. Email goes through MailSlurp; texts stay in the app's memory and tests read them from its token-protected test outbox. Set `MAILSLURP_SMS_API_KEY` to also run the real-SMS recipe (`npm run test:sms`).

`npm run test:unit` runs only the parsing tests and needs no key.

## Wait times

`reporters/timings.ts` records every email and SMS wait. Run the suite several times and summarise:

```sh
scripts/timing-runs.sh 5 timings/timings.csv
```

Each wait also appears as an annotation on its test in the HTML report, for example `email password reset: waited 4257 ms, delivered 1256 ms after the action`.

## Python and Java

- [`python/`](python/): the core recipes with pytest-playwright and `mailslurp-client` (sign-up code, magic link, password reset, SMS code, TOTP and the Cognito playground). `pip install -r requirements.txt && python -m playwright install chromium && pytest`. The app starts on port 4311.
- [`java/`](java/): sign-up code and TOTP with Playwright for Java and JUnit 5. `mvn test`. The app starts on port 4318.

## CI

[`.github/workflows/playwright-email-sms-cookbook.yml`](../.github/workflows/playwright-email-sms-cookbook.yml) runs the TypeScript, Python and Java suites nightly and on changes, with `MAILSLURP_API_KEY` from repository secrets, and uploads the HTML report and traces. The real-SMS recipe runs only on manual runs when `MAILSLURP_SMS_API_KEY` is set.
