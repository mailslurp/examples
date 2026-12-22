"""Recipe: a real third-party sender. MailSlurp's Playground signs users up with Amazon Cognito, so the
confirmation email comes from AWS. The test confirms the account, signs in and deletes the user."""
import base64
import json
import urllib.request
import uuid
from urllib.parse import urlparse

from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC

from messages import extract_code
from northwind import now

PLAYGROUND = "https://playground.mailslurp.com"


def data_test(value: str):
    return (By.CSS_SELECTOR, f"[data-test='{value}']")


# <gen>selenium_py_playground
def test_confirm_a_cognito_sign_up_with_the_emailed_code(driver, wait, inbox, mail):
    password = f"Pg-{uuid.uuid4()}"
    driver.get(PLAYGROUND)
    wait.until(EC.element_to_be_clickable(data_test("sign-in-create-account-link"))).click()
    wait.until(EC.visibility_of_element_located((By.NAME, "email"))).send_keys(inbox.email_address)
    driver.find_element(By.NAME, "password").send_keys(password)
    since = now()
    driver.find_element(*data_test("sign-up-create-account-button")).click()

    # The single-page app swaps in the code form; the browser wait covers that, the API wait the email.
    code_field = data_test("confirm-sign-up-confirmation-code-input")
    wait.until(EC.visibility_of_element_located(code_field))
    email = mail.wait_for_email("confirm your email", since)
    driver.find_element(*code_field).send_keys(extract_code(email.body, "code is"))
    driver.find_element(*data_test("confirm-sign-up-confirm-button")).click()

    wait.until(EC.visibility_of_element_located(data_test("username-input"))).send_keys(inbox.email_address)
    driver.find_element(*data_test("sign-in-password-input")).send_keys(password)
    driver.find_element(*data_test("sign-in-sign-in-button")).click()
    wait.until(EC.visibility_of_element_located(data_test("greetings-nav")))

    delete_signed_in_user(driver)
# </gen>


def delete_signed_in_user(driver):
    """Cognito's DeleteUser call, with the access token the playground stored at sign-in."""
    token = driver.execute_script(
        "const k = Object.keys(localStorage).find(k => k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));"
        "return k ? localStorage.getItem(k) : null;"
    )
    assert token, "No signed-in playground session to delete"
    payload = token.split(".")[1]
    issuer = urlparse(json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))["iss"])
    request = urllib.request.Request(
        f"{issuer.scheme}://{issuer.netloc}/",
        data=json.dumps({"AccessToken": token}).encode(),
        headers={"content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser"},
    )
    with urllib.request.urlopen(request) as response:
        assert response.status == 200
