# Selenium email and SMS cookbook (Java, Python and C#)

Selenium tests that read verification emails, magic links, password-reset links, SMS codes and
authenticator (TOTP) codes, using [MailSlurp](https://www.mailslurp.com) inboxes and the
[Northwind Tickets demo app](../auth-test-app). Every recipe runs against a real sign-up flow, so
the code here is what actually ran.

| Recipe | Java (JUnit 5) | Python (pytest) | C# (NUnit) |
| --- | --- | --- | --- |
| 1. One inbox and one browser per test | [NorthwindTest](java/src/test/java/com/mailslurp/examples/selenium/NorthwindTest.java) | [conftest.py](python/conftest.py) | [NorthwindTest.cs](csharp/NorthwindTest.cs) |
| 2. Sign-up email verification code | [SignUpEmailCodeTest](java/src/test/java/com/mailslurp/examples/selenium/SignUpEmailCodeTest.java) | [test_signup_code.py](python/test_signup_code.py) | [SignUpEmailCodeTests.cs](csharp/SignUpEmailCodeTests.cs) |
| 3. Magic link, host checked before `driver.get` | [MagicLinkTest](java/src/test/java/com/mailslurp/examples/selenium/MagicLinkTest.java) | [test_magic_link.py](python/test_magic_link.py) | [MagicLinkTests.cs](csharp/MagicLinkTests.cs) |
| 4. Password reset link | [PasswordResetTest](java/src/test/java/com/mailslurp/examples/selenium/PasswordResetTest.java) | [test_password_reset.py](python/test_password_reset.py) | |
| 5. SMS code (test outbox) | [SmsCodeTest](java/src/test/java/com/mailslurp/examples/selenium/SmsCodeTest.java) | | |
| 5b. SMS code to a real number | [SmsRealNumberTest](java/src/test/java/com/mailslurp/examples/selenium/SmsRealNumberTest.java) (see below) | | |
| 6. TOTP two-factor sign-in | [TotpTest](java/src/test/java/com/mailslurp/examples/selenium/TotpTest.java), [TotpGeneratorTest](java/src/test/java/com/mailslurp/examples/selenium/TotpGeneratorTest.java) | [test_totp.py](python/test_totp.py) | [TotpTests.cs](csharp/TotpTests.cs) |
| 7. Receipt email with a PDF attachment | [ReceiptAttachmentTest](java/src/test/java/com/mailslurp/examples/selenium/ReceiptAttachmentTest.java) | | |
| 8. Amazon Cognito sign-up on MailSlurp's Playground | [PlaygroundSignUpTest](java/src/test/java/com/mailslurp/examples/selenium/PlaygroundSignUpTest.java) | [test_playground_signup.py](python/test_playground_signup.py) | |

The code and link helpers ([Messages.java](java/src/test/java/com/mailslurp/examples/selenium/Messages.java),
[messages.py](python/messages.py), [Messages.cs](csharp/Messages.cs)) have offline tests that need
no browser and no API key.

## Requirements

- A MailSlurp API key in `MAILSLURP_API_KEY` ([free account](https://app.mailslurp.com/sign-up/)).
- Node 22.13 or later for the demo app: `npm ci --prefix ../auth-test-app`.
- Chrome. Selenium Manager downloads the matching chromedriver, so there is nothing else to install.
- Java 17+ and Maven, Python 3.10+, or .NET 10+, for the suite you want to run.

Each suite starts the demo app itself on port 4330 (`APP_PORT`), with email delivered through
MailSlurp and texts kept in the app's test outbox. The suite also creates the inbox the app sends
from (named "Northwind Tickets", passed in as `MAIL_SENDER_INBOX_ID`), stops the app with SIGTERM
at the end of the run and then deletes that inbox, so a run leaves nothing behind in the account.
The sender inbox also expires after an hour in case a run is killed before it can clean up.

## Run the suites

```bash
export MAILSLURP_API_KEY=...   # never commit it, and keep it out of test output

# Java: JUnit runs four test classes at once (src/test/resources/junit-platform.properties)
cd java && mvn test

# Python: pytest-xdist runs four workers, each with its own copy of the app (ports 4330 to 4333)
cd python && python -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest -n 4

# C#: NUnit runs four tests at once (NorthwindTest.cs)
cd csharp && dotnet test
```

`HEADLESS=false` shows the browser. `EMAIL_TIMEOUT_MS` (default 60000) sets how long each email
wait may take.

When a test fails, its screenshot, page source and a list of the emails the inbox received are
saved to `java/target/failures/`, `python/output/failures/` or `csharp/output/failures/`. The
console only says how many emails arrived, because CI logs are often public.

## Selenium Grid

Set `SELENIUM_REMOTE_URL` to run the browser on a Grid. The browser then needs to reach the demo
app, so the app listens on all interfaces and the tests give the browser a host it can resolve:

```bash
docker run -d --rm -p 4444:4444 --shm-size=2g \
  -e SE_NODE_MAX_SESSIONS=4 -e SE_NODE_OVERRIDE_MAX_SESSIONS=true \
  selenium/standalone-chromium:latest
export SELENIUM_REMOTE_URL=http://localhost:4444 APP_HOST=0.0.0.0 APP_BROWSER_HOST=host.docker.internal
cd java && mvn test
```

The standalone container runs one browser at a time unless `SE_NODE_MAX_SESSIONS` raises it;
match it to the suite's parallelism (4) or the tests queue for the single session. The Java and
Python suites have been run this way against `selenium/standalone-chromium`.

## GitHub Actions

[`.github/workflows/selenium-email-sms-cookbook.yml`](../.github/workflows/selenium-email-sms-cookbook.yml)
runs each language as its own job, nightly and whenever this folder or the demo app changes. It
needs the `MAILSLURP_API_KEY` repository secret, uploads failure evidence and test reports as
artifacts, and writes a wait-time summary to the job page.

## Real SMS (not yet run)

`SmsRealNumberTest` signs up on [MailSlurp's SMS playground](https://playground-sms.mailslurp.com)
with a MailSlurp US phone number and waits for the real verification text. It runs only when
`MAILSLURP_SMS_API_KEY` holds a key for an account that has a US number (`MAILSLURP_PHONE_ID`
picks one), and skips otherwise. In CI it runs only on manual workflow runs. **This test has not
yet run against a real number**; the outbox-based `SmsCodeTest` is the verified SMS recipe.

## Timings

`scripts/timing-runs.sh` runs all three suites five times and writes `timings/timings.csv`;
`scripts/summarise-timings.py` prints the medians. `mvn test -Dgroups=measure` (in `java/`)
compares MailSlurp's server-side wait with a Selenium `FluentWait` that lists the inbox every
250 ms, and writes `timings/wait-strategies.csv`.

## Notes

- The Java client is built on OkHttp, which repeats a request once when the server answers
  `408`. MailSlurp's wait endpoints answer `408` when nothing arrives in time, so the client in
  [MailSlurpClient.java](java/src/test/java/com/mailslurp/examples/selenium/MailSlurpClient.java)
  turns that retry off; otherwise a 60-second wait fails after about two minutes.
- Version 17.5.0 of the .NET client has no `DeleteTotpDevice` method, so the C# TOTP recipe calls
  the REST endpoint directly to remove its virtual authenticator.
