"""Recipe: reset a password from the emailed link, then prove the old password and the link stop working."""
import mailslurp_client
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from messages import pick_link
from northwind import ACCOUNT, ALERT, HEADING, STATUS, new_password, now


# <gen>selenium_py_password_reset
def test_reset_the_password_from_the_emailed_link(app, driver, wait, api_client, inbox, mail, northwind_url):
    old_password = app.create_verified_account(mail, inbox.email_address, "Ada Lovelace")
    app.sign_out()

    app.open("/forgot-password")
    driver.find_element(By.ID, "email").send_keys(inbox.email_address)
    since = now()
    app.submit("Send reset link")
    wait.until(EC.text_to_be_present_in_element(STATUS, "we've emailed a link"))

    email = mail.wait_for_email("Reset your Northwind Tickets password", since)
    links = mailslurp_client.EmailControllerApi(api_client).get_email_links(email.id).links
    link = pick_link(links, northwind_url, r"^/api/auth/reset-password/[\w-]+$")

    new = new_password()
    driver.get(link)
    wait.until(EC.text_to_be_present_in_element(HEADING, "Choose a new password"))
    driver.find_element(By.ID, "password").send_keys(new)
    driver.find_element(By.ID, "confirm").send_keys(new)
    app.submit("Save new password")
    wait.until(EC.text_to_be_present_in_element(STATUS, "Your password has been changed."))

    app.sign_in(inbox.email_address, old_password)
    wait.until(EC.text_to_be_present_in_element(ALERT, "That email and password do not match an account."))
    app.sign_in(inbox.email_address, new)
    wait.until(EC.url_matches(ACCOUNT))

    driver.get(link)  # a reset link works once
    wait.until(EC.text_to_be_present_in_element(HEADING, "This reset link has expired"))
    assert app.text(ALERT) == "The link is invalid or has already been used."
# </gen>
