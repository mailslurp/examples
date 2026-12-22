# Verification delivery benchmark

How long does a verification email or SMS code take to reach the person who asked for it, and what does it contain? This harness asks real auth providers to send their sign-up codes, magic links and password reset emails to real MailSlurp inboxes (and, for SMS, to a real MailSlurp phone number), then records one row per attempt: the delay from the API call returning to MailSlurp receiving the message, whether it arrived within five minutes, the code's length and format, any stated expiry, the sender and signing domains, SPF, DKIM and DMARC results, whether a plain-text part exists and the host of any link.

## Flows

| Flow | How it is triggered | Receiver | Provider limit to respect |
| --- | --- | --- | --- |
| `supabase/signup-confirmation` | `auth.signUp()` with a new address | new inbox | Project email limit: 2 an hour with the built-in sender, 30 an hour by default with custom SMTP ([rate limits](https://supabase.com/docs/guides/auth/rate-limits)) |
| `supabase/magic-link` | `auth.signInWithOtp()` for one confirmed account | shared inbox | One request per address every 60 seconds |
| `supabase/password-reset` | `auth.resetPasswordForEmail()` for the same account | shared inbox | Same as above |
| `clerk/email-code` | Frontend API sign-up, then `prepare_verification` with `email_code` | new inbox | Development instances: 100 emails a month and a daily recipient cap ([environments](https://clerk.com/docs/guides/development/managing-environments)) |
| `appwrite/email-otp` | `POST /account/tokens/email` | new inbox | 10 requests an hour per address |
| `appwrite/phone-sms` | `POST /account/tokens/phone` | MailSlurp number | 10 requests an hour per number and per IP |
| `firebase/email-link` | `accounts:sendOobCode` with `EMAIL_SIGNIN` | new inbox | Spark plan: 5 a day ([Auth limits](https://firebase.google.com/docs/auth/limits)); capped at 3 per run |
| `firebase/verify-email` | `accounts:signUp`, then `sendOobCode` with `VERIFY_EMAIL` | new inbox | Spark plan: 1,000 a day |
| `firebase/password-reset` | `sendOobCode` with `PASSWORD_RESET` for one account | shared inbox | Spark plan: 150 a day |
| `cognito/signup-code` | Sign-up form on [playground.mailslurp.com](https://playground.mailslurp.com) (Amazon Cognito) | new inbox | Shared demo app; Cognito's default email allows 50 a day per AWS account, so keep runs small |
| `sns/signup-sms` | Sign-up form on [playground-sms.mailslurp.com](https://playground-sms.mailslurp.com) (Cognito texting through Amazon SNS) | MailSlurp US number | One account per number; the driver deletes it after each attempt |

**Not yet run end to end:** `supabase/*` (custom SMTP sender pending: the development project's SMTP settings need a working sender), `appwrite/phone-sms` and `sns/signup-sms` (they need a MailSlurp account with an SMS-capable number). Their drivers follow the provider examples in this repository but have not delivered a message through this harness yet. All other flows have.

Once the Supabase project has a working custom SMTP sender, run its three flows with 6 attempts each and one request every 4 to 5 minutes. That is at most 15 emails an hour against the 30 an hour Supabase allows with custom SMTP by default, and the driver also waits 65 seconds between requests for the same user:

```sh
node src/runner.js --flows supabase/signup-confirmation,supabase/magic-link,supabase/password-reset --attempts 6 --gap 240 --jitter 60 --out results/wave1-supabase
```

The runner skips a provider's remaining attempts after a rate-limit response.

Run `npm run flows` to see which flows have the settings they need.

## Run it

Use Node.js 22.13 or newer.

```sh
npm ci
npx playwright install chromium   # for the Cognito and SNS playground flows
npm test                          # offline checks of the message parsers
npm run flows                     # which flows are ready
node src/runner.js --attempts 10 --gap 300
node src/summarize.js results/*/attempts.jsonl
```

Settings come from the environment or a `.env` file in this folder:

| Variable | Used by |
| --- | --- |
| `MAILSLURP_API_KEY` | every email flow (creates, reads and deletes inboxes) |
| `MAILSLURP_SMS_API_KEY`, optional `MAILSLURP_PHONE_ID` | SMS flows: an account that owns an SMS-capable number; without `MAILSLURP_PHONE_ID` the first number is used |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase flows; the project needs a sender that can deliver to new addresses (custom SMTP) and `http://localhost:3000/` as an allowed redirect |
| `CLERK_PUBLISHABLE_KEY`, optional `CLERK_SECRET_KEY` | Clerk; the secret key only fetches a testing token for bot protection |
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` | Appwrite email OTP |
| `APPWRITE_PHONE_ENDPOINT`, `APPWRITE_PHONE_PROJECT_ID` | Appwrite phone SMS |
| `FIREBASE_API_KEY` | Firebase flows; `localhost` must be an authorized domain |

Inside a checkout of this repository, the runner falls back to the `.env.local` files of the sibling provider examples (`supabase-magic-link`, `clerk-email-verification`, `appwrite-email-otp`, `appwrite-phone-auth`, `firebase-cross-browser-email-link`) and to `../.env` for `MAILSLURP_API_KEY`.

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `--flows a/b,c/d` | all ready flows | run only these flows |
| `--providers supabase,clerk` | all | run only these providers |
| `--attempts` | 10 | attempts per flow |
| `--gap` | 300 | minimum seconds between two attempts against the same provider |
| `--jitter` | 60 | up to this many extra seconds, chosen at random, before each attempt |
| `--timeout` | 300 | seconds to wait for a message before recording a timeout |
| `--out` | `results/<run id>` | output folder |

Providers run side by side. Attempts against one provider never overlap, and the flows of one provider take turns, so each flow's attempts spread across the run. Keep `--gap` wide enough for the limits above: at the default, a provider receives at most 12 requests an hour.

## What is measured

- **Trigger.** The API call or form submission that asks the provider to send. `attempted_at` is when it started and `trigger_ms` how long it took to return.
- **Latency.** `latency_ms` is MailSlurp's receive time for the message (`createdAt`) minus the moment the trigger returned. `observed_ms` is when the runner's wait returned, which adds polling and API time. Both clocks are synchronized with NTP; check yours with `sntp time.apple.com` or `chronyc tracking`.
- **Delivered or timed out.** A message that has not arrived after five minutes is a timeout. A trigger that fails (a rate limit or a paused project, for example) is recorded as `trigger_error` and excluded from delivery statistics.
- **Contents.** `code_length` and `code_format` come from the subject and text body (URLs and addresses are ignored, so digits in a link are never taken for a code). `expiry_text` is the sentence that states how long the code or link lasts, if any. `subject_pattern` replaces the code with `#` and addresses and timestamps with placeholders. `has_text_part` is true when the message has a `text/plain` part. `link_host` is the host of the verification link, with any project name replaced by `*`.
- **Authentication.** `spf`, `dkim` and `dmarc` are MailSlurp's receipt verdicts (`email.analysis`). `auth_spf`, `auth_dkim` and `auth_dmarc` are read from the receiving server's `Authentication-Results` header and include the signing domain and the `From` domain DMARC was evaluated for. `sending_host` is the infrastructure that handed the message over (for example `amazonses.com`).
- **SMS.** The sender (short code or sender ID; long numbers are not recorded), the receiving number's country and the number of segments.

`summarize.js` writes `summary.csv` (per flow: attempts, delivered, timeouts, minimum, median, nearest-rank 90th percentile, slowest, and the most common contents) and `attempts.csv` without inbox, message or recipient identifiers. Results stay in `results/`, which is not committed.

## Measure your own app

`python/measure_delivery.py` is a short, single-file version of the same measurement in Python. It triggers a Firebase verification email, waits for it in a new MailSlurp inbox and prints the latency. Replace `trigger_verification` with the call your own app makes.

```sh
cd python
python -m venv .venv && .venv/bin/pip install -r requirements.txt
MAILSLURP_API_KEY=... FIREBASE_API_KEY=... .venv/bin/python measure_delivery.py --attempts 3
```

## Schedule

See [schedule/README.md](schedule/README.md). The GitHub Actions workflow is manual-only for now.
