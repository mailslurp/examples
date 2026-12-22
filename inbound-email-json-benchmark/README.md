# Inbound email to JSON: a test set and benchmark

Sixty realistic business emails, some with PDF and CSV attachments, each with the JSON a person
would type out of it. The scripts send every email to a MailSlurp inbox, extract the fields with
MailSlurp AI extraction and a JSON schema, and score each field against the expected answer. A
regex and label-rule parser runs over the same emails for comparison, and two small webhook
receivers (Node and Python) show the hands-off version: email arrives, JSON is posted to your
endpoint.

All companies, people, addresses and numbers are fictional. Domains use the reserved `.example`
top-level domain.

## What is in the test set

| Type | Emails | Fields | What makes it hard |
|---|---|---|---|
| `invoice` | 10 | 9 | Every invoice is a PDF. One email has no text at all, one shows an account balance next to the invoice total, one splits tax across GST and PST lines, and there are German, French and yen invoices. |
| `receipt` | 10 | 8 | Tips, surcharges, included VAT/GST, gift card, PayPal, cash with change, a hotel folio PDF. |
| `shipping` | 10 | 8 | Spaced tracking numbers, split shipments, delays with two dates, failed delivery, master and child parcel numbers. |
| `forwarded` | 10 | 8 | Gmail, Outlook and Apple Mail forwards where older quoted messages contain prices, dates and references that must be ignored. |
| `order` | 10 | 9 | Different templates: HTML tables, plain text only, marketplace orders with two shipping charges, a pre-order where only a deposit was charged. |
| `ops_report` | 10 | 9 | Weekly and daily reports with last-week and target columns, a correction note, figures in prose, a KPI table as a CSV attachment and a distractor CSV. |

Every email lives in `corpus/<type>/<id>/` as `message.eml`, `expected.json` and `attachments/`.
`corpus/manifest.json` lists them with a one-line note on what each case tests. The output schemas
and instructions are in `schemas/`. The generator is deterministic, so `npm run generate`
recreates the same files byte for byte. To share the set: `npm run zip`.

## Run it

```bash
npm install
npm test                      # scorer, parsers, schemas and generator checks (offline)
npm run baseline              # regex and label-rule parser (offline)
export MAILSLURP_API_KEY=...  # https://app.mailslurp.com/
node src/run.mjs --run invoke-r1          # send all 60, extract each with POST /ai/transformer/invoke
node src/pipeline.mjs --run pipeline-r3 --public-url https://<your-tunnel>   # inbox mapping + result webhook
npm run score                 # writes results/scored/*.csv
```

`src/run.mjs` creates one AI transformer per document type (instructions plus output schema), a
sender inbox and a fresh receiving inbox per email. It uploads the attachments, sends the email,
waits for it to arrive, then calls extraction with `contentSelector: BODY_ATTACHMENTS` so the body
and the PDF or CSV text are read together. It records delivery time, extraction time, the token
count the API reports, the JSON and any error, then deletes the inboxes and transformers.

`src/pipeline.mjs` is the version you would run in production: one intake inbox per document type
with the transformer mapped to it, and a `NEW_AI_TRANSFORM_RESULT` webhook. Nothing calls the API
per email; MailSlurp extracts each email as it arrives and posts the JSON to the webhook. The
script runs its own receiver, checks every webhook signature with `POST /webhooks/verify`, and
exports the saved results as CSV.

## Results

Runs recorded in December 2026 on the API's default extraction model. Scores are strict: names,
identifiers, dates and amounts must match the expected value (see Scoring).

| Run | Fields correct | Emails with every field correct | Failed calls |
|---|---|---|---|
| Regex and label rules | 455 / 510 (89.2%) | 27 / 60 (45%) | - |
| `invoke-r1`, API call per email | 484 / 510 (94.9%) | 50 / 60 (83.3%) | 2 |
| `invoke-r1`, failed emails sent again once | 501 / 510 (98.2%) | 52 / 60 (86.7%) | 0 |
| `invoke-r2`, API call per email | 492 / 510 (96.5%) | 50 / 60 (83.3%) | 1 |
| `invoke-r2`, failed emails sent again once | 500 / 510 (98.0%) | 51 / 60 (85%) | 0 |
| `pipeline-r3`, inbox mapping + webhook | 502 / 510 (98.4%) | 53 / 60 (88.3%) | 0 |

By document type, emails with every field correct (mean of the three complete AI runs against the
rules): invoices 100% vs 80%, receipts 100% vs 50%, shipping notices 80% vs 20%, forwarded threads
80% vs 40%, order confirmations 60% vs 40%, operations reports 100% vs 40%.

What the remaining AI misses were:

- **Name variants** (most of them). The carrier signs "Northstar Parcel NZ" where the expected value
  is "Northstar Parcel"; "Orbit" for "Orbit Bikes"; "Cedar & Pine Stationery Wholesale". Accepting
  a shorter or longer form of the same name (`document_accuracy_lenient_pct` in `summary.csv`)
  raises the complete runs to 57-58 of 60 emails.
- **Names that only appear in the sender header.** `BODY_ATTACHMENTS` reads the body and
  attachments, not the `From` header. One order email never names the shop in its body, so the
  model guessed "FW" from the order number; forwarded threads signed "Priya" returned "Priya" for
  `forwarded_by`. With `contentSelector: RAW` the same order returned "Fernwood Outdoor"
  (`results/side-raw-check`, three emails), at 1.4 to 4.5 times the tokens. Taking the sender from the webhook
  payload's `from` field is cheaper.
- **One arguable label.** A pre-order with a single line item and no "Subtotal" line: the expected
  JSON says 2499, the model returned null ("not stated").
