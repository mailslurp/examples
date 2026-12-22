# Email testing APIs compared: one Playwright signup test, six services

Every signup, password reset and receipt flow needs an inbox a test can read. This project runs
**the same Playwright test** against several email testing services through a small adapter, so you
can compare the code each one needs, how long a test waits for the email, and whether parallel
workers stay out of each other's mail.

The test signs up a new user, waits for the confirmation email, reads the six-digit code and
finishes signing up. Only the adapter changes between services.

| Service | Adapter | How a test gets its own address | Status |
|---|---|---|---|
| [MailSlurp](https://www.mailslurp.com) | [`src/adapters/mailslurp.ts`](src/adapters/mailslurp.ts) | Creates a private inbox through the API, deletes it afterwards | Runs in CI |
| [Mailpit](https://mailpit.axllent.org) | [`src/adapters/mailpit.ts`](src/adapters/mailpit.ts) | Random address at the local SMTP server, filtered by recipient | Runs in CI (the signup test needs [`../auth-test-app`](../auth-test-app)) |
| [Mailosaur](https://mailosaur.com) | [`src/adapters/mailosaur.ts`](src/adapters/mailosaur.ts) | Random address on the inbox's domain, searched by recipient | **Not yet run** |
| [Mailtrap Email Sandbox](https://mailtrap.io) | [`src/adapters/mailtrap.ts`](src/adapters/mailtrap.ts) | Plus alias of the sandbox address, searched by recipient | **Not yet run** |
| [testmail.app](https://testmail.app) | [`src/adapters/testmail.ts`](src/adapters/testmail.ts) | `{namespace}.{tag}@inbox.testmail.app`, read by tag | **Not yet run** |
| [Mailinator](https://www.mailinator.com) | [`src/adapters/mailinator.ts`](src/adapters/mailinator.ts) | Any inbox name on your private domain | **Not yet run** |

The four "not yet run" adapters are written against each vendor's official SDK or API reference,
type-check, and skip themselves until their keys are set. Treat them as untested until a run with
real keys passes.

## Which app sends the email

- **Internet-reachable services** (MailSlurp, Mailosaur, testmail.app, Mailinator, and Mailtrap
  with a sandbox address) receive a real signup email from
  [MailSlurp Playground](https://playground.mailslurp.com), a demo app whose confirmation emails are
  sent by Amazon Cognito. The message crosses the internet like a customer's would.
- **SMTP-only services** (Mailpit, and Mailtrap without a sandbox address) can't receive internet
  mail, so the test starts the Northwind Tickets demo app from [`../auth-test-app`](../auth-test-app)
  and points its SMTP settings at the service.

Mailpit timings therefore measure a local SMTP hop, not internet delivery. Compare hosted services
with each other, and read Mailpit's numbers as the floor for a message that never leaves your machine.

## Run it

Node.js 22.13 or newer.

```sh
npm ci
npx playwright install chromium
cp .env.example .env     # add the keys for the services you want to run
npm run test:unit        # offline checks for the code extractor
```

MailSlurp:

```sh
EMAIL_SERVICE=mailslurp npx playwright test --project=e2e
```

Mailpit (Docker):

```sh
docker compose up -d mailpit
(cd ../auth-test-app && npm ci)
EMAIL_SERVICE=mailpit npx playwright test --project=e2e
```

Any other service: set its variables from `.env.example` and change `EMAIL_SERVICE`.

### Timing and isolation runs

```sh
# 20 runs one after another
RUN_LABEL=sequential npx playwright test tests/signup.spec.ts --project=e2e --repeat-each=20 --workers=1
# 8 tests at the same time, each with its own address
RUN_LABEL=parallel-8 npx playwright test tests/signup.spec.ts --project=e2e --repeat-each=8 --workers=8
node scripts/summarize.mjs           # writes results/summary.json and results/runs.csv
node scripts/count-setup-lines.mjs   # code lines and settings per adapter
```

Running two services at the same time? Give each run its own `--output` folder (for example
`--output=test-results-mailpit`). Playwright clears its output folder when a run starts, which
breaks the trace files of a run already in progress.

Each run appends a line to `results/runs.jsonl`:

- `msToEmail`: from clicking **Create account** to the adapter's wait call returning the email. This
  is the time your test spends waiting, and it includes each service's polling interval.
- `msToServiceReceipt`: from the click to the arrival time the service reports. It measures delivery,
  and can be off by the difference between your clock and the service's.
- `recipientMatched` and `messageHash`: the email was addressed to this test's own address, and no
  two tests read the same message.

## The same wait in Python and curl

[`python/read_code.py`](python/read_code.py) and [`curl/wait-for-email.sh`](curl/wait-for-email.sh)
send themselves a test message and read the code with MailSlurp or Mailpit, without a browser:

```sh
pip install -r python/requirements.txt
MAILSLURP_API_KEY=... python python/read_code.py mailslurp
python python/read_code.py mailpit

MAILSLURP_API_KEY=... ./curl/wait-for-email.sh mailslurp
./curl/wait-for-email.sh mailpit
```

## What's in here

| Path | What it does |
|---|---|
| [`src/adapter.ts`](src/adapter.ts) | The interface every service implements, plus small shared helpers |
| [`src/adapters/`](src/adapters) | One adapter per service |
| [`src/apps.ts`](src/apps.ts) | The two signup flows (Playground and Northwind Tickets) |
| [`src/code.ts`](src/code.ts) | Finds exactly one six-digit code after a label |
| [`tests/signup.spec.ts`](tests/signup.spec.ts) | The signup test every service runs |
| [`tests/contract.spec.ts`](tests/contract.spec.ts) | Checks an adapter reads text, HTML, links and a PDF attachment |
| [`tests/unit/`](tests/unit) | Offline tests for the code extractor |
| [`scripts/`](scripts) | Line counts and result summaries |
| [`python/`](python), [`curl/`](curl) | The address, wait and read steps in Python and curl |
| [`docker-compose.yml`](docker-compose.yml) | Mailpit for local runs |

The nightly workflow is [`.github/workflows/email-testing-api-comparison.yml`](../.github/workflows/email-testing-api-comparison.yml).
Each service runs in its own job and is skipped when its secrets are missing.

## Notes per service

- **MailSlurp**: `createInboxWithOptions` gives each test a private inbox with an expiry, and
  `waitForMatchingFirstEmail` holds the request open until a matching email arrives.
- **Mailpit**: one shared mailbox for everything sent to it. The adapter filters by recipient with
  `GET /api/v1/search?query=to:"..."` and deletes by the same search. It polls every 250 ms because
  the REST API has no wait call.
- **Mailosaur**: `servers.generateEmailAddress` plus `messages.get` with `sentTo` and `receivedAfter`.
  The SDK polls using the delays the API suggests.
- **Mailtrap**: the sandbox messages API (`GET /api/accounts/{account}/inboxes/{sandbox}/messages?search=`)
  matches the recipient address. The adapter polls once a second.
- **testmail.app**: the JSON API with `livequery=true` waits for the first email with the tag. There
  is no delete call; mail expires with the namespace's retention.
- **Mailinator**: the inbox endpoint's `wait` parameter long-polls. Use a private domain: the public
  domain is readable by anyone and isn't meant for private automated tests.
