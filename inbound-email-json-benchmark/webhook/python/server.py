"""Receives MailSlurp webhooks and turns each new email into JSON. Standard library only.

    MAILSLURP_API_KEY=... AI_TRANSFORM_ID=... PORT=8080 python3 webhook/python/server.py

Two webhook events are handled:
    NEW_EMAIL                 -> call AI extraction for the email, then save the JSON
    NEW_AI_TRANSFORM_RESULT   -> the inbox already ran extraction; save the JSON it sent
Results are appended to results.jsonl next to this file.
"""
import json
import os
import pathlib
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

API = "https://api.mailslurp.com"
KEY = os.environ["MAILSLURP_API_KEY"]
TRANSFORM_ID = os.environ.get("AI_TRANSFORM_ID")
OUT = pathlib.Path(__file__).with_name("results.jsonl")
seen = set()  # x-message-id values already handled (MailSlurp retries until it gets a 2xx)


def api(path, body):
    req = urllib.request.Request(
        API + path,
        data=json.dumps(body).encode(),
        headers={"x-api-key": KEY, "content-type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as res:
        return json.load(res)


def handle(headers, payload):
    # Ask MailSlurp whether the signature belongs to this message before trusting it.
    check = api("/webhooks/verify", {"messageId": headers["x-message-id"], "signature": headers["x-signature"]})
    if not check["isValid"]:
        raise ValueError("invalid signature")

    event = payload.get("eventName")
    if event == "NEW_AI_TRANSFORM_RESULT":
        data = json.loads(payload["result"])
    elif event == "NEW_EMAIL":
        res = api("/ai/transformer/invoke", {
            "aiTransformId": TRANSFORM_ID,
            "entityType": "EMAIL",
            "entityId": payload["emailId"],
            "contentSelector": "BODY_ATTACHMENTS",  # body text plus attachment text (PDF, CSV)
        })
        data = res["result"]
    else:
        return
    with OUT.open("a") as f:
        f.write(json.dumps({"event": event, "emailId": payload.get("emailId") or payload.get("entityId"), "subject": payload.get("subject"), "json": data}) + "\n")
    print(event, json.dumps(data), flush=True)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("content-length", 0)))
        message_id = self.headers.get("x-message-id")
        if message_id in seen:
            self.send_response(200)
            self.end_headers()
            return
        try:
            handle({k.lower(): v for k, v in self.headers.items()}, json.loads(body))
            seen.add(message_id)
            self.send_response(200)
        except Exception as err:  # a non-2xx response makes MailSlurp retry later
            print("error:", err, flush=True)
            self.send_response(500)
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8080"))
    print(f"listening on {port}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()
