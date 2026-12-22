"""Recipe: enrol an authenticator app, then sign in with a code from a MailSlurp virtual authenticator."""
import time
from datetime import datetime, timezone

import mailslurp_client
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from northwind import ACCOUNT, HEADING, by_test_id


# <gen>selenium_py_totp_fresh_code
def fresh_totp_code(mfa, device_id: str, previous: str | None = None) -> str:
    """A code with at least 10 seconds left, and never the code just used: many servers accept each once."""
    result = mfa.get_totp_device_code(id=device_id, min_seconds_until_expire=10)
    if previous and result.code == previous and result.expires_at:
        time.sleep(max(0.0, (result.expires_at - datetime.now(timezone.utc)).total_seconds()) + 0.5)
        result = mfa.get_totp_device_code(id=device_id, min_seconds_until_expire=10)
    return result.code
# </gen>


# <gen>selenium_py_totp
def test_enrol_an_authenticator_and_sign_in_with_totp(app, driver, wait, api_client, inbox, mail, timings):
    password = app.create_verified_account(mail, inbox.email_address, "Katherine Johnson")

    app.open("/account/two-factor")
    driver.find_element(By.ID, "password").send_keys(password)
    app.submit("Continue")
    # The enrolment page shows a QR code and the same otpauth:// link as text.
    otp_auth_url = wait.until(lambda d: d.find_element(By.ID, "totp-uri").get_property("value"))
    assert otp_auth_url.startswith("otpauth://totp/")

    mfa = mailslurp_client.MFAControllerApi(api_client)
    device = mfa.create_totp_device_for_otp_auth_url(mailslurp_client.CreateTotpDeviceOtpAuthUrlOptions(otp_auth_url=otp_auth_url))
    try:
        enrol_code = fresh_totp_code(mfa, device.id)
        driver.find_element(By.ID, "code").send_keys(enrol_code)
        app.submit("Turn on two-factor")
        wait.until(EC.text_to_be_present_in_element(by_test_id("two-factor-status"), "On"))

        app.sign_out()
        app.sign_in(inbox.email_address, password)
        wait.until(EC.text_to_be_present_in_element(HEADING, "Two-factor authentication"))

        started = time.monotonic()
        sign_in_code = fresh_totp_code(mfa, device.id, previous=enrol_code)
        timings.record("totp", "next totp step", round((time.monotonic() - started) * 1000))
        driver.find_element(By.ID, "code").send_keys(sign_in_code)
        app.submit("Verify")
        wait.until(EC.url_matches(ACCOUNT))
    finally:
        mfa.delete_totp_device(id=device.id)
# </gen>
