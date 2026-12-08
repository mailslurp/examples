# Read an OTP from email in Selenium (Java)

A Maven project with JUnit 5 and Selenium that signs up to a real web app, reads the one-time code from the confirmation email with the MailSlurp API, types it into the browser and signs in. No Gmail account, IMAP connection or `Thread.sleep`.

The app under test is [MailSlurp's playground](https://playground.mailslurp.com), a demo sign-up form that emails a six-digit confirmation code. To test your own app, change `PLAYGROUND_URL` and the locators in `src/test/java/com/mailslurp/examples/otp/pages/`.

## What the test does

`EmailOtpSignUpTest`:

1. Creates a new inbox with `InboxControllerApi.createInboxWithDefaults()`.
2. Opens the playground in headless Chrome and signs up with that address and a random password.
3. Waits for the confirmation email with `WaitForControllerApi.waitForLatestEmail()`. The wait runs on MailSlurp's server and returns when the email arrives.
4. Extracts the code with `EmailControllerApi.getEmailCodes(emailId)` and checks it is six digits.
5. Types the code, confirms the account, signs in and asserts the signed-in "Welcome" view.
6. Saves screenshots to `target/screenshots/` and deletes the inbox.

The page objects (`SignInPage`, `SignUpPage`, `ConfirmSignUpPage`, `WelcomePage`) wait for elements with `WebDriverWait`, so nothing sleeps.

## Run it

You need Java 17 or later, Maven, Google Chrome and a [MailSlurp API key](https://app.mailslurp.com/sign-up/). Selenium Manager downloads the matching ChromeDriver on first run.

```sh
export MAILSLURP_API_KEY=your-api-key
make test
```

Inside the examples repository the Makefile also reads `API_KEY` from `../.env`. Without `make`, run `mvn -q test` with `MAILSLURP_API_KEY` set.

Expected output:

```text
mvn -q test
Email: "Please confirm your email address" / Your Demo verification code is 380447
Code 380447 found by PATTERN
Signed in and saw: Welcome
```

The code changes on every run.

## SMS variant

`SmsOtpSignUpTest` runs the same flow against the [SMS playground](https://playground-sms.mailslurp.com), which texts the code instead. It waits with `WaitForControllerApi.waitForLatestSms(WaitForSingleSmsOptions)` and extracts the code with `SmsControllerApi.getSmsCodes(smsId)`. It needs a US phone number in your MailSlurp account (the first one is used, or set `MAILSLURP_PHONE_ID`) and sends one real SMS, so it is skipped unless `RUN_SMS_TEST=true`:

```sh
make test-sms
```

The playground's username is the phone number, so the test deletes its playground user at the end, and removes one left by an interrupted run before it starts. It uses a fixed password for that reason. The SMS test compiles and its sign-up locators were checked against the live form, but it has not been run end to end in this repository yet, because the account used to build the example has no phone number.

## In CI

Store the API key as a secret named `MAILSLURP_API_KEY`, install Chrome on the runner and run `mvn -q test`. Each run creates its own inbox, so parallel jobs never read each other's codes.
