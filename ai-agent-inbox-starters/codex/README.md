# Codex with its own inbox and phone number

`run.sh` runs one task with `codex exec`, connected to MailSlurp's MCP server (the agent's inbox and
phone number) and Playwright MCP (a headless browser). The servers are passed with `-c` for that
run only, so your `~/.codex/config.toml` is not changed. The shell tool is turned off, so the agent
works only through the browser and MailSlurp.

```sh
cd .. && node setup/create-agent-identity.mjs --name codex-tester && cd codex
./run.sh "Sign up on https://playground.mailslurp.com with the agent's email address ..."
CODEX_JSON=1 ./run.sh "..."     # JSONL events, including each MCP tool call
```

To use the servers in every Codex session, add [config.toml](config.toml) to your Codex
configuration and export `MAILSLURP_AGENT_KEY` before starting Codex.

The server is named `mailslurp_agent`. Codex stores OAuth sign-ins per server name, and a server
named `mailslurp` that you once connected with OAuth uses that sign-in instead of the key header.

Status: run. The [benchmark](../../ai-agent-signup-benchmark/) uses the same configuration, and
`run.sh` was checked end to end on the email sign-up task.