- **Timeouts.** 3 of 123 extraction calls returned HTTP 500 (`AI_EXTRACTION_UNKNOWN`) after about
  60 seconds: the same forwarded thread twice and one order. Sending the email again succeeded
  every time. In the mapping run MailSlurp retried by itself and that thread's result arrived
  after 5.3 minutes.

Two API runs gave the same answer for 500 of 510 fields (98%); after retries, 509 of 510.

### Latency

| Measure | p50 | p90 | Max |
|---|---|---|---|
| Send to arrival in the receiving inbox (123 sends) | 4.95 s | 5.05 s | 5.8 s |
| Extraction call, successful (120 calls) | 4.3 s | 7.6 s | 52 s |
| Send to JSON webhook, mapping run (60 emails, sent 1.5 s apart) | 8.3 s | 39 s | 5.3 min |

92.5% of successful extraction calls finished in under 10 seconds. In the mapping run, 41 of 60
results arrived within 15 seconds of sending and 58 within a minute. The regex parser takes under
a millisecond per email.

### Cost

The API reports a token count for each extraction. Weighted tokens are that count multiplied by the
model's `tokenMultiplier` from `GET /ai/models` (0.5 for both listed models when these runs were
recorded). Across 120 successful calls the mean was 1,586 tokens (median 1,389), so about 793
weighted tokens per email. At the public rate of $1.00 per 10,000 weighted tokens
(https://app.mailslurp.com/pricing/, which also lists the monthly allowance included with each
plan), that is about **$7.93 per 100 emails**. By type, per 100: receipts $5.98, forwarded threads
$7.44, shipping $7.62, invoices $7.64, operations reports $8.46, order confirmations $10.46.
Long HTML templates cost the most; a PDF invoice costs about the same as a shipping notice.

## Webhook receivers

`webhook/node/server.mjs` (no dependencies) and `webhook/python/server.py` (standard library)
accept MailSlurp webhooks, verify the signature with `POST /webhooks/verify`, skip duplicate
`x-message-id` values, and append JSON to `results.jsonl`:

- `NEW_EMAIL`: the receiver calls extraction for the new email (`AI_TRANSFORM_ID`).
- `NEW_AI_TRANSFORM_RESULT`: MailSlurp already extracted the email; the JSON is in `result`.

Both were tested end to end with `webhook/test-e2e.mjs` through a public cloudflared quick tunnel
(`cloudflared tunnel --url http://localhost:8080`): one invoice to an inbox with a `NEW_EMAIL`
webhook, one to an inbox with a transformer mapping and a result webhook. Both receivers got both
events and both JSON outputs matched the expected invoice number and total
(`webhook/*/e2e-report.json`, about 9-10 seconds from sending).

## Recipes

These connect the same extraction to other tools. Only what is marked as run was run.

- **CSV export (run).** `recipes/export-results.mjs` exports a transformer's saved results as CSV;
  `results/pipeline-r3/export-invoice.sample.csv` is the invoice export from the mapping run with
  ID columns removed.
- **n8n (run, with a replayed webhook).** `recipes/n8n/inbound-email-to-json.json`: Webhook node,
  signature check, extraction through the HTTP Request node, then one JSON file per email. It ran
  in n8n 3.6.8 (Docker) with a `MailSlurp API key` Header Auth credential (`x-api-key`). The n8n
  instance was not exposed to the internet: a real `NEW_EMAIL` delivery was recorded on our own
  receiver and replayed to n8n's local webhook URL with its original headers, the signature check
  passed and the invoice JSON was written in about 7 seconds. To send rows to Google Sheets,
  replace the last two nodes with a Google Sheets "Append row" node (not run). The MailSlurp n8n
  community node (https://www.mailslurp.com/docs/n8n/) offers the same trigger and extraction as
  nodes.
- **Google Sheets (not run).** `recipes/google-sheets-apps-script.gs` is an Apps Script web app
  that appends each `NEW_AI_TRANSFORM_RESULT` to a sheet. Apps Script cannot read request headers,
  so it cannot check the signature; keep the URL private or put a receiver in front of it.
- **Zapier (not run).** The MailSlurp Zapier app has a "New AI Extraction Result" trigger and an
  "Extract Data With AI" action (https://www.mailslurp.com/docs/zapier/). Trigger on the result,
  then add a Google Sheets "Create Spreadsheet Row" step.
- **Make (not run).** Use a "Custom webhook" module as the `NEW_AI_TRANSFORM_RESULT` webhook URL,
  a "Parse JSON" module on the `result` field, then Google Sheets "Add a Row".

## Scoring

`src/lib/scoring.mjs`. Strings are compared after removing case, accents, punctuation and spacing;
company names also ignore legal suffixes such as Ltd, Inc, GmbH and Pty. Identifiers ignore
spacing, dashes and a leading "PO" or "No.". Dates must be returned as `YYYY-MM-DD`. Amounts match
within 0.01, percentages within 0.05, counts exactly. When the expected value is null the output
must be null or empty; a value there is scored "invented". Each failure is listed in
`results/scored/failures.csv` with its reason (`missing`, `invented`, `wrong_value`,
`wrong_format`, `name_variant`, `error`).

Output files in `results/scored/`: `field_results.csv` (every field of every run),
`summary.csv` (per run and type), `by_field.csv`, `failures.csv`, `timing_and_cost.csv`,
`tokens_by_type.csv`, `consistency.csv`.

## Limits of this test

- 60 synthetic emails written for this test, ten per type. The expected JSON was written with the
  emails, before any run.
- The regex parser was written while looking at these same 60 emails, which is more favourable to
  it than a real template parser meeting a new template.
- One MailSlurp account, one region, the default extraction model. Results from an AI model can
  vary between runs; run it again with your own emails before relying on a number.
