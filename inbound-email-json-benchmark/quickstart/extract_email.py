"""Wait for the next email in a MailSlurp inbox and extract invoice fields from it as JSON.

    MAILSLURP_API_KEY=... python3 quickstart/extract_email.py <inbox-id>

Standard library only. The schema says which fields to return and their types; the email body
and any PDF or CSV attachments are read together.
"""
import json
import os
import sys
import urllib.parse
import urllib.request

API = "https://api.mailslurp.com"
HEADERS = {"x-api-key": os.environ["MAILSLURP_API_KEY"], "content-type": "application/json"}


def call(method, path, body=None, **params):
    url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers=HEADERS, method=method)
    with urllib.request.urlopen(req, timeout=120) as res:
        return json.load(res)


inbox_id = sys.argv[1]
email = call("GET", "/waitForLatestEmail", inboxId=inbox_id, timeout=60000)

schema = {
    "type": "object",
    "properties": {
        "vendor_name": {"type": "string"},
        "invoice_number": {"type": "string"},
        "invoice_date": {"type": "string", "description": "YYYY-MM-DD"},
        "currency": {"type": "string", "description": "ISO 4217 code"},
        "total": {"type": "number", "description": "Total for this invoice only, not the account balance"},
    },
    "required": ["vendor_name", "invoice_number", "invoice_date", "currency", "total"],
}
result = call("POST", "/ai/structured-content/email", {
    "emailId": email["id"],
    "contentSelector": "BODY_ATTACHMENTS",
    "instructions": "Extract the invoice fields. Use null when a value is not stated.",
    "outputSchema": schema,
})
print(json.dumps(result, indent=2))
