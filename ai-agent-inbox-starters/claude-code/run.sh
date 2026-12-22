#!/usr/bin/env bash
# Run one Claude Code task headlessly with a MailSlurp inbox (and phone number) and a browser.
#   ./run.sh "Create an account on https://playground.mailslurp.com with ..."
#   AGENT_PROMPT_FILE=task.txt ./run.sh
# Needs MAILSLURP_AGENT_KEY (see ../setup) and a signed-in `claude` CLI.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
[ -f "$here/../.env.agent" ] && set -a && . "$here/../.env.agent" && set +a
: "${MAILSLURP_AGENT_KEY:?Run ../setup/create-agent-identity.mjs first, or export MAILSLURP_AGENT_KEY}"

if [ $# -gt 0 ]; then task="$1"; else task="$(cat "${AGENT_PROMPT_FILE:?Pass a task or set AGENT_PROMPT_FILE}")"; fi

# Only the two MCP servers: no shell, file or web tools. Tool calls to them are pre-approved, and
# anything else is refused instead of waiting for a person to answer a prompt.
exec claude -p "$task" \
  --mcp-config "$here/.mcp.json" \
  --strict-mcp-config \
  --tools "" \
  --allowedTools mcp__mailslurp mcp__playwright \
  --permission-prompts none \
  --no-session-persistence \
  ${CLAUDE_OUTPUT_FORMAT:+--output-format "$CLAUDE_OUTPUT_FORMAT"}
