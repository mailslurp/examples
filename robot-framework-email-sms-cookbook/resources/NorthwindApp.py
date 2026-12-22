"""Starts and stops the Northwind Tickets demo app (../../auth-test-app) and reads texts from its
test-only SMS outbox.

``tests/__init__.robot`` calls ``Start Northwind Tickets`` once per run through PabotLib's
``Run Setup Only Once``, so a Pabot run with four processes still has one app, one sender inbox
and one outbox. The details the other processes need are shared with PabotLib's parallel values.
"""
from __future__ import annotations

import json
import os
import secrets
import signal
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import mailslurp_client
from robot.api import logger
from robot.api.deco import keyword, library
from robot.libraries.BuiltIn import BuiltIn

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = Path(os.environ.get("APP_DIR", ROOT.parent / "auth-test-app"))
SHARED_KEY = "northwind-tickets"


@library(scope="GLOBAL", auto_keywords=False)
class NorthwindApp:
    def __init__(self, url: str | None = None):
        self.url = (url or os.environ.get("APP_URL") or "http://localhost:4350").rstrip("/")
        self._process: subprocess.Popen | None = None
        self._state: dict | None = None

    # <gen>rf_start_app
    @keyword("Start Northwind Tickets")
    def start_northwind_tickets(self):
        """Create the inbox the app sends from, start the app with it and wait for its health check."""
        if self._healthy():
            raise AssertionError(f"Something is already listening on {self.url}. Stop it, or set APP_URL to another port.")
        mailslurp = self._mailslurp()
        sender = mailslurp.create_inbox_with_options(mailslurp_client.CreateInboxDto(
            name="Northwind Tickets",
            description="Sender inbox for one Robot Framework cookbook run",
            expires_in=60 * 60_000,  # a backstop in case the run is killed before the teardown
        ))
        token = secrets.token_hex(16)  # opens the app's test-only outbox; never logged
        env = {
            **os.environ,
            "PORT": str(urllib.parse.urlparse(self.url).port),
            "APP_URL": self.url,
            "MAIL_TRANSPORT": "mailslurp",
            "MAIL_SENDER_INBOX_ID": sender.id,
            "SMS_TRANSPORT": "memory",
            "TEST_OUTBOX_TOKEN": token,
        }
        (ROOT / "output").mkdir(exist_ok=True)
        with open(ROOT / "output" / "northwind-app.log", "w") as log:
            self._process = subprocess.Popen(["node", "server.js"], cwd=APP_DIR, env=env, stdout=log, stderr=subprocess.STDOUT)
        self._state = {"pid": self._process.pid, "sender_inbox_id": sender.id, "token": token}
        self._share(self._state)
        deadline = time.monotonic() + 30
        while not self._healthy():
            if self._process.poll() is not None or time.monotonic() > deadline:
                self.stop_northwind_tickets()
                raise AssertionError("Northwind Tickets did not start; see output/northwind-app.log")
            time.sleep(0.2)
        logger.info(f"Northwind Tickets is running at {self.url}")

    @keyword("Stop Northwind Tickets")
    def stop_northwind_tickets(self):
        """Stop the app with SIGTERM, so it shuts down cleanly, then delete the sender inbox."""
        try:
            state = self._shared_state()
        except AssertionError:
            return  # never started
        if self._process is not None:  # this process started it
            self._process.send_signal(signal.SIGTERM)
            try:
                self._process.wait(timeout=15)
            except subprocess.TimeoutExpired:
                logger.warn("Northwind Tickets did not exit within 15 s of SIGTERM")
        else:  # started by another Pabot process, which may have finished already
            try:
                os.kill(state["pid"], signal.SIGTERM)
            except ProcessLookupError:
                pass
            deadline = time.monotonic() + 15
            while self._healthy() and time.monotonic() < deadline:
                time.sleep(0.2)
        self._mailslurp().delete_inbox(state["sender_inbox_id"])
        self._share({})
        self._state = None
    # </gen>

    # <gen>rf_wait_for_text
    @keyword("Wait For Text In Test Outbox")
    def wait_for_text_in_test_outbox(self, to: str, since: datetime, timeout: timedelta = timedelta(seconds=60), label: str = "sms code") -> dict:
        """The latest text the app sent to ``to`` after ``since``, from its memory SMS transport.
        Lists the outbox every 250 ms: no provider is involved, so the text is there at once."""
        token = self._shared_state()["token"]
        query = urllib.parse.urlencode({"channel": "sms", "to": to, "since": since.isoformat().replace("+00:00", "Z")})
        request = urllib.request.Request(f"{self.url}/__test/outbox?{query}", headers={"authorization": f"Bearer {token}"})
        started = time.monotonic()
        while True:
            with urllib.request.urlopen(request, timeout=5) as response:
                texts = json.load(response)
            if texts:
                text = texts[-1]
                break
            if time.monotonic() - started > timeout.total_seconds():
                raise AssertionError(f"No text to {to} within {timeout.total_seconds():g} s")
            time.sleep(0.25)
        sent_at = datetime.fromisoformat(text["sentAt"].replace("Z", "+00:00"))
        BuiltIn().get_library_instance("MailSlurpLibrary").record_outbox_wait(
            label, round((time.monotonic() - started) * 1000), round((sent_at - since).total_seconds() * 1000)
        )
        return text
    # </gen>

    # ---- helpers --------------------------------------------------------------------------------

    def _healthy(self) -> bool:
        try:
            with urllib.request.urlopen(f"{self.url}/healthz", timeout=1) as response:
                return response.status == 200
        except (urllib.error.URLError, OSError):
            return False

    def _mailslurp(self):
        configuration = mailslurp_client.Configuration()
        configuration.api_key["x-api-key"] = os.environ.get("MAILSLURP_API_KEY", "")
        return mailslurp_client.InboxControllerApi(mailslurp_client.ApiClient(configuration))

    # <gen>rf_pabot_share
    def _pabot(self):
        """PabotLib when this run is under Pabot (it sets ${PABOTLIBURI}), else None."""
        if BuiltIn().get_variable_value("${PABOTLIBURI}") is None:
            return None
        return BuiltIn().get_library_instance("pabot.PabotLib")

    def _share(self, state: dict):
        # Called from Python rather than as a keyword, so the token isn't written into log.html.
        if pabot := self._pabot():
            pabot.set_parallel_value_for_key(SHARED_KEY, json.dumps(state))

    def _shared_state(self) -> dict:
        if self._state is None and (pabot := self._pabot()):
            value = pabot.get_parallel_value_for_key(SHARED_KEY)
            self._state = json.loads(value) if value else None
        if not self._state:
            raise AssertionError("Northwind Tickets is not running. Run the tests/ folder, so __init__.robot starts it.")
        return self._state
    # </gen>
