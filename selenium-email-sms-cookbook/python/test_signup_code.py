"""Recipe: sign up, read the emailed verification code and enter it."""
import mailslurp_client
import pytest
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from messages import extract_code
from northwind import ACCOUNT, ALERT, STATUS, new_password, now, by_test_id


# <gen>selenium_py_sign_up_code
@pytest.mark.parametrize("name", ["Ada Lovelace", "Grace Hopper", "Katherine Johnson"])
def test_sign_up_and_confirm_the_emailed_code(app, driver, wait, inbox, mail, name):
    since = app.sign_up(name, inbox.email_address, new_password())

    email = mail.wait_for_email("Verify your email", since)
    code = extract_code(email.body, "verification code is")

    app.submit_email_code(code)
    wait.until(EC.url_matches(ACCOUNT))
    assert app.text(by_test_id("account-email")) == inbox.email_address
    assert app.text((By.CSS_SELECTOR, "dd .status-on")) == "Verified"
# </gen>


# <gen>selenium_py_server_side_code
def test_mailslurp_extracts_the_same_code_when_told_its_length(app, api_client, inbox, mail):
    since = app.sign_up("Mary Jackson", inbox.email_address, new_password())
    email = mail.wait_for_email("Verify your email", since)

    # Server-side extraction: give it the length you expect, so "5 minutes" can't compete with the code.
    result = mailslurp_client.EmailControllerApi(api_client).get_email_codes(
        email.id, extract_codes_options=mailslurp_client.ExtractCodesOptions(min_length=6, max_length=6)
    )
    assert result.found
    assert result.code == extract_code(email.body, "verification code is")
# </gen>


def test_a_resent_code_replaces_the_first(app, driver, wait, inbox, mail):
    first = mail.wait_for_email("Verify your email", app.sign_up("Dorothy Vaughan", inbox.email_address, new_password()))

    resend_since = now()
    app.submit("Send a new code")
    wait.until(EC.text_to_be_present_in_element(STATUS, "We sent you a new code."))
    second = mail.wait_for_email("Verify your email", resend_since)  # a new `since` skips the first email
    assert second.id != first.id

    old_code = extract_code(first.body, "verification code is")
    new_code = extract_code(second.body, "verification code is")
    assert old_code != new_code
    app.submit_email_code(old_code)
    wait.until(EC.text_to_be_present_in_element(ALERT, "That code is incorrect"))
    driver.find_element(By.ID, "code").clear()
    app.submit_email_code(new_code)
    wait.until(EC.url_matches(ACCOUNT))
