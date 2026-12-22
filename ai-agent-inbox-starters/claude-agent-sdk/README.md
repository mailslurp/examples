# Claude Agent SDK with its own inbox and phone number

[src/agent.ts](src/agent.ts) runs one task with the
[Claude Agent SDK](https://docs.claude.com/en/api/agent-sdk/overview), connected to MailSlurp's MCP
server (the agent's inbox and phone number) and Playwright MCP (a headless browser). Built-in shell
and file tools are off, so the agent works only through those two servers.

```sh
npm ci && npx playwright install chromium
export MAILSLURP_AGENT_KEY=...   # from ../setup
export ANTHROPIC_API_KEY=...
export AGENT_MODEL=...           # optional
npm start -- "Sign up on https://playground.mailslurp.com with the agent's email address ..."
```

`AGENT_PROMPT_FILE` reads the task from a file and `AGENT_RESULT_FILE` writes a JSON summary (final
message, tool calls, tokens, cost), which is how the benchmark runs it (`--agent claude-agent-sdk`).

Status: not yet run with a model. The code type-checks against the pinned SDK.
