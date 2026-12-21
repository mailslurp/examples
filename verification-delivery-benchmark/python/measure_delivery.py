"""Time one verification email from trigger to arrival.

The example triggers Firebase's address-verification email through the Identity Toolkit REST API,
waits for it in a new MailSlurp inbox, and prints the delay between the API call returning and
MailSlurp receiving the message. Swap `trigger_verification` for the call your own app makes.

    pip install -r requirements.txt
    MAILSLURP_API_KEY=... FIREBASE_API_KEY=... python measure_delivery.py --attempts 3
"""
import argparse
import json
import os
import secrets
import time
import urllib.request
from datetime import datetime, timedelta, timezone

import mailslurp_client

TIMEOUT_MS = 5 * 60 * 1000


def identity_toolkit(method, body):
    url = f"https://identitytoolkit.googleapis.com/v1/accounts:{method}?key={os.environ['FIREBASE_API_KEY']}"
    request = urllib.request.Request(url, data=json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(request) as response:
        return json.load(response)


def trigger_verification(email_address):
    """Create a user and ask Firebase to send the verification email. Returns a cleanup function."""
    user = identity_toolkit("signUp", {"email": email_address, "password": secrets.token_urlsafe(18) + "aA1!", "returnSecureToken": True})
    identity_toolkit("sendOobCode", {"requestType": "VERIFY_EMAIL", "idToken": user["idToken"]})
    return lambda: identity_toolkit("delete", {"idToken": user["idToken"]})


def measure_once(api_client):
    inboxes = mailslurp_client.InboxControllerApi(api_client)
    waiter = mailslurp_client.WaitForControllerApi(api_client)
    inbox = inboxes.create_inbox_with_options(mailslurp_client.CreateInboxDto(expires_in=3600000, name="delivery timing"))
    try:
        started = datetime.now(timezone.utc)
        cleanup = trigger_verification(inbox.email_address)
        returned = datetime.now(timezone.utc)
        try:
            email = waiter.wait_for_latest_email(inbox_id=inbox.id, timeout=TIMEOUT_MS, unread_only=True,
                                                 since=started - timedelta(seconds=2))
        except mailslurp_client.ApiException:
            return {"status": "timeout", "trigger_ms": round((returned - started).total_seconds() * 1000)}
        finally:
            cleanup()
        received = email.created_at  # when MailSlurp received the message (UTC)
        if received.tzinfo is None:
            received = received.replace(tzinfo=timezone.utc)
        return {
            "status": "delivered",
            "trigger_ms": round((returned - started).total_seconds() * 1000),
            "latency_ms": round((received - returned).total_seconds() * 1000),
            "sender_domain": (email._from or "").rsplit("@", 1)[-1].rstrip(">"),
            "spf": email.analysis.spf_verdict if email.analysis else None,
            "dkim": email.analysis.dkim_verdict if email.analysis else None,
            "dmarc": email.analysis.dmarc_verdict if email.analysis else None,
        }
    finally:
        inboxes.delete_inbox(inbox.id)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--attempts", type=int, default=1)
    parser.add_argument("--gap", type=int, default=60, help="seconds between attempts")
    args = parser.parse_args()
    configuration = mailslurp_client.Configuration()
    configuration.api_key["x-api-key"] = os.environ["MAILSLURP_API_KEY"]
    with mailslurp_client.ApiClient(configuration) as api_client:
        for attempt in range(args.attempts):
            if attempt:
                time.sleep(args.gap)
            result = measure_once(api_client)
            print(json.dumps({"attempt": attempt + 1, **result}))


if __name__ == "__main__":
    main()
