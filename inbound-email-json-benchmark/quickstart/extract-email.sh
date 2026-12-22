#!/usr/bin/env bash
# Extract invoice fields from a received email with one API call.
#   MAILSLURP_API_KEY=... ./quickstart/extract-email.sh <email-id>
set -euo pipefail
curl -sS -X POST "https://api.mailslurp.com/ai/structured-content/email" \
  -H "x-api-key: ${MAILSLURP_API_KEY}" \
  -H "content-type: application/json" \
  -d @- <<JSON
{
  "emailId": "$1",
  "contentSelector": "BODY_ATTACHMENTS",
  "instructions": "Extract the invoice fields. Use null when a value is not stated.",
  "outputSchema": {
    "type": "object",
    "properties": {
      "vendor_name": { "type": "string" },
      "invoice_number": { "type": "string" },
      "invoice_date": { "type": "string", "description": "YYYY-MM-DD" },
      "currency": { "type": "string", "description": "ISO 4217 code" },
      "total": { "type": "number", "description": "Total for this invoice only, not the account balance" }
    },
    "required": ["vendor_name", "invoice_number", "invoice_date", "currency", "total"]
  }
}
JSON
