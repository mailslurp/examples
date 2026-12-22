import json
import random
import re
import time
import urllib.parse
import urllib.request

from playwright.sync_api import Page, expect

from conftest import APP_URL, OUTBOX_TOKEN, now
from messages import extract_code


def wait_for_sms(number: str, since, timeout_s: float = 30):
    """Poll the demo app's test-only outbox (memory SMS transport) for the next text to `number`."""
    query = urllib.parse.urlencode({"channel": "sms", "to": number, "since": since.isoformat(timespec="milliseconds").replace("+00:00", "Z")})
    request = urllib.request.Request(f"{APP_URL}/__test/outbox?{query}", headers={"Authorization": f"Bearer {OUTBOX_TOKEN}"})
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        texts = json.load(urllib.request.urlopen(request))
        if texts:
            return texts[-1]
        time.sleep(0.25)
    raise AssertionError(f"No text to {number} within {timeout_s} s")


# <gen>cookbook_py_sms_code
def test_sign_in_with_the_latest_texted_code(page: Page, base_url):
    number = f"+1{random.randint(201, 900)}55501{random.randint(0, 99):02d}"  # fictional range
    page.goto("/sign-in/phone")
    page.get_by_label("Mobile number").fill(number)
    since = now()
    page.get_by_role("button", name="Text me a code").click()
    first = wait_for_sms(number, since)

    since = now()
    page.get_by_role("button", name="Send a new code").click()
    latest = wait_for_sms(number, since)
    old_code, new_code = extract_code(first["body"], label="code is"), extract_code(latest["body"], label="code is")
    assert old_code != new_code

    page.get_by_label("Code").fill(old_code)
    page.get_by_role("button", name="Verify and sign in").click()
    expect(page.get_by_role("alert")).to_contain_text("That code is incorrect")

    page.get_by_label("Code").fill(new_code)
    page.get_by_role("button", name="Verify and sign in").click()
    expect(page).to_have_url(re.compile(r"/account$"))
    expect(page.get_by_test_id("account-phone")).to_have_text(number)
# </gen>
