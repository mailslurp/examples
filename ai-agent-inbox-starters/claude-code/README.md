# Claude Code with its own inbox and phone number

[.mcp.json](.mcp.json) connects Claude Code to MailSlurp's MCP server (the agent's inbox and phone
number) and Playwright MCP (a headless browser). Claude Code expands `${MAILSLURP_AGENT_KEY}` from
the environment, so the key never sits in the file. Put `.mcp.json` in a project to use the servers
interactively, or run one task headlessly:

```sh
cd .. && node setup/create-agent-identity.mjs --name claude-tester && cd claude-code
./run.sh "Sign up on https://playground.mailslurp.com with the agent's email address ..."
CLAUDE_OUTPUT_FORMAT=stream-json ./run.sh "..."   # every tool call as JSON lines (add --verbose)
```

`run.sh` turns off the built-in shell, file and web tools (`--tools ""`), pre-approves the two MCP
servers and refuses anything else instead of waiting for a person (`--permission-prompts none`).

Status: not yet run. The benchmark has the same runner (`--agent claude-code`), but it has not run
on the machine that produced the published results yet.
