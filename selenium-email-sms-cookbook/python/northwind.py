"""Page steps for the Northwind Tickets demo app. Swap these for your own app's locators."""
import uuid
from datetime import datetime, timezone

from selenium.common.exceptions import StaleElementReferenceException, WebDriverException
from selenium.webdriver.common.by import By
from selenium.webdriver.remote.webdriver import WebDriver
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from messages import extract_code

HEADING = (By.TAG_NAME, "h1")
STATUS = (By.CSS_SELECTOR, "[role=status]")
ALERT = (By.CSS_SELECTOR, "[role=alert]")
ACCOUNT = r"/account(\?.*)?$"  # the account page, with or without a notice such as ?notice=welcome


def by_test_id(value: str):
    return (By.CSS_SELECTOR, f"[data-testid='{value}']")


def button(text: str):
    return (By.XPATH, f"//button[normalize-space()='{text}']")


def new_password() -> str:
    return f"Nw-{uuid.uuid4()}"


def now() -> datetime:
    return datetime.now(timezone.utc)


class Northwind:
    def __init__(self, driver: WebDriver, wait: WebDriverWait, url: str):
        self.driver, self.wait, self.url = driver, wait, url

    def open(self, path: str):
        self.driver.get(self.url + path)

    # <gen>selenium_py_submit
    def submit(self, button_text: str):
        """Click a form button and wait until the browser has replaced the page. Every form here posts
        to the server, and a check that runs before the new page arrives can read the old one."""
        old_page = self.driver.find_element(By.TAG_NAME, "html")
        self.driver.find_element(*button(button_text)).click()

        def page_replaced(_):
            try:
                old_page.is_enabled()  # still the old page
                return False
            except StaleElementReferenceException:
                return True
            except WebDriverException as error:
                # Chrome sometimes reports an element from the previous page this way instead of as stale.
                if "does not belong to the document" in str(error.msg):
                    return True
                raise

        self.wait.until(page_replaced)
    # </gen>

    # <gen>selenium_py_sign_up_steps
    def sign_up(self, name: str, email: str, password: str) -> datetime:
        """Fill in the sign-up form and return the time of the click, so the email wait ignores anything older."""
        self.open("/sign-up")
        self.driver.find_element(By.ID, "name").send_keys(name)
        self.driver.find_element(By.ID, "email").send_keys(email)
        self.driver.find_element(By.ID, "password").send_keys(password)
        since = now()
        self.submit("Create account")
        self.wait.until(EC.text_to_be_present_in_element(HEADING, "Check your email"))
        return since

    def submit_email_code(self, code: str):
        self.driver.find_element(By.ID, "code").send_keys(code)
        self.submit("Verify email")
    # </gen>

    def create_verified_account(self, mail, email: str, name: str) -> str:
        password = new_password()
        since = self.sign_up(name, email, password)
        verification = mail.wait_for_email("Verify your email", since)
        self.submit_email_code(extract_code(verification.body, "verification code is"))
        self.wait.until(EC.url_matches(ACCOUNT))
        return password

    def sign_in(self, email: str, password: str):
        self.open("/sign-in")
        self.driver.find_element(By.ID, "email").send_keys(email)
        self.driver.find_element(By.ID, "password").send_keys(password)
        self.submit("Sign in")

    def sign_out(self):
        self.submit("Sign out")
        self.wait.until(EC.text_to_be_present_in_element(HEADING, "Sign in"))

    def text(self, locator) -> str:
        return self.driver.find_element(*locator).text
