import re

import mailslurp_client
from playwright.sync_api import Browser, Page, expect

from conftest import now
from messages import pick_link


# <gen>cookbook_py_magic_link
def test_magic_link_signs_in_once(page: Page, browser: Browser, base_url, api_client, inbox, wait_for_email):
    page.goto("/magic-link")
    page.get_by_label("Email").fill(inbox.email_address)
    since = now()
    page.get_by_role("button", name="Email me a link").click()
    expect(page.get_by_role("status")).to_contain_text("We sent a sign-in link")

    email = wait_for_email("Sign in to Northwind Tickets", since)
    links = mailslurp_client.EmailControllerApi(api_client).get_email_links(email_id=email.id).links
    link = pick_link(links, origin=base_url, path_pattern=r"/api/auth/magic-link/verify")

    page.goto(link)
    expect(page).to_have_url(re.compile(r"/account$"))
    expect(page.get_by_test_id("account-email")).to_have_text(inbox.email_address)

    other = browser.new_context()
    other_page = other.new_page()
    other_page.goto(link)
    expect(other_page).to_have_url(re.compile(r"/sign-in\?error=INVALID_TOKEN"))
    other.close()
# </gen>
