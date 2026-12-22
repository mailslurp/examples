# Northwind Tickets: a demo app for testing sign-up, sign-in and recovery emails and texts

Northwind Tickets is a small event-ticketing site built on [Better Auth](https://better-auth.com/docs) and SQLite. It exists so end-to-end tests have something realistic to sign up to. Every flow that depends on a message is here:

| Flow | What the user receives | Better Auth feature |
| --- | --- | --- |
| Sign up with email and password | An email with a 6-digit verification code | `emailAndPassword` with `requireEmailVerification`, [`emailOTP`](https://better-auth.com/docs/plugins/email-otp) with `overrideDefaultEmailVerification` |
| Sign in with a magic link | An email with a one-time sign-in link | [`magicLink`](https://better-auth.com/docs/plugins/magic-link) |
| Reset a forgotten password | An email with a one-time reset link | `emailAndPassword.sendResetPassword` |
| Sign in with a mobile number | A text with a 6-digit code (a first sign-in creates the account) | [`phoneNumber`](https://better-auth.com/docs/plugins/phone-number) with `signUpOnVerification` |
| Turn on two-factor authentication | A QR code and setup key for an authenticator app, then a TOTP challenge at each sign-in | [`twoFactor`](https://better-auth.com/docs/plugins/2fa) |
| Email a receipt | An HTML receipt with a PDF attached | `pdf-lib` |

Pages are plain server-rendered HTML forms with labelled inputs, so tests can use `getByLabel` and `getByRole`. Emails are multipart (HTML and plain text) and name the app, the purpose, the code or link, and when it expires.

## Run it

Node.js 22.13 or later (the app uses the built-in `node:sqlite`).

```sh
npm ci
cp .env.example .env   # set MAILSLURP_API_KEY for real email
npm start              # http://localhost:4310
```

The [Playwright cookbook](../playwright-email-sms-cookbook/) starts the app for you through Playwright's `webServer`, so you only run it by hand to look around.

## Choose how mail and texts are sent

| Variable | Values | Notes |
| --- | --- | --- |
| `MAIL_TRANSPORT` | `mailslurp` (default when `MAILSLURP_API_KEY` is set), `smtp`, `memory` | `mailslurp` sends real email from a MailSlurp inbox the app creates at start-up (or `MAIL_SENDER_INBOX_ID`) and deletes on exit. By default it only delivers to inboxes in the same MailSlurp account; widen that with `MAIL_ALLOWED_RECIPIENTS` (a regular expression). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | | For `MAIL_TRANSPORT=smtp`, for example a local [Mailpit](https://mailpit.axllent.org/) on `127.0.0.1:1025`. |
| `SMS_TRANSPORT` | `memory` (default), `mailslurp` | `memory` keeps texts in the process, like an emulator. `mailslurp` sends a real SMS from `SMS_SENDER_PHONE_ID` and only to numbers in `SMS_ALLOWED_RECIPIENTS`. |
| `TEST_OUTBOX_TOKEN` | any random string | Turns on `GET /__test/outbox?channel=sms&to=+1...&since=<ISO time>` for tests, with `Authorization: Bearer <token>`. Without the variable the route returns 404. |
| `PORT`, `HOST`, `APP_URL` | defaults `4310`, `127.0.0.1`, `http://localhost:$PORT` | `APP_URL` is the origin used in emailed links. |
| `BETTER_AUTH_SECRET`, `DATABASE_PATH` | | Without a secret the app generates one per start. The database is in memory unless you give it a path. |

To capture mail locally instead of delivering it:

```sh
docker run --rm -p 8025:8025 -p 1025:1025 axllent/mailpit
MAIL_TRANSPORT=smtp SMTP_PORT=1025 npm start
```

## Self-test

```sh
npm run self-test
```

Runs every flow over HTTP against an in-process server with the memory transports: sign-up code, a wrong code, magic link (and its reuse), password reset, phone sign-in with a resend, TOTP enrolment and sign-in, and the receipt attachment. It needs no network or credentials and finishes in about a second.

## Routes

| Path | Purpose |
| --- | --- |
| `/sign-up`, `/verify-email` | Create an account, then enter the emailed code (with **Send a new code**) |
| `/sign-in` | Email and password; redirects to `/two-factor` when TOTP is on |
| `/magic-link` | Request a sign-in link |
| `/forgot-password`, `/reset-password` | Request a reset link, then choose a new password |
| `/sign-in/phone`, `/sign-in/phone/verify` | Text a code, then enter it (with **Send a new code**) |
| `/account` | Account details, two-factor status, the order and **Email my receipt** |
| `/account/two-factor` | Confirm the password, scan the QR code (the setup key and `otpauth://` link are on the page), enter a code |
| `/api/auth/*` | Better Auth's own endpoints, including the emailed magic-link and reset links |
| `/healthz` | Readiness check for test runners |

The app is a test fixture, not a production template: there is no rate limiting outside production mode, sessions live in SQLite, and the memory outbox is only for tests.
