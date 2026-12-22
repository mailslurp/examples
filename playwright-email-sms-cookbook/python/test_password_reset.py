import re

import mailslurp_client
from playwright.sync_api import Page, expect

from conftest import now
from messages import pick_link
from northwind import create_verified_account, new_password, sign_in, sign_out


# <gen>cookbook_py_password_reset
def test_reset_the_password_from_the_emailed_link(page: Page, base_url, api_client, inbox, wait_for_email):
    old_password = create_verified_account(page, inbox, wait_for_email)
    sign_out(page)

    page.goto("/forgot-password")
    page.get_by_label("Email").fill(inbox.email_address)
    since = now()
    page.get_by_role("button", name="Send reset link").click()

    email = wait_for_email("Reset your Northwind Tickets password", since)
    links = mailslurp_client.EmailControllerApi(api_client).get_email_links(email_id=email.id).links
    link = pick_link(links, origin=base_url, path_pattern=r"/api/auth/reset-password/[\w-]+")

    password = new_password()
    page.goto(link)
    page.get_by_label("New password", exact=True).fill(password)
    page.get_by_label("Confirm new password").fill(password)
    page.get_by_role("button", name="Save new password").click()
    expect(page.get_by_role("status")).to_contain_text("Your password has been changed")

    sign_in(page, inbox.email_address, old_password)
    expect(page.get_by_role("alert")).to_have_text("That email and password do not match an account.")
    sign_in(page, inbox.email_address, password)
    expect(page).to_have_url(re.compile(r"/account$"))
# </gen>
