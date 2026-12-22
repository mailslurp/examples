"""Robot Framework keywords for MailSlurp: an inbox per test, email and SMS waits, verification
codes, links, attachments and virtual authenticators.

The API key never travels as a keyword argument. The library reads MAILSLURP_API_KEY from the
environment itself, or takes a Robot Framework ``Secret`` (RF 7.4+), so log.html and output.xml
show neither the key nor a variable that resolves to it.
"""
from __future__ import annotations

import base64
import csv
import io
import os
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mailslurp_client
from mailslurp_client.rest import ApiException
from pypdf import PdfReader
from robot.api import logger
from robot.api.deco import keyword, library
from robot.api.types import Secret
from robot.libraries.BuiltIn import BuiltIn


# <gen>rf_library_init
@library(scope="GLOBAL", auto_keywords=False)
class MailSlurpLibrary:
    """Keywords for testing email, SMS and authenticator flows with MailSlurp."""

    ROBOT_LISTENER_API_VERSION = 3
    _waits: list[tuple] = []  # shared by every instance in this process, written once per test
    _writer: "MailSlurpLibrary | None" = None

    def __init__(self, api_key: Secret | None = None, email_timeout: timedelta = timedelta(seconds=60)):
        """``api_key`` is optional: without it the library reads MAILSLURP_API_KEY from the
        environment. Pass a Secret, never a plain string, if you pass one at all."""
        self._api_key = api_key.value if api_key is not None else os.environ.get("MAILSLURP_API_KEY", "")
        configuration = mailslurp_client.Configuration()
        configuration.api_key["x-api-key"] = self._api_key
        # Leave configuration.debug off. It turns on http.client's debug output, which prints every
        # request header, x-api-key included, and Robot Framework copies a keyword's stdout into log.html.
        self._client = mailslurp_client.ApiClient(configuration)
        self.email_timeout = email_timeout
        self._test_inboxes: list = []
        self._devices: list[str] = []
        self.ROBOT_LIBRARY_LISTENER = self
        if MailSlurpLibrary._writer is None:
            MailSlurpLibrary._writer = self
