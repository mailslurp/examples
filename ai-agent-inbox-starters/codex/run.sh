#!/usr/bin/env bash
# Run one Codex task headlessly with a MailSlurp inbox (and phone number) and a browser.
#   ./run.sh "Create an account on https://playground.mailslurp.com with ..."
#   AGENT_PROMPT_FILE=task.txt ./run.sh
# Needs MAILSLURP_AGENT_KEY (see ../setup) and a signed-in `codex` CLI. Nothing is written to
# ~/.codex/config.toml: the servers are passed with -c for this run only.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[ -f "$here/../.env.agent" ] && set -a && . "$here/../.env.agent" && set +a
: "${MAILSLURP_AGENT_KEY:?Run ../setup/create-agent-identity.mjs first, or export MAILSLURP_AGENT_KEY}"

if [ $# -gt 0 ]; then task="$1"; else task="$(cat "${AGENT_PROMPT_FILE:?Pass a task or set AGENT_PROMPT_FILE}")"; fi

# The server is called mailslurp_agent, not mailslurp: Codex keeps OAuth sign-ins per server name,
# so a name you once signed in with through OAuth would ignore this key header.
exec codex exec --skip-git-repo-check --ephemeral --sandbox read-only \
  -c 'mcp_servers.mailslurp_agent.url="https://api.mailslurp.com/mcp"' \
  -c 'mcp_servers.mailslurp_agent.env_http_headers={"x-api-key"="MAILSLURP_AGENT_KEY"}' \
  -c 'mcp_servers.mailslurp_agent.default_tools_approval_mode="approve"' \
  -c 'mcp_servers.playwright.command="npx"' \
  -c 'mcp_servers.playwright.args=["-y","@playwright/mcp@0.0.88","--headless","--isolated"]' \
  -c 'mcp_servers.playwright.default_tools_approval_mode="approve"' \
  -c 'mcp_servers.playwright.startup_timeout_sec=60' \
  -c 'web_search="disabled"' \
  --disable shell_tool \
  ${CODEX_JSON:+--json} \
  "$task"
