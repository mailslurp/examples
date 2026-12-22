import re
import time
from datetime import datetime

import mailslurp_client
from playwright.sync_api import Page, expect

from northwind import create_verified_account, sign_in, sign_out


# <gen>cookbook_py_totp
def fresh_totp_code(mfa, device_id: str, previous: str | None = None) -> str:
    """A code with at least 10 seconds left; wait for the next 30-second step rather than reuse one."""
    result = mfa.get_totp_device_code(id=device_id, min_seconds_until_expire=10)
    if previous and result.code == previous and result.expires_at:
        expires = result.expires_at if isinstance(result.expires_at, datetime) else datetime.fromisoformat(str(result.expires_at))
        time.sleep(max(0, expires.timestamp() - time.time()) + 0.5)
        result = mfa.get_totp_device_code(id=device_id, min_seconds_until_expire=10)
    return result.code


def test_enrol_an_authenticator_and_sign_in_with_totp(page: Page, api_client, inbox, wait_for_email):
    password = create_verified_account(page, inbox, wait_for_email)
    page.goto("/account/two-factor")
    page.get_by_label("Confirm your password").fill(password)
    page.get_by_role("button", name="Continue").click()
    otp_auth_url = page.get_by_test_id("totp-uri").input_value()

    mfa = mailslurp_client.MFAControllerApi(api_client)
    device = mfa.create_totp_device_for_otp_auth_url(
        mailslurp_client.CreateTotpDeviceOtpAuthUrlOptions(otp_auth_url=otp_auth_url)
    )
    try:
        enrol_code = fresh_totp_code(mfa, device.id)
        page.get_by_label("Code from your app").fill(enrol_code)
        page.get_by_role("button", name="Turn on two-factor").click()
        expect(page.get_by_test_id("two-factor-status")).to_have_text("On")

        sign_out(page)
        sign_in(page, inbox.email_address, password)
        page.get_by_label("Authentication code").fill(fresh_totp_code(mfa, device.id, previous=enrol_code))
        page.get_by_role("button", name="Verify").click()
        expect(page).to_have_url(re.compile(r"/account$"))
    finally:
        mfa.delete_totp_device(id=device.id)
# </gen>
