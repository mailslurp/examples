# Test email and SMS one-time codes with Cucumber and Playwright

Cucumber-JS scenarios that sign up to a web app, wait for the one-time code it sends by email or SMS, confirm the account and sign in. Playwright drives Chromium; [MailSlurp](https://www.mailslurp.com) supplies a new real inbox for the email scenario and a real phone number for the SMS scenario, and extracts the code from the message.

```gherkin
@email
Scenario: Confirm a new account with an email code
  Given a new test inbox
  When I sign up with that email address
  Then I receive a verification code by email
  When I confirm my account with the code
  Then I can sign in to my new account
```

The scenarios run against two MailSlurp demo apps: [playground.mailslurp.com](https://playground.mailslurp.com) emails a six-digit code at sign-up, and [playground-sms.mailslurp.com](https://playground-sms.mailslurp.com) texts one.

Explained in [How to Test Email and SMS OTP Codes with Cucumber](https://www.mailslurp.com/guides/cucumber-otp-testing/).

## Layout

| File | What it does |
| --- | --- |
| `features/otp-sign-up.feature` | The two scenarios, tagged `@email` and `@sms` |
| `features/support/world.js` | Custom World: the MailSlurp client, Playwright page, inbox or phone, and code for one scenario |
| `features/support/hooks.js` | One browser per run, a new browser context per scenario, screenshot and cleanup after each |
| `features/step_definitions/otp.steps.js` | Reusable steps; the confirm and sign-in steps serve both channels |
| `features/support/playground.js` | URLs, selectors and cleanup for the demo apps; change these for your own app |
| `cucumber.js` | Runs the features with the `pretty` formatter and writes `reports/cucumber.html` |

## Run

Use Node.js 20 or later and a [MailSlurp API key](https://app.mailslurp.com/).

```bash
npm install
npx playwright install chromium
MAILSLURP_API_KEY=your-api-key npm test
```

Or `make test` with `API_KEY` in `../.env`. The default run is the email scenario only; the `@sms` scenario is excluded (see below). `npm run test:sms` (or `make test-sms`) runs the SMS scenario through the `sms` profile in `cucumber.js`. Set `HEADED=1` to watch the browser.

Open `reports/cucumber.html` for the HTML report. Each scenario has a screenshot of its last screen attached by the `After` hook.

### The SMS scenario

**Status: not yet run end to end.** The account used to build this example has no phone number, so the SMS scenario has only been checked statically: its steps load, and the sign-in and sign-up selectors were confirmed on the live SMS playground without submitting the form. The code field, confirm button and signed-in greeting appear only after a real sign-up, so those selectors are taken unchanged from the [Playwright SMS example](../playwright-sms-2fa-real-number/). It is excluded from `npm test` by the `not @sms` tag expression in `cucumber.js`.

The SMS scenario uses the first US phone number in your MailSlurp account, or the number whose ID is in `MAILSLURP_PHONE_ID`. If the account has no US number, the scenario is skipped with a log line instead of failing.

Each run sends one real SMS. The SMS playground's username is the phone number, so a number can hold only one account: the `After` hook deletes the playground user once the scenario passes, and the `Given a test phone number` step removes a user left behind by an earlier run that stopped early. The playground is a shared demo, so run the SMS scenario by hand rather than on a schedule.

## Test your own app

Set `EMAIL_APP_URL` or `SMS_APP_URL`, then change the selectors in `features/support/playground.js`, the subject (`confirm your email`) and SMS text (`demo-sms verification code`) that the receive steps match, and the account cleanup to suit your app.
