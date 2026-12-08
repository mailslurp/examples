# Test 2FA login in WebdriverIO: email, SMS and TOTP

Three WebdriverIO specs that complete a real second-factor step instead of switching it off:

| Spec | Second factor | Target app | How the test gets the code |
| --- | --- | --- | --- |
| [email-2fa.e2e.js](test/specs/email-2fa.e2e.js) | Code by email | [MailSlurp playground](https://playground.mailslurp.com) | New MailSlurp inbox, `waitForLatestEmail`, `getEmailCodes` |
| [sms-2fa.e2e.js](test/specs/sms-2fa.e2e.js) | Code by SMS | [MailSlurp SMS playground](https://playground-sms.mailslurp.com) | MailSlurp phone number, `waitForSms`, `getSmsCodes` |
| [totp-2fa.e2e.js](test/specs/totp-2fa.e2e.js) | Authenticator app (TOTP) | Local demo app in [app/server.js](app/server.js) | MailSlurp virtual TOTP device, `createTotpDeviceForOtpAuthUrl`, `getTotpDeviceCode` |

The playgrounds are demo apps run by MailSlurp. Their email and SMS codes confirm a new account at sign-up, which is the same mechanic as a code sent at sign-in: the app sends a code, the test reads it and types it in. Neither playground has authenticator-app 2FA, so the TOTP spec runs against a small local app that enrolls a user with an `otpauth://` URL and then asks for a code at every sign-in. `wdio.conf.js` starts that app before the run and stops it afterwards.

Stack: WebdriverIO 10 (local runner, mocha, spec reporter), headless Chrome, `mailslurp-client` 17.6 and `otplib` 13 in the demo app.

## Run

Use Node.js 20 or later and a local Chrome install (WebdriverIO fetches a matching ChromeDriver on first run).

```sh
npm install
MAILSLURP_API_KEY=your-api-key npm test
```

Or `make test` with `API_KEY` in `../.env`. Run one spec with `npm run test:email`, `npm run test:sms` or `npm run test:totp`.

The specs run in parallel, one Chrome session each. A screenshot of each test's last screen goes to `screenshots/`.

### The SMS spec needs a phone number

The SMS spec texts a real code, so it needs a US phone number in your MailSlurp account. It uses the number in `MAILSLURP_PHONE_ID`, or the first US number in the account. With neither, the spec is skipped and the run still passes.

The SMS spec has not been run end to end from this folder: the account used to build it had no phone number. Its steps and selectors are the ones used by the passing Playwright test in [../playwright-sms-2fa-real-number](../playwright-sms-2fa-real-number), and its selectors were checked against the live playground without submitting the form.

The SMS playground's username is the phone number, so a number can hold one account at a time. The spec deletes the playground user at the end with Cognito's `DeleteUser` call, using the session it just signed in with, and removes a leftover user from an earlier interrupted run before it starts.

## What the TOTP spec checks

1. Signs up to the local app, which shows an `otpauth://` URL and a setup code field.
2. Creates a MailSlurp virtual authenticator from that URL with `createTotpDeviceForOtpAuthUrl`.
3. Confirms setup with the device's current code from `getTotpDeviceCode`.
4. Signs in again with the password, then enters a fresh code at the 2FA prompt.
5. Deletes the virtual device with `deleteTotpDevice`.

The demo app accepts the current code or its neighbor (30 seconds of clock drift) and never accepts the same code twice, as RFC 6238 recommends. So if sign-in happens in the same 30-second window as setup, the test waits for the next code instead of reusing the one it just entered. That wait is why the TOTP spec can take up to about 30 seconds.

## In CI

Store the API key as a secret named `MAILSLURP_API_KEY`. A GitHub Actions job:

```yaml
  wdio-2fa:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: javascript-webdriverio-2fa
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
        env:
          MAILSLURP_API_KEY: ${{ secrets.MAILSLURP_API_KEY }}
          MAILSLURP_PHONE_ID: ${{ vars.MAILSLURP_PHONE_ID }}
```

GitHub's Ubuntu runners include Chrome. Each email run creates and deletes its own inbox, and each TOTP run creates and deletes its own virtual device, so parallel jobs don't share codes. Jobs that share one phone number should not run at the same time; give each its own number or serialize them with a `concurrency` group.

The playgrounds are shared demos. Run against them by hand to see the flow work, and point scheduled runs at your own staging app.

## Test your own app

- **Email:** change the URL and selectors in `email-2fa.e2e.js`. If your email holds more than one number, pass `customPatterns` to `getEmailCodes` or use `method: "AUTO"`.
- **SMS:** change `signUp` and `signIn` in `test/support/playground-sms.js` and the text the spec waits for.
- **TOTP:** read the `otpauth://` URL from your setup page, or take the Base32 key from the manual-entry option next to the QR code and create the device with `createTotpDeviceForBase32SecretKey`.

## Files

- [wdio.conf.js](wdio.conf.js): Chrome, mocha, spec reporter, demo app start/stop and screenshots.
- [app/server.js](app/server.js): the local TOTP sign-in app.
- [test/support/mailslurp.js](test/support/mailslurp.js): the MailSlurp client.
- [test/support/playground-sms.js](test/support/playground-sms.js): SMS playground steps, phone lookup and user cleanup.
- [test/specs/](test/specs): the three specs.

Explained in [How to Test 2FA Login in WebdriverIO](https://www.mailslurp.com/guides/webdriverio-2fa-login/).
