# OpenAI Agents SDK with its own inbox and phone number

[agent.py](agent.py) runs one task with the
[OpenAI Agents SDK](https://openai.github.io/openai-agents-python/mcp/), connected to MailSlurp's MCP
server over Streamable HTTP (the agent's inbox and phone number) and Playwright MCP over stdio (a
headless browser).

```sh
uv sync && npx playwright install chromium
export MAILSLURP_AGENT_KEY=...   # from ../setup
export OPENAI_API_KEY=...
export AGENT_MODEL=...           # optional, the SDK default otherwise
uv run agent.py "Sign up on https://playground.mailslurp.com with the agent's email address ..."
```

MailSlurp's tool names contain dots, which are not valid function names, so the agent uses
`include_server_in_tool_names` to expose them as `mcp_mailslurp__mailslurp_get_latest_inbox_email`
and so on. The client session timeout is raised because waiting for an email can take a while.

Status: not yet run with a model. Both MCP connections and all tool names were checked.
