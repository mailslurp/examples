# Email OTP and verification tests in GitHub Actions (Playwright + MailSlurp)

Playwright tests that sign up with a real email address, wait for the confirmation email, extract the code and finish the flow. They run locally and in GitHub Actions, split across two shards.

- Every test gets its own MailSlurp inbox from a fixture, so parallel workers and shards never read each other's email.
- The email wait uses `OTP_LIFETIME_MS` (default `120000`): a code that arrives after it has expired is no use, so the test stops waiting there.
- When a test fails, the fixture attaches `received-emails.json` (what actually reached the inbox) to the report, next to Playwright's trace and screenshot.
- Retries are off. A retry sends another email and can hide a slow or missing one.

Companion guide: https://www.mailslurp.com/guides/test-email-otp-github-actions/

## Tests

| File | What it checks | App |
| --- | --- | --- |
| `tests/email-otp.spec.ts` | Sign up, read the 6-digit code with `getEmailCodes`, confirm, sign in | https://playground.mailslurp.com |
| `tests/email-otp.spec.ts` | Resend the code: a new email arrives, the old code is rejected, the new code confirms | https://playground.mailslurp.com |
| `tests/verification-link.spec.ts` | Request a confirmation link, read it with `getEmailLinks`, check its host and path, open it | MailSlurp test application (the playground confirms by code, not link) |

`tests/fixtures.ts` holds the `mailslurp`, `inbox` and `waitForCode` fixtures. Copy it into your own suite and change the selectors in the specs.

## Run locally

You need Node 22 or later and a MailSlurp API key (free at https://app.mailslurp.com/sign-up/).

```bash
export MAILSLURP_API_KEY=your-key
npm ci
npx playwright install chromium
npm test
```

Inside this repository, `make test` reads `API_KEY` from `../.env`. `make shards` runs the two shard commands CI uses:

```bash
npx playwright test --shard=1/2
npx playwright test --shard=2/2
```

Set `APP_URL` to point the code tests at another deployment of the same sign-up UI.

## Run in GitHub Actions

The workflow is [`.github/workflows/email-otp-e2e.yml`](../.github/workflows/email-otp-e2e.yml). It runs on pushes to `master` that touch this directory and on manual dispatch. To use it in your own repository:

1. Add a repository secret named `MAILSLURP_API_KEY`.
2. Copy the workflow and change `working-directory` and the paths to your project.
3. Set `OTP_LIFETIME_MS` to your app's code lifetime.

Each shard uploads its HTML report and `test-results/` as an artifact, kept for seven days. Reports from failed tests contain the received email, including its code, so keep the repository's artifacts private.