# </gen>

    def _api(self, cls):
        if not self._api_key:
            raise AssertionError("No MailSlurp API key: set MAILSLURP_API_KEY (a repository secret in CI).")
        return cls(self._client)

    # ---- time -------------------------------------------------------------------------------

    # <gen>rf_note_the_time
    @keyword("Note The Time")
    def note_the_time(self) -> datetime:
        """The current time in UTC. Take it on the line before the click that sends a message,
        then pass it as ``since`` so the wait ignores anything that arrived earlier."""
        return datetime.now(timezone.utc)
    # </gen>

    # ---- inboxes ----------------------------------------------------------------------------

    # <gen>rf_inbox_per_test
    @keyword("Create Test Inbox")
    def create_test_inbox(self):
        """A new inbox for the current test. ``Delete Test Inboxes`` in the test teardown removes it;
        the 15-minute expiry is a backstop in case a run is killed before the teardown runs."""
        inbox = self._api(mailslurp_client.InboxControllerApi).create_inbox_with_options(
            mailslurp_client.CreateInboxDto(
                name=BuiltIn().get_variable_value("${TEST NAME}"),  # easy to find in the dashboard
                tags=["robot-framework-cookbook"],
                expires_in=15 * 60_000,
            )
        )
        self._test_inboxes.append(inbox)
        return inbox

    @keyword("Log Received Emails")
    def log_received_emails(self):
        """Log the time and subject of everything this test's inboxes received. Call it from the
        teardown with ``Run Keyword If Test Failed``: it tells "nothing arrived" apart from
        "something else arrived"."""
        inboxes = self._api(mailslurp_client.InboxControllerApi)
        for inbox in self._test_inboxes:
            emails = inboxes.get_emails(inbox_id=inbox.id)
            lines = [f"{email.created_at:%H:%M:%S}  {email.subject}" for email in emails] or ["(no emails)"]
            logger.info(f"The test inbox received {len(emails)} email(s):\n" + "\n".join(lines))

    @keyword("Delete Test Inboxes")
    def delete_test_inboxes(self):
        """Delete every inbox this test created, passed or failed."""
        inboxes = self._api(mailslurp_client.InboxControllerApi)
        while self._test_inboxes:
            inboxes.delete_inbox(self._test_inboxes.pop().id)
    # </gen>

    # ---- emails -----------------------------------------------------------------------------

    # <gen>rf_wait_for_email
    @keyword("Wait For Email Matching")
    def wait_for_email_matching(self, inbox, subject: str, since: datetime, timeout: timedelta | None = None, label: str | None = None):
        """The first unread email to ``inbox`` received after ``since`` whose subject contains
        ``subject``. MailSlurp holds the request open until it arrives: no sleep, no polling loop."""
        timeout = timeout or self.email_timeout
        started = time.monotonic()
        try:
            email = self._api(mailslurp_client.WaitForControllerApi).wait_for_matching_first_email(
                inbox_id=inbox.id,
                since=since,
                unread_only=True,
                timeout=int(timeout.total_seconds() * 1000),
                match_options=mailslurp_client.MatchOptions(
                    matches=[mailslurp_client.MatchOption(field="SUBJECT", should="CONTAIN", value=subject)]
                ),
            )
        except ApiException as error:
            if error.status != 408:  # 408: nothing matching arrived in time
                raise
            raise AssertionError(f'No email with "{subject}" in the subject reached the test inbox within {timeout.total_seconds():g} s') from None
        if inbox.email_address not in email.to:
            raise AssertionError(f"The email was not addressed to the test inbox: {email.to}")
        self._record("email", label or subject, "api-wait", time.monotonic() - started, email.created_at - since)
        return email
    # </gen>

    # <gen>rf_find_unread_email
    @keyword("Find Unread Email")
    def find_unread_email(self, inbox, subject: str, since: datetime):
        """Look once: the unread email received after ``since`` whose subject contains ``subject``,
        or fail. Made for ``Wait Until Keyword Succeeds``, which retries it at your interval."""
        previews = self._api(mailslurp_client.InboxControllerApi).get_emails(inbox_id=inbox.id, since=since)
        match = next((p for p in previews if subject in (p.subject or "") and not p.read), None)
        if match is None:
            raise AssertionError(f'No unread email with "{subject}" in the subject yet')
        return self._api(mailslurp_client.EmailControllerApi).get_email(match.id)  # marks it read
    # </gen>

    @keyword("Record Email Wait")
    def record_email_wait(self, email, since: datetime, started: datetime, strategy: str, label: str | None = None):
        """Add a wait measured in the test data (for example around Wait Until Keyword Succeeds)
        to the timings file."""
        waited = (datetime.now(timezone.utc) - started).total_seconds()
        self._record("email", label or email.subject, strategy, waited, email.created_at - since)

    # <gen>rf_get_verification_code
    @keyword("Get Verification Code")
    def get_verification_code(self, email, length: int = 6) -> str:
        """MailSlurp's server-side code extraction. Give it the exact length you expect, so other
        numbers in the email (an expiry time, an order number, a postcode) are not candidates."""
        result = self._api(mailslurp_client.EmailControllerApi).get_email_codes(
            email.id, extract_codes_options=mailslurp_client.ExtractCodesOptions(min_length=length, max_length=length)
        )
        if not result.found or not result.code:
            raise AssertionError(f"No {length}-digit code found in the email")
        return result.code
    # </gen>

    # <gen>rf_get_email_links
    @keyword("Get Email Links")
    def get_email_links(self, email) -> list[str]:
        """Every link in the email, each once. A button and its plain-text copy are the same URL."""
        links = self._api(mailslurp_client.EmailControllerApi).get_email_links(email.id).links or []
        return list(dict.fromkeys(links))
    # </gen>

    # <gen>rf_read_pdf_attachment
    @keyword("Read PDF Attachment")
    def read_pdf_attachment(self, email, index: int = 0) -> dict:
        """Download one attachment and open it as a PDF. Returns its name, content type, title,
        page count and text, for assertions in the test."""
        emails = self._api(mailslurp_client.EmailControllerApi)
        attachment_id = email.attachments[index]
        meta = emails.get_attachment_meta_data(email.id, attachment_id)
        content = base64.b64decode(emails.download_attachment_base64(email.id, attachment_id).base64_file_contents)
        pdf = PdfReader(io.BytesIO(content))
        return {
            "name": meta.name,
            "content_type": meta.content_type,
            "title": pdf.metadata.title if pdf.metadata else None,
            "pages": len(pdf.pages),
            "text": "\n".join(page.extract_text() or "" for page in pdf.pages),
        }
    # </gen>

    # ---- SMS on a real number ----------------------------------------------------------------

    @keyword("Get Test Phone Number")
    def get_test_phone_number(self, country: str = "US", phone_id: str | None = None):
        """A phone number in this account: ``phone_id`` if given, else the first number in ``country``."""
        phones = self._api(mailslurp_client.PhoneControllerApi)
        if phone_id:
            return phones.get_phone_number(phone_id)
        page = phones.get_phone_numbers(phone_country=country)
        if not page.content:
            raise AssertionError(f"This test needs a {country} phone number in the MailSlurp account.")
        return phones.get_phone_number(page.content[0].id)

    # <gen>rf_wait_for_sms
    @keyword("Wait For SMS Matching")
    def wait_for_sms_matching(self, phone, contains: str, since: datetime, timeout: timedelta = timedelta(seconds=60), label: str = "real sms code"):
        """The first text to ``phone`` received after ``since`` whose body contains ``contains``."""
        started = time.monotonic()
        try:
            texts = self._api(mailslurp_client.WaitForControllerApi).wait_for_sms(
                mailslurp_client.WaitForSmsConditions(
                    phone_number_id=phone.id,
                    since=since,
                    count=1,
                    timeout=int(timeout.total_seconds() * 1000),
                    matches=[mailslurp_client.SmsMatchOption(field="BODY", should="CONTAIN", value=contains)],
                )
            )
        except ApiException as error:
            if error.status != 408:
                raise
            raise AssertionError(f'No text containing "{contains}" reached the number within {timeout.total_seconds():g} s') from None
        self._record("sms", label, "api-wait", time.monotonic() - started, texts[0].created_at - since)
        return texts[0]
    # </gen>

    # ---- authenticator codes -----------------------------------------------------------------

    # <gen>rf_totp
    @keyword("Create Virtual Authenticator")
    def create_virtual_authenticator(self, otpauth_url: str) -> str:
        """A MailSlurp TOTP device from the otpauth:// link an enrolment page shows. Returns its ID;
        ``Delete Virtual Authenticators`` removes it."""
        device = self._api(mailslurp_client.MFAControllerApi).create_totp_device_for_otp_auth_url(
            mailslurp_client.CreateTotpDeviceOtpAuthUrlOptions(otp_auth_url=otpauth_url)
        )
        self._devices.append(device.id)
        return device.id

    @keyword("Get TOTP Code")
    def get_totp_code(self, device_id: str, previous: str | None = None) -> str:
        """A code with at least 10 seconds left, so it can't expire while the test types it. Many
        servers accept each code once per 30-second step, so if the device would return
        ``previous`` again, wait for the next step."""
        mfa = self._api(mailslurp_client.MFAControllerApi)
        started = time.monotonic()
        result = mfa.get_totp_device_code(device_id, min_seconds_until_expire=10)
        if previous and result.code == previous and result.expires_at:
            time.sleep(max(0.0, (result.expires_at - datetime.now(timezone.utc)).total_seconds()) + 0.5)
            result = mfa.get_totp_device_code(device_id, min_seconds_until_expire=10)
        if previous:
            self._record("totp", "next totp step", "api-wait", time.monotonic() - started, None)
        return result.code

    @keyword("Delete Virtual Authenticators")
    def delete_virtual_authenticators(self):
        mfa = self._api(mailslurp_client.MFAControllerApi)
        while self._devices:
            mfa.delete_totp_device(self._devices.pop())
    # </gen>

    # ---- timings (written only when TIMINGS_FILE is set) --------------------------------------

    @keyword("Record Outbox Wait")
    def record_outbox_wait(self, label: str, wait_ms: int, delivery_ms: int):
        """Used by NorthwindApp's SMS outbox keyword, so all waits land in one file."""
        self._waits.append(("sms", label, "outbox", int(wait_ms), int(delivery_ms)))

    def _record(self, kind: str, label: str, strategy: str, waited_s: float, delivery: timedelta | None):
        wait_ms = round(waited_s * 1000)
        delivery_ms = None if delivery is None else round(delivery.total_seconds() * 1000)
        self._waits.append((kind, label, strategy, wait_ms, delivery_ms))
        if delivery_ms is not None:
            logger.info(f"Received {delivery_ms / 1000:.1f} s after the action; the wait returned after {wait_ms / 1000:.1f} s")

    HEADER = ["run", "suite", "test", "status", "test_ms", "wait_kind", "wait_label", "strategy", "wait_ms", "delivery_ms"]

    def end_test(self, data, result):
        """Listener: one CSV row per wait in the test (one empty row for a test without waits)."""
        if MailSlurpLibrary._writer is not self:
            return
        waits, MailSlurpLibrary._waits[:] = list(MailSlurpLibrary._waits), []
        target = os.environ.get("TIMINGS_FILE")
        if not target:
            return
        base = [os.environ.get("TIMINGS_RUN", "local"), result.parent.name, result.name, result.status.lower(),
                round(result.elapsed_time.total_seconds() * 1000)]
        rows = [base + list(w) for w in waits] or [base + ["", "", "", "", ""]]
        path = Path(target)
        path.parent.mkdir(parents=True, exist_ok=True)
        new = not path.exists()
        with open(path, "a", newline="") as handle:  # short appends, so parallel processes can share the file
            writer = csv.writer(handle)
            if new:
                writer.writerow(self.HEADER)
            writer.writerows(rows)
