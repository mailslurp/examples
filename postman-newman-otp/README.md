# Test OTP, 2FA and email verification in Postman with Newman

A Postman collection that tests one-time codes end to end with real messages, and runs from the command line with [Newman](https://github.com/postmanlabs/newman). It chains [MailSlurp](https://www.mailslurp.com) API requests with collection variables:

- **Email sign-up and password reset.** Creates a new inbox, signs up to MailSlurp's demo app at [playground.mailslurp.com](https://playground.mailslurp.com) with that address, waits for the confirmation email, extracts the six-digit code with the codes endpoint and confirms the account. It then signs in, checks the account is verified, requests a password reset, reads the second emailed code, sets a new password, checks that the old password fails and the new one works, and deletes the demo user and the inbox.
- **TOTP authenticator.** Creates a virtual authenticator from a base32 secret, checks its code against the RFC 6238 test vector and against a code computed locally in the test script, then deletes it.
- **SMS sign-up (optional, not part of `npm test`).** The same pattern for a texted code on [playground-sms.mailslurp.com](https://playground-sms.mailslurp.com): wait for the latest SMS on a MailSlurp phone number, extract the code with the SMS codes endpoint, confirm, sign in and delete the demo user. It needs a phone number in your MailSlurp account and sends one real SMS. We have not run this folder in this repository's test account, which has no phone number.

Every request has `pm.test` assertions, so a run fails at the step that broke.

## Run it

You need Node.js 18 or later and a MailSlurp API key ([create an account](https://app.mailslurp.com/sign-up/) to get one).

```sh
npm install
MAILSLURP_API_KEY=your-key npm test
```

Or, from this repository with the key in `../.env` as `API_KEY`:

```sh
make test
```

Expect 22 requests and 23 passing assertions. The run sends two real emails (the sign-up code and the reset code) to an inbox it creates and deletes. An HTML report from [newman-reporter-htmlextra](https://github.com/DannyDainton/newman-reporter-htmlextra) is written to `newman/report.html`, with the `x-api-key` header left out.

The SMS folder:

```sh
MAILSLURP_API_KEY=your-key MAILSLURP_PHONE_ID=optional-phone-id npm run test:sms
```

It uses the phone number in `MAILSLURP_PHONE_ID`, or the first US number in the account. The playground's username is the phone number, so a number can have one demo account at a time; the folder deletes it at the end.

## Use it in the Postman app

Import `mailslurp-otp.postman_collection.json` and `mailslurp.postman_environment.example.json`, put your API key in the environment's `apiKey` value, and run the **Email sign-up and password reset** and **TOTP authenticator** folders in order with the Collection Runner. Set the request timeout in Postman's settings above 60 seconds, because the wait requests hold the connection open until a message arrives.

## How it fits together

| Step | Request | Variables set |
| --- | --- | --- |
| Create inbox | `POST /inboxes/withOptions` | `inboxId`, `emailAddress` |
| Sign up | the app's sign-up request | `password`, `sendStartedAt` |
| Wait for the email | `GET /waitForLatestEmail?inboxId=&since=&timeout=60000` | `emailId` |
| Get the code | `POST /emails/{emailId}/codes` | `code` |
| Confirm | the app's confirm request, with `{{code}}` | |
| SMS | `POST /waitForLatestSms`, then `POST /sms/{smsId}/codes` | `smsId`, `smsCode` |
| TOTP | `POST /mfa/totp/device/base32SecretKey`, then `GET /mfa/totp/device/{id}/code` | `totpDeviceId`, `totpCode` |

MailSlurp requests carry `x-api-key: {{apiKey}}`. Requests to the app under test never do.

## About the playground requests

The two playground apps keep their users in Amazon Cognito, so their sign-up, confirm, password reset and delete requests are plain Cognito API calls (`SignUp`, `ConfirmSignUp`, `ForgotPassword`, `ConfirmForgotPassword`, `DeleteUser`) with the apps' public client IDs. Cognito's browser sign-in proves the password with SRP instead of sending it, so the collection's pre-request script does that math for the two sign-in requests. Your own app's login is probably a single POST; replace the playground requests with your API and delete the collection-level scripts.

To test your own app, keep the MailSlurp requests and swap the sign-up, confirm and sign-in requests for your API's. Change `expectedSubject` to your verification email's subject.

## In CI

Newman runs anywhere Node does. A GitHub Actions job:

```yaml
jobs:
  otp:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: postman-newman-otp
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm test
        env:
          MAILSLURP_API_KEY: ${{ secrets.MAILSLURP_API_KEY }}
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: newman-report
          path: postman-newman-otp/newman/
```

The playground is a shared demo, so run against it by hand to see the flow work, and point scheduled runs at your own staging app.
