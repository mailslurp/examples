# Scheduling the benchmark

The workflow [`.github/workflows/verification-delivery-benchmark.yml`](../../.github/workflows/verification-delivery-benchmark.yml) runs the benchmark in GitHub Actions. It is **manual only** (`workflow_dispatch`): open **Actions > verification-delivery-benchmark > Run workflow**, choose the number of attempts, the gap between attempts and, optionally, a list of flows. Each run uploads `summary.csv` and `attempts.csv` as an artifact for 90 days.

Nothing runs on a schedule yet. Turning one on sends real verification messages every time it fires, so it needs the operator's approval first.

## Secrets

Add these as repository secrets. A flow whose secrets are missing is skipped, so the providers can be added one at a time.

| Secret | Flows |
| --- | --- |
| `MAILSLURP_API_KEY` | every email flow |
| `MAILSLURP_SMS_API_KEY` | SMS flows (an account that owns an SMS-capable number) |
| `MAILSLURP_PHONE_ID` | optional: the number to use for SMS |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | Supabase |
| `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Clerk |
| `APPWRITE_ENDPOINT`, `APPWRITE_PROJECT_ID` | Appwrite email OTP |
| `APPWRITE_PHONE_ENDPOINT`, `APPWRITE_PHONE_PROJECT_ID` | Appwrite phone SMS |
| `FIREBASE_API_KEY` | Firebase |

Use dedicated development or staging projects. The Supabase, Clerk, Appwrite and Firebase flows create test users; remove them from those projects from time to time.

## Enabling a monthly run later

To collect a month of data, spread small runs across the month rather than one large run, so each provider sees a few requests at different times of day:

```yaml
on:
  workflow_dispatch:
  schedule:
    # 03:17 and 15:17 UTC on the 1st, 8th, 15th and 22nd of each month
    - cron: "17 3,15 1,8,15,22 * *"
```

With the default inputs (10 attempts per flow, 300 seconds apart), a scheduled run would send about 110 messages. For eight runs a month, lower the attempts for scheduled runs, for example by defaulting `attempts` to `4` when `github.event_name == 'schedule'`, which gives about 30 attempts per flow per month. Check the limits before enabling it:

- **Firebase email-link sign-in** allows only 5 emails a day on the Spark plan. The runner caps that flow at 3 per run; keep it to one run per day.
- **Clerk development instances** deliver at most 100 emails a calendar month. Eight runs of 4 attempts use 32.
- **Supabase** limits a project to 30 emails an hour by default with custom SMTP (2 with the built-in sender). The 300-second gap keeps the benchmark to 12 an hour.
- **Appwrite** allows 10 email tokens an hour per address; each attempt uses a new address.
- **Amazon Cognito's default email** sends at most 50 emails a day per AWS account (reset at 09:00 UTC), shared by everyone using that account's user pools. The playground is a shared demo app, so keep the Cognito flow to a few attempts per run.
- **Free projects pause.** Supabase and Appwrite pause inactive free projects. A paused project shows up as `trigger_error` rows; restore it in the provider's console.

To keep a running history, add a step that downloads the previous artifact or commits `results/published/attempts.csv` to a data branch, then run `node src/summarize.js` over all months together.

Do not run the benchmark from a workstation scheduler (cron, launchd or a login item); keep scheduled runs in GitHub Actions where they are visible and can be disabled from the repository.
