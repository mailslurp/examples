"""Page steps for the Northwind Tickets demo app."""
import re
import uuid

from playwright.sync_api import Page, expect

from conftest import now
from messages import extract_code


def new_password() -> str:
    return f"Nw-{uuid.uuid4()}"


# <gen>cookbook_py_sign_up
def sign_up(page: Page, name: str, email: str, password: str):
    page.goto("/sign-up")
    page.get_by_label("Full name").fill(name)
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password").fill(password)
    since = now()  # only count emails sent after this click
    page.get_by_role("button", name="Create account").click()
    expect(page.get_by_role("heading", name="Check your email")).to_be_visible()
    return since
# </gen>


def submit_email_code(page: Page, code: str):
    page.get_by_label("Verification code").fill(code)
    page.get_by_role("button", name="Verify email").click()


def create_verified_account(page: Page, inbox, wait_for_email, name="Ada Lovelace") -> str:
    password = new_password()
    since = sign_up(page, name, inbox.email_address, password)
    email = wait_for_email("Verify your email", since)
    submit_email_code(page, extract_code(email.body, label="verification code is"))
    expect(page).to_have_url(re.compile(r"/account"))
    return password


def sign_in(page: Page, email: str, password: str):
    page.goto("/sign-in")
    page.get_by_label("Email").fill(email)
    page.get_by_label("Password").fill(password)
    page.get_by_role("button", name="Sign in").click()


def sign_out(page: Page):
    page.get_by_role("button", name="Sign out").click()
    expect(page.get_by_role("heading", name="Sign in")).to_be_visible()
