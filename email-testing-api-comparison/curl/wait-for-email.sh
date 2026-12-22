#!/usr/bin/env bash
# The "wait for the email" call for MailSlurp and Mailpit, with curl and jq.
#   MAILSLURP_API_KEY=... ./wait-for-email.sh mailslurp
#   MAILPIT_URL=http://127.0.0.1:8025 MAILPIT_SMTP_PORT=1025 ./wait-for-email.sh mailpit
set -euo pipefail

case "${1:-}" in
  mailslurp)
    api=https://api.mailslurp.com
    key="x-api-key: $MAILSLURP_API_KEY"
    # A new inbox for this test, removed after 10 minutes if we don't delete it.
    inbox=$(curl -sf -X POST "$api/inboxes?expiresIn=600000" -H "$key")
    id=$(jq -r .id <<<"$inbox"); address=$(jq -r .emailAddress <<<"$inbox")
    sender=$(curl -sf -X POST "$api/inboxes?expiresIn=600000" -H "$key" | jq -r .id)
    curl -sf -X POST "$api/inboxes/$sender/confirm" -H "$key" -H 'content-type: application/json' \
      -d "{\"to\":[\"$address\"],\"subject\":\"Verify your email\",\"body\":\"Your verification code is 482913\"}" >/dev/null
    # Holds the request open until the email arrives (up to 60 seconds).
    email=$(curl -sf "$api/waitForLatestEmail?inboxId=$id&timeout=60000&unreadOnly=false" -H "$key")
    jq -r .body <<<"$email" | grep -oE 'code is [0-9]{6}'
    curl -sf -X DELETE "$api/inboxes/$id" -H "$key"
    curl -sf -X DELETE "$api/inboxes/$sender" -H "$key"
    ;;
  mailpit)
    api=${MAILPIT_URL:-http://127.0.0.1:8025}
    address="signup-$RANDOM$RANDOM@example.test"
    curl -sf --url "smtp://127.0.0.1:${MAILPIT_SMTP_PORT:-1025}" --mail-from tickets@northwind.test --mail-rcpt "$address" \
      --upload-file <(printf 'Subject: Verify your email\r\nTo: %s\r\n\r\nYour verification code is 482913\r\n' "$address")
    # No wait call: poll the search endpoint until the message shows up.
    for _ in $(seq 1 120); do
      id=$(curl -sf -G "$api/api/v1/search" --data-urlencode "query=to:\"$address\"" | jq -r '.messages[0].ID // empty')
      [ -n "$id" ] && break
      sleep 0.25
    done
    curl -sf "$api/api/v1/message/$id" | jq -r .Text | grep -oE 'code is [0-9]{6}'
    curl -sf -X DELETE -G "$api/api/v1/search" --data-urlencode "query=to:\"$address\"" >/dev/null
    ;;
  *) echo "usage: $0 mailslurp|mailpit" >&2; exit 2 ;;
esac
