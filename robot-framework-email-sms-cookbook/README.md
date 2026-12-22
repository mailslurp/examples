# Robot Framework email and SMS cookbook

End-to-end recipes for the flows that depend on a message: sign-up email codes, magic links, password resets, SMS codes, TOTP two-factor and receipt attachments. Each test signs up to [Northwind Tickets](../auth-test-app/), a small demo ticketing site built on Better Auth, with its own [MailSlurp](https://www.mailslurp.com/) inbox, so no test can read another test's email, even when [Pabot](https://pabot.org/) runs four suites at once.

Robot Framework 7.5 with the [Browser library](https://robotframework-browser.org/) (Playwright) in headless Chromium, plus one recipe in [SeleniumLibrary](https://robotframework.org/SeleniumLibrary/). The MailSlurp keywords are a small Python library, [`resources/MailSlurpLibrary.py`](resources/MailSlurpLibrary.py), on top of the official [`mailslurp-client`](https://pypi.org/project/mailslurp-client/) package. Versions are pinned in [`requirements.txt`](requirements.txt).

| Recipe | File | What it proves |
| --- | --- | --- |
| One inbox per test | [`resources/MailSlurpLibrary.py`](resources/MailSlurpLibrary.py), [`resources/common.resource`](resources/common.resource) | `Create Test Inbox` gives each test a fresh address; the `Clean Up Test Inboxes` teardown logs what a failed test's inbox received, then deletes it |
| Wait for an email | [`resources/MailSlurpLibrary.py`](resources/MailSlurpLibrary.py) | `Wait For Email Matching` holds one API request until a matching email arrives, turns a timeout into a readable failure and logs how long delivery took; `Find Unread Email` is the one-shot check for `Wait Until Keyword Succeeds` |
| Sign-up code | [`tests/signup_email_code.robot`](tests/signup_email_code.robot) | Reads the 6-digit code without guessing; MailSlurp's code extractor agrees; a resent code replaces the first |
| Sign-up code, SeleniumLibrary | [`tests/signup_email_code_selenium.robot`](tests/signup_email_code_selenium.robot) | The same recipe with `Open Browser`, `Input Text` and `Input Password` in headless Chrome |
| Magic link | [`tests/magic_link.robot`](tests/magic_link.robot) | Picks the sign-in link among logo, help and duplicate links, checks its origin, signs in once with `Go To` and fails the second time |
| Password reset | [`tests/password_reset.robot`](tests/password_reset.robot) | The emailed link sets a new password, the old password stops working and the link is single use |
| SMS code | [`tests/sms_code.robot`](tests/sms_code.robot) | Phone sign-in with the latest code after a resend; texts come from the app's test outbox ([`resources/NorthwindApp.py`](resources/NorthwindApp.py)) |
| Real SMS | [`tests/sms_real_number.robot`](tests/sms_real_number.robot) | A real text from MailSlurp's SMS Playground to a MailSlurp phone number. Needs `MAILSLURP_SMS_API_KEY`, otherwise skipped with the reason. **Not yet run:** no key for an account with a phone number was available when it was written |
| TOTP two-factor | [`tests/totp.robot`](tests/totp.robot) | Enrols a MailSlurp virtual authenticator from the `otpauth://` link and signs in with a code from the next 30-second step |
| Receipt and attachment | [`tests/receipt_attachment.robot`](tests/receipt_attachment.robot) | The HTML, loaded into the browser, links back to the app; the PDF opens and belongs to the order |
| Third-party sender | [`tests/playground_signup.robot`](tests/playground_signup.robot) | A real Amazon Cognito confirmation email from MailSlurp's [Playground](https://playground.mailslurp.com); the test deletes the Cognito user afterwards |
| Wait strategies | [`tests/wait_strategies.robot`](tests/wait_strategies.robot) | Alternates the API wait and `Wait Until Keyword Succeeds` on resent codes, for the timings CSV |
| Message parsing | [`resources/Messages.py`](resources/Messages.py), [`unit/`](unit/) | `Extract Code` and `Pick Link` refuse to guess; data-driven unit suites cover the awkward cases |

## Run it

Python 3.11 or later, Node.js 22.13 or later (for the demo app and the Browser library), Google Chrome for the SeleniumLibrary recipe, and a MailSlurp API key ([free account](https://app.mailslurp.com/sign-up/)).

```sh
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
rfbrowser init chromium                 # the Browser library's Node side and Chromium
(cd ../auth-test-app && npm ci)         # the demo app

export MAILSLURP_API_KEY=your-key       # or put it in .env (ignored by git) and source it
robot --outputdir results/unit unit     # parsing keywords, no key needed
robot --dryrun --output NONE --log NONE --report NONE tests   # resolves every keyword, runs nothing
robot --outputdir results tests         # every recipe, one suite after another
pabot --processes 4 --outputdir results tests     # four suites at a time
robot --outputdir results --include sms tests      # by tag: email, sms, totp, attachment, slow, third-party
robot --outputdir results --exclude slow tests     # skip the TOTP and wait-strategy suites
```

[`tests/__init__.robot`](tests/__init__.robot) starts the demo app on port 4350 before the first suite and stops it after the last. Under Pabot every process runs that file, so `Run Setup Only Once` and `Run Teardown Only Once` from PabotLib make sure only one process starts the app and the last one stops it. Starting the app creates a sender inbox for its email (deleted at the end) and a random `TEST_OUTBOX_TOKEN`, shared with the other Pabot processes through PabotLib, so the SMS keyword can read the app's test-only outbox. Set `APP_URL` to use another port.

## Settings worth knowing

- `Test Timeout    2 minutes` in `tests/__init__.robot` is the limit for each test. It has to be longer than the email wait (60 s) plus the page steps around it. A test or keyword `[Timeout]` interrupts a held MailSlurp wait request on time.
- `Library    Browser    timeout=10s` is for the page: finding elements, clicks and fills. Assertions such as `Get Text    h1    ==    Welcome` retry for one second by default (`retry_assertions_for`), not for the 10 s timeout. The email and SMS keywords take their own timeouts.
- Pabot runs whole suites (files) in parallel. Each test creates its own inbox, so they never share email, and the Browser library opens a new context per test.
- Browser library selectors are strict: a selector that matches two elements fails. The buttons use `button:text-is("...")` because the page header also has a "Create account" link.
- No retries (`--rerunfailed` is not used in CI): a rerun sends a second email and can hide a slow one.

## Secrets and the logs

`log.html` and `output.xml` record keyword arguments, return values and every `${var} =` assignment, and `--loglevel TRACE` adds the full return value of every keyword. A public CI artifact is readable by anyone who can see the repository.

- The API key never enters a Robot variable: `MailSlurpLibrary` reads `MAILSLURP_API_KEY` from the environment itself. The second account in the real-SMS recipe is passed as a Robot Framework [`Secret`](https://robotframework.org/robotframework/latest/RobotFrameworkUserGuide.html#secret-variables) (`${SMS_API_KEY: Secret}    %{MAILSLURP_SMS_API_KEY=}`), which logs as `<secret>`.
- Passwords are `Secret` values (`New Password`) typed with `Fill Secret` or `Input Password`, so the logs show `<secret>`. `Fill Text` and `Input Text` log the text they type.
- The `mailslurp-client` debug switch (`Configuration.debug = True`) prints every request's headers, including `x-api-key`, to standard output, and Robot Framework copies a keyword's standard output into the log. Leave it off.
- Codes, magic links and reset links do appear in the logs. They are single use, expire, and belong to inboxes the teardown deletes. To keep them out, use `--maxassignlength 0` (no assignment values), `Set Log Level    NONE` around the keywords that handle them, or `rebot --removekeywords passed` on `output.xml` before sharing it. `robot --removekeywords` cleans `log.html` only; `output.xml` keeps everything.
- [`scripts/check_outputs_for_secrets.py`](scripts/check_outputs_for_secrets.py) fails if an API key appears in `log.html`, `report.html` or `output.xml`. It decodes the compressed messages inside `log.html` first, which a plain `grep` misses. CI runs it before uploading the logs.

## Wait times

`MailSlurpLibrary` records every email, SMS and TOTP wait when `TIMINGS_FILE` is set: when the message arrived (from its `createdAt`) and when the wait returned. [`scripts/timing-runs.sh`](scripts/timing-runs.sh) runs the suite several times; [`scripts/summarise_timings.py`](scripts/summarise_timings.py) prints Markdown tables.

```sh
RUNS=5 scripts/timing-runs.sh                # robot, one suite after another
RUNS=2 PROCESSES=4 scripts/timing-runs.sh    # pabot --processes 4
python scripts/summarise_timings.py timings
```

## CI

[`.github/workflows/robot-framework-email-sms-cookbook.yml`](../.github/workflows/robot-framework-email-sms-cookbook.yml) runs the unit suites, a dry run of every recipe (which resolves the keywords of the gated real-SMS test too) and then the recipes with `pabot --processes 4`, nightly and on changes, with `MAILSLURP_API_KEY` from repository secrets. It caches the virtualenv (with the Browser library's Node side and Chromium), checks the logs for API keys and then uploads `log.html`, `report.html`, `output.xml`, failure screenshots and timings. The real-SMS recipe runs only on manual runs when `MAILSLURP_SMS_API_KEY` is set.
