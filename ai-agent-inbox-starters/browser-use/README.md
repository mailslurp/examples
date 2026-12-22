# browser-use with its own inbox and phone number

[agent.py](agent.py) runs one task with [browser-use](https://github.com/browser-use/browser-use)
on a local headless Chromium. browser-use 1.0 has no MCP client of its own, so two custom actions
call MailSlurp's MCP server: one lists MailSlurp's tools, the other calls any of them (wait for the
newest email, read its codes or links, wait for a text message, generate an authenticator code).

```sh
uv sync
export MAILSLURP_AGENT_KEY=...         # from ../setup
export AGENT_MODEL=anthropic:<model>   # or openai:<model>, with ANTHROPIC_API_KEY or OPENAI_API_KEY
uv run agent.py "Sign up on https://playground.mailslurp.com with the agent's email address ..."
```

The starter turns off browser-use's anonymous telemetry and its extra judging request. It uses your
model key and a local browser, not Browser Use Cloud.

Status: not yet run with a model. The MailSlurp connection and tool calls were checked.
