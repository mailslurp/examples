"""Recipe: request a magic link, check where it points, then open it."""
from urllib.parse import parse_qs, urlparse

import mailslurp_client
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from messages import pick_link
from northwind import ACCOUNT, ALERT, STATUS, now, by_test_id


# <gen>selenium_py_magic_link
def test_a_magic_link_signs_in_once(app, driver, wait, api_client, inbox, mail, northwind_url):
    app.open("/magic-link")
    driver.find_element(By.ID, "email").send_keys(inbox.email_address)
    since = now()
    app.submit("Email me a link")
    wait.until(EC.text_to_be_present_in_element(STATUS, "We sent a sign-in link"))

    email = mail.wait_for_email("Sign in to Northwind Tickets", since)
    links = mailslurp_client.EmailControllerApi(api_client).get_email_links(email.id).links
    # The email also links to the home page and the help centre. Take only the verify link, and
    # refuse it if it points at another host before driver.get() opens it.
    link = pick_link(links, northwind_url, r"/api/auth/magic-link/verify")
    assert parse_qs(urlparse(link).query)["callbackURL"] == ["/account"]

    driver.get(link)
    wait.until(EC.url_matches(ACCOUNT))
    assert app.text(by_test_id("account-email")) == inbox.email_address

    # The same link must not sign in again: drop the session and open it a second time.
    driver.delete_all_cookies()
    driver.get(link)
    wait.until(EC.url_contains("/sign-in?error=INVALID_TOKEN"))
    assert app.text(ALERT) == "That sign-in link is invalid or has expired."
# </gen>
