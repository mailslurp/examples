"""Fixtures for the Python recipes: the demo app, a MailSlurp client and an inbox per test."""
import os
import secrets
import subprocess
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import mailslurp_client
import pytest

APP_DIR = Path(__file__).resolve().parents[2] / "auth-test-app"
APP_PORT = int(os.environ.get("PY_APP_PORT", "4311"))
APP_URL = f"http://localhost:{APP_PORT}"
OUTBOX_TOKEN = secrets.token_hex(16)
EMAIL_TIMEOUT_MS = 60_000


@pytest.fixture(scope="session")
def base_url():
    """Start Northwind Tickets for the session; pytest-playwright uses this as page's base URL."""
    env = {
        **os.environ,
        "PORT": str(APP_PORT),
        "APP_URL": APP_URL,
        "MAIL_TRANSPORT": "mailslurp",
        "SMS_TRANSPORT": "memory",
        "TEST_OUTBOX_TOKEN": OUTBOX_TOKEN,
    }
    server = subprocess.Popen(["node", "server.js"], cwd=APP_DIR, env=env)
    try:
        for _ in range(100):
            try:
                urllib.request.urlopen(f"{APP_URL}/healthz", timeout=1)
                break
            except OSError:
                time.sleep(0.2)
        else:
            raise RuntimeError("Northwind Tickets did not start")
        yield APP_URL
    finally:
        server.terminate()
        server.wait(timeout=10)


# <gen>cookbook_py_fixtures
@pytest.fixture(scope="session")
def api_client():
    api_key = os.environ.get("MAILSLURP_API_KEY")
    if not api_key:
        pytest.fail("Set MAILSLURP_API_KEY")
    configuration = mailslurp_client.Configuration()
    configuration.api_key["x-api-key"] = api_key
    with mailslurp_client.ApiClient(configuration) as client:
        yield client


@pytest.fixture
def inbox(api_client):
    """A fresh inbox for each test, deleted afterwards even when the test fails."""
    inboxes = mailslurp_client.InboxControllerApi(api_client)
    inbox = inboxes.create_inbox_with_options(mailslurp_client.CreateInboxDto(expires_in=15 * 60_000))
    yield inbox
    inboxes.delete_inbox(inbox.id)


@pytest.fixture
def wait_for_email(api_client, inbox):
    waits = mailslurp_client.WaitForControllerApi(api_client)

    def wait(subject: str, since: datetime):
        email = waits.wait_for_matching_first_email(
            inbox_id=inbox.id,
            since=since,
            unread_only=True,
            timeout=EMAIL_TIMEOUT_MS,
            match_options=mailslurp_client.MatchOptions(
                matches=[mailslurp_client.MatchOption(field="SUBJECT", should="CONTAIN", value=subject)]
            ),
        )
        assert inbox.email_address in email.to
        return email

    return wait
# </gen>


def now() -> datetime:
    return datetime.now(timezone.utc)
