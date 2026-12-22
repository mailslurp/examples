# LangGraph with its own inbox and phone number

[agent.py](agent.py) builds a small LangGraph graph (a model node and a tool node in a loop) whose
tools come from MailSlurp's MCP server (the agent's inbox and phone number) and Playwright MCP (a
headless browser), through
[langchain-mcp-adapters](https://github.com/langchain-ai/langchain-mcp-adapters).

```sh
uv sync && npx playwright install chromium
export MAILSLURP_AGENT_KEY=...         # from ../setup
export AGENT_MODEL=anthropic:<model>   # or openai:<model>, with ANTHROPIC_API_KEY or OPENAI_API_KEY
uv run agent.py "Sign up on https://playground.mailslurp.com with the agent's email address ..."
```

Both MCP sessions stay open for the whole run. Without that, each Playwright call would start a new
browser and lose the page. Tool names are rewritten without dots, which model APIs reject.

Status: not yet run with a model. Both MCP sessions, the renamed tools and a browser page kept
between calls were checked.
