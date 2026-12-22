"""A real third-party sender: Amazon Cognito emails the code for MailSlurp's Playground."""
import uuid

from playwright.sync_api import Page, expect

from conftest import now
from messages import extract_code

PLAYGROUND = "https://playground.mailslurp.com"


# <gen>cookbook_py_playground
def test_confirm_a_cognito_sign_up_with_the_emailed_code(page: Page, inbox, wait_for_email):
    password = f"Pg-{uuid.uuid4()}"
    page.goto(PLAYGROUND)
    page.locator('[data-test="sign-in-create-account-link"]').click()
    page.locator("input[name=email]").fill(inbox.email_address)
    page.locator("input[name=password]").fill(password)
    since = now()
    page.locator('[data-test="sign-up-create-account-button"]').click()
    code_field = page.locator('[data-test="confirm-sign-up-confirmation-code-input"]')
    expect(code_field).to_be_visible()

    email = wait_for_email("confirm your email", since)
    code_field.fill(extract_code(email.body, label="code is"))
    page.locator('[data-test="confirm-sign-up-confirm-button"]').click()

    page.locator('[data-test="username-input"]').fill(inbox.email_address)
    page.locator('[data-test="sign-in-password-input"]').fill(password)
    page.locator('[data-test="sign-in-sign-in-button"]').click()
    expect(page.locator('[data-test="greetings-nav"]')).to_be_visible()
    delete_signed_in_user(page)
# </gen>


def delete_signed_in_user(page: Page):
    """Cognito DeleteUser with the access token the playground stored at sign-in."""
    import base64
    import json

    token = page.evaluate(
        """() => { const k = Object.keys(localStorage).find(k => k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));
                   return k ? localStorage.getItem(k) : null; }"""
    )
    assert token, "No signed-in playground session to delete"
    payload = token.split(".")[1]
    issuer = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["iss"]
    region_origin = "/".join(issuer.split("/")[:3])
    response = page.request.post(
        f"{region_origin}/",
        headers={"content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser"},
        data=json.dumps({"AccessToken": token}),
    )
    assert response.ok, response.text()
