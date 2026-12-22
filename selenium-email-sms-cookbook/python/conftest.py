"""Fixtures for the Selenium recipes: the demo app, a MailSlurp client, and a browser and inbox per test."""
import csv
import os
import re
import secrets
import subprocess
import time
import urllib.request
from datetime import datetime
from pathlib import Path

import mailslurp_client
import pytest
from mailslurp_client.rest import ApiException
from selenium import webdriver
from selenium.webdriver.support.ui import WebDriverWait

from northwind import Northwind

HERE = Path(__file__).resolve().parent
APP_DIR = Path(os.environ.get("APP_DIR", HERE.parents[1] / "auth-test-app"))
OUTPUT = HERE / "output"

# <gen>selenium_py_app
# pytest-xdist runs each worker in its own process, so each worker starts its own copy of the app.
WORKER = os.environ.get("PYTEST_XDIST_WORKER", "gw0")
APP_PORT = int(os.environ.get("APP_PORT", "4330")) + int(WORKER.removeprefix("gw"))
# Where the browser goes, and the origin the app puts in emailed links. For a Grid in Docker, set
# APP_BROWSER_HOST=host.docker.internal and APP_HOST=0.0.0.0.
APP_URL = f"http://{os.environ.get('APP_BROWSER_HOST', 'localhost')}:{APP_PORT}"
LOCAL_URL = f"http://127.0.0.1:{APP_PORT}"
EMAIL_TIMEOUT_MS = int(os.environ.get("EMAIL_TIMEOUT_MS", "60000"))


@pytest.fixture(scope="session")
def northwind_url(api_client):
    OUTPUT.mkdir(exist_ok=True)
    # The run creates the inbox the app sends from and deletes it afterwards, so nothing is left
    # behind even if the app is killed. Without MAIL_SENDER_INBOX_ID the app creates its own.
    inboxes = mailslurp_client.InboxControllerApi(api_client)
    sender = inboxes.create_inbox_with_options(mailslurp_client.CreateInboxDto(
        name="Northwind Tickets",
        description="Sender inbox for one Selenium cookbook run",
        expires_in=60 * 60_000,  # a safety net if the run is killed
    ))
    env = {
        **os.environ,
        "PORT": str(APP_PORT),
        "HOST": os.environ.get("APP_HOST", "127.0.0.1"),
        "APP_URL": APP_URL,
        "MAIL_TRANSPORT": "mailslurp",
        "SMS_TRANSPORT": "memory",
        "TEST_OUTBOX_TOKEN": secrets.token_hex(16),
        "MAIL_SENDER_INBOX_ID": sender.id,
    }
    with open(OUTPUT / f"northwind-app-{WORKER}.log", "w") as log:
        try:
            server = subprocess.Popen(["node", "server.js"], cwd=APP_DIR, env=env, stdout=log, stderr=subprocess.STDOUT)
        except OSError:
            inboxes.delete_inbox(sender.id)
            raise
        try:
            for _ in range(150):
                try:
                    urllib.request.urlopen(f"{LOCAL_URL}/healthz", timeout=1)
                    break
                except OSError:
                    time.sleep(0.2)
            else:
                raise RuntimeError("Northwind Tickets did not start; see output/northwind-app-*.log")
            yield APP_URL
        finally:
            server.terminate()  # SIGTERM, so the app shuts down cleanly
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
            inboxes.delete_inbox(sender.id)
# </gen>


# <gen>selenium_py_client
@pytest.fixture(scope="session")
def api_client():
    api_key = os.environ.get("MAILSLURP_API_KEY")
    if not api_key:
        pytest.fail("Set MAILSLURP_API_KEY (a repository secret in CI).")
    configuration = mailslurp_client.Configuration()
    configuration.api_key["x-api-key"] = api_key
    # Leave configuration.debug off: debug logging prints request headers, including x-api-key.
    with mailslurp_client.ApiClient(configuration) as client:
        yield client
# </gen>


# The outcome of each test, so fixtures can save evidence only when it failed.
OUTCOME = pytest.StashKey[pytest.TestReport]()


@pytest.hookimpl(wrapper=True)
def pytest_runtest_makereport(item, call):
    report = yield
    if report.when == "call":
        item.stash[OUTCOME] = report
    return report


def failed(request) -> bool:
    report = request.node.stash.get(OUTCOME, None)
    return report is None or report.failed


def evidence_dir(request) -> Path:
    path = OUTPUT / "failures" / re.sub(r"[^\w.-]+", "_", request.node.nodeid)
    path.mkdir(parents=True, exist_ok=True)
    return path


