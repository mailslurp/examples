#!/usr/bin/env python3
"""Give an AI agent its own email address (and optionally a phone number) in MailSlurp.

Creates an inbox and a scoped agent key that can read only that inbox and, with --phone, the text
messages of one phone number your account already has. Run it once per agent:

    MAILSLURP_API_KEY=... python3 setup/create_agent_identity.py --name signup-tester --phone
    MAILSLURP_API_KEY=... python3 setup/create_agent_identity.py --delete

The agent's values are written to .env.agent (readable only by you). Give the agent
MAILSLURP_AGENT_KEY, never your account API key. Uses only the Python standard library.
"""

import argparse
import json
import os
import urllib.parse
import urllib.request

API = os.environ.get("MAILSLURP_API_URL", "https://api.mailslurp.com")
ENV_FILE = os.environ.get("AGENT_ENV_FILE", ".env.agent")


def api(method: str, path: str, body: dict | None = None):
    request = urllib.request.Request(
        f"{API}{path}",
        method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"x-api-key": os.environ["MAILSLURP_API_KEY"], "content-type": "application/json"},
    )
    with urllib.request.urlopen(request) as response:
        text = response.read().decode()
        return json.loads(text) if text else None


def create(name: str, with_phone: bool, role: str) -> None:
    # The authenticator role (virtual TOTP devices) is account-wide by design and needs no inbox.
    authenticator = role == "AGENT_TOTP_MANAGER"

    # 1. Optionally, a phone number the account already has (MAILSLURP_PHONE_ID chooses one).
    phone = None
    if with_phone and not authenticator:
        phone_id = os.environ.get("MAILSLURP_PHONE_ID")
        phone = api("GET", f"/phone/numbers/{phone_id}") if phone_id else (api("GET", "/phone/numbers?size=1")["content"] or [None])[0]
        if not phone:
            raise SystemExit("No phone number in this account. Add one in MailSlurp first.")

    # 2. An inbox of the agent's own.
    inbox = None if authenticator else api("POST", f"/inboxes?name={urllib.parse.quote(name)}")

    # 3. A key that can read only that inbox and that phone's text messages.
    key = api(
        "POST",
        "/account/agent-api-keys",
        {
            "agentName": name,
            "role": role,
            "accountWide": authenticator,
            "inboxIds": [inbox["id"]] if inbox else [],
            "inboxTags": [],
            "phoneNumberIds": [phone["id"]] if phone else [],
            "phoneNumberPermissions": ["READ_SMS"] if phone else [],
        },
    )

    lines = [f"MAILSLURP_AGENT_KEY={key['rawKeyValue']}", f"MAILSLURP_AGENT_KEY_ID={key['id']}"]
    if inbox:
        lines += [f"AGENT_INBOX_ID={inbox['id']}", f"AGENT_EMAIL={inbox['emailAddress']}"]
    if phone:
        lines.append(f"AGENT_PHONE={phone['phoneNumber']}")
    fd = os.open(ENV_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as handle:
        handle.write("\n".join(lines) + "\n")
    if inbox:
        print(f"Agent email: {inbox['emailAddress']}")
    if phone:
        print(f"Agent phone: {phone['phoneNumber']}")
    print(f"Saved the scoped agent key to {ENV_FILE}. It is shown only once, so keep that file.")


def delete() -> None:
    with open(ENV_FILE) as handle:
        saved = dict(line.split("=", 1) for line in handle.read().split() if "=" in line)
    api("DELETE", f"/account/agent-api-keys/{saved['MAILSLURP_AGENT_KEY_ID']}")
    if saved.get("AGENT_INBOX_ID"):
        api("DELETE", f"/inboxes/{saved['AGENT_INBOX_ID']}")
    open(ENV_FILE, "w").close()
    print("Revoked the agent key." + (" Deleted the inbox." if saved.get("AGENT_INBOX_ID") else ""))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", default="my-agent")
    parser.add_argument("--phone", action="store_true", help="also give the agent an existing phone number")
    parser.add_argument("--role", default="AGENT_READ_ONLY")
    parser.add_argument("--delete", action="store_true", help="revoke the key and delete the inbox")
    args = parser.parse_args()
    delete() if args.delete else create(args.name, args.phone, args.role)
