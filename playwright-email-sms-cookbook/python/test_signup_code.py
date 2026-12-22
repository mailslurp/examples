from playwright.sync_api import Page, expect

from messages import extract_code
from northwind import new_password, sign_up, submit_email_code


# <gen>cookbook_py_signup_code
def test_sign_up_and_confirm_the_emailed_code(page: Page, inbox, wait_for_email):
    since = sign_up(page, "Grace Hopper", inbox.email_address, new_password())

    email = wait_for_email("Verify your email", since)
    code = extract_code(email.body, label="verification code is")

    submit_email_code(page, code)
    expect(page.get_by_test_id("account-email")).to_have_text(inbox.email_address)
    expect(page.get_by_text("Verified", exact=True)).to_be_visible()
# </gen>