# <gen>selenium_py_driver
@pytest.fixture
def driver(request):
    options = webdriver.ChromeOptions()
    if os.environ.get("HEADLESS") != "false":
        options.add_argument("--headless=new")
    options.add_argument("--window-size=1280,900")
    remote = os.environ.get("SELENIUM_REMOTE_URL")
    # Selenium Manager downloads a matching chromedriver when none is installed.
    driver = webdriver.Remote(command_executor=remote, options=options) if remote else webdriver.Chrome(options=options)
    yield driver
    if failed(request):
        directory = evidence_dir(request)
        driver.save_screenshot(str(directory / "page.png"))
        (directory / "page.html").write_text(driver.page_source)
    driver.quit()


@pytest.fixture
def wait(driver):
    """The browser wait: elements, text and URLs. Message waits happen in MailSlurp, not here."""
    return WebDriverWait(driver, 10)
# </gen>


# <gen>selenium_py_inbox_per_test
@pytest.fixture
def inbox(request, api_client):
    """A fresh inbox for each test, deleted afterwards even when the test fails."""
    inboxes = mailslurp_client.InboxControllerApi(api_client)
    inbox = inboxes.create_inbox_with_options(mailslurp_client.CreateInboxDto(expires_in=15 * 60_000))
    yield inbox
    if failed(request):
        received = inboxes.get_emails(inbox_id=inbox.id)
        lines = [f"{email.created_at.isoformat()}  {email.subject}" for email in received]
        (evidence_dir(request) / "received-emails.txt").write_text("\n".join(lines) + "\n")
        # Only a count in the console: CI logs can be public. Subjects stay in the artifact.
        print(f"{request.node.name} failed; the inbox had {len(received)} email(s). Evidence in {evidence_dir(request)}")
    inboxes.delete_inbox(inbox.id)
# </gen>


class Timings:
    HEADER = ["run", "language", "file", "test", "status", "test_ms", "wait_kind", "wait_label", "wait_ms", "delivery_ms"]

    def __init__(self, request):
        self.request = request
        self.started = time.monotonic()
        self.waits = []

    def record(self, kind, label, wait_ms, delivery_ms=None):
        self.waits.append((kind, label, wait_ms, delivery_ms))
        delivered = "" if delivery_ms is None else f", delivered {delivery_ms} ms after the action"
        print(f"{self.request.node.name}: {kind} {label} waited {wait_ms} ms{delivered}")

    def finish(self):
        target = os.environ.get("TIMINGS_FILE")
        if not target:
            return
        status = "failed" if failed(self.request) else "passed"
        test_ms = round((time.monotonic() - self.started) * 1000)
        base = [os.environ.get("TIMINGS_RUN", "local"), "python", self.request.node.path.name, self.request.node.name, status, test_ms]
        rows = [base + list(w) for w in self.waits] or [base + ["", "", "", ""]]
        path = Path(target)
        path.parent.mkdir(parents=True, exist_ok=True)
        new = not path.exists()
        with open(path, "a", newline="") as handle:  # each row is one short write, so parallel workers can append
            writer = csv.writer(handle)
            if new:
                writer.writerow(self.HEADER)
            writer.writerows(rows)


@pytest.fixture
def timings(request):
    t = Timings(request)
    yield t
    t.finish()


# <gen>selenium_py_wait_for_email
class Mail:
    def __init__(self, api_client, inbox, timings):
        self.waits = mailslurp_client.WaitForControllerApi(api_client)
        self.inbox, self.timings = inbox, timings

    def wait_for_email(self, subject: str, since: datetime):
        """The first unread email to this test's inbox after `since` whose subject contains `subject`.
        MailSlurp holds the request open until it arrives: no sleep, no polling loop."""
        started = time.monotonic()
        try:
            email = self.waits.wait_for_matching_first_email(
                inbox_id=self.inbox.id,
                since=since,
                unread_only=True,
                timeout=EMAIL_TIMEOUT_MS,
                match_options=mailslurp_client.MatchOptions(
                    matches=[mailslurp_client.MatchOption(field="SUBJECT", should="CONTAIN", value=subject)]
                ),
            )
        except ApiException as error:
            if error.status != 408:  # 408: nothing matching arrived in time
                raise
            raise AssertionError(f'No email with "{subject}" in the subject reached the test inbox within {EMAIL_TIMEOUT_MS} ms') from None
        assert self.inbox.email_address in email.to
        delivery_ms = round((email.created_at - since).total_seconds() * 1000)
        self.timings.record("email", subject, round((time.monotonic() - started) * 1000), delivery_ms)
        return email
# </gen>


@pytest.fixture
def mail(api_client, inbox, timings):
    return Mail(api_client, inbox, timings)


@pytest.fixture
def app(northwind_url, driver, wait):
    return Northwind(driver, wait, northwind_url)
