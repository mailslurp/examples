"""Read a six-digit code from an email in Python, with MailSlurp or with Mailpit.

The same three steps as the Playwright adapters: get an address, wait for the email,
read the code. Each command sends its own test message so it runs without a browser.

    pip install -r requirements.txt
    MAILSLURP_API_KEY=... python read_code.py mailslurp
    MAILPIT_URL=http://127.0.0.1:8025 MAILPIT_SMTP_PORT=1025 python read_code.py mailpit
"""
import os
import re
import smtplib
import sys
import time
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage

import mailslurp_client
import requests

SUBJECT = "Verify your email"
CODE = re.compile(r"verification code is\s*(\d{6})\b", re.I)


def only_code(text: str) -> str:
    codes = set(CODE.findall(text))
    if len(codes) != 1:
        raise AssertionError(f"Expected one code, found {len(codes)}")
    return codes.pop()


def mailslurp_wait_for_code(api_key: str, inbox_id: str, since: datetime) -> str:
    config = mailslurp_client.Configuration()
    config.api_key["x-api-key"] = api_key
    with mailslurp_client.ApiClient(config) as client:
        match = mailslurp_client.MatchOptions(
            matches=[mailslurp_client.MatchOption(field="SUBJECT", should="CONTAIN", value=SUBJECT)]
        )
        email = mailslurp_client.WaitForControllerApi(client).wait_for_matching_first_email(
            inbox_id, match, timeout=60_000, unread_only=False, since=since
        )
        lines = mailslurp_client.EmailControllerApi(client).get_email_text_lines(email.id).lines
        return only_code("\n".join(lines))


def mailpit_wait_for_code(base_url: str, address: str, since: datetime) -> str:
    query = f'to:"{address}" subject:"{SUBJECT}"'
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        found = requests.get(f"{base_url}/api/v1/search", params={"query": query}, timeout=10).json()
        fresh = [m for m in found["messages"] if datetime.fromisoformat(m["Created"].replace("Z", "+00:00")) >= since]
        if fresh:
            message = requests.get(f"{base_url}/api/v1/message/{fresh[0]['ID']}", timeout=10).json()
            return only_code(message["Text"])
        time.sleep(0.25)
    raise TimeoutError("No matching email in Mailpit")


def run_mailslurp() -> None:
    api_key = os.environ["MAILSLURP_API_KEY"]
    config = mailslurp_client.Configuration()
    config.api_key["x-api-key"] = api_key
    with mailslurp_client.ApiClient(config) as client:
        inboxes = mailslurp_client.InboxControllerApi(client)
        dto = mailslurp_client.CreateInboxDto(expires_in=600_000)
        inbox, sender = inboxes.create_inbox_with_options(dto), inboxes.create_inbox_with_options(dto)
        try:
            since = datetime.now(timezone.utc) - timedelta(seconds=5)
            inboxes.send_email_and_confirm(sender.id, mailslurp_client.SendEmailOptions(
                to=[inbox.email_address], subject=SUBJECT, body="Your verification code is 482913"))
            code = mailslurp_wait_for_code(api_key, inbox.id, since)
            assert code == "482913", code
            print(f"MailSlurp: read code {code}")
        finally:
            inboxes.delete_inbox(inbox.id)
            inboxes.delete_inbox(sender.id)


def run_mailpit() -> None:
    base_url = os.environ.get("MAILPIT_URL", "http://127.0.0.1:8025")
    address = f"signup-{uuid.uuid4().hex[:8]}@example.test"
    since = datetime.now(timezone.utc) - timedelta(seconds=5)
    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = "tickets@northwind.test", address, SUBJECT
    message.set_content("Your verification code is 482913")
    with smtplib.SMTP("127.0.0.1", int(os.environ.get("MAILPIT_SMTP_PORT", "1025"))) as smtp:
        smtp.send_message(message)
    code = mailpit_wait_for_code(base_url, address, since)
    assert code == "482913", code
    requests.delete(f"{base_url}/api/v1/search", params={"query": f'to:"{address}"'}, timeout=10)
    print(f"Mailpit: read code {code}")


if __name__ == "__main__":
    {"mailslurp": run_mailslurp, "mailpit": run_mailpit}[sys.argv[1]]()
