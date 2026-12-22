"""An OpenAI Agents SDK agent with its own email address and phone number (MailSlurp's MCP server)
and a headless browser (Playwright MCP).

    export MAILSLURP_AGENT_KEY=...   # a scoped agent key, see ../setup
    export OPENAI_API_KEY=...
    uv run agent.py "Create an account on https://playground.mailslurp.com with ..."

Optional: AGENT_MODEL chooses the model (the SDK default otherwise); AGENT_PROMPT_FILE supplies
the task instead of an argument; AGENT_RESULT_FILE receives a JSON summary of the run.
"""

import asyncio
import json
import os
import sys

from agents import Agent, Runner
from agents.items import ToolCallItem
from agents.mcp import MCPServerStdio, MCPServerStreamableHttp


async def main() -> None:
    task = sys.argv[1] if len(sys.argv) > 1 else open(os.environ.get("AGENT_PROMPT_FILE", "/dev/stdin")).read()

    # <gen>starter_openai_agents_sdk
    # The agent's inbox and phone number. The key can read only what it was scoped to.
    mailslurp = MCPServerStreamableHttp(
        name="mailslurp",
        params={
            "url": "https://api.mailslurp.com/mcp",
            "headers": {"x-api-key": os.environ["MAILSLURP_AGENT_KEY"]},
            "timeout": 30,
            "sse_read_timeout": 120,
        },
        client_session_timeout_seconds=120,  # waiting for an email can take a while
        cache_tools_list=True,
    )
    # A browser the agent drives through accessibility snapshots.
    browser = MCPServerStdio(
        name="playwright",
        params={"command": "npx", "args": ["@playwright/mcp@0.0.88", "--headless", "--isolated"]},
        client_session_timeout_seconds=120,
    )

    async with mailslurp, browser:
        agent = Agent(
            name="Web tester",
            instructions="You complete tasks on websites with a browser, an email inbox and a phone number.",
            model=os.environ.get("AGENT_MODEL") or None,
            mcp_servers=[mailslurp, browser],
            # MailSlurp tool names contain dots; prefixing makes them valid function names.
            mcp_config={"include_server_in_tool_names": True},
        )
        result = await Runner.run(agent, task, max_turns=80)
    # </gen>

    tool_calls = [
        {"tool": item.raw_item.name}
        for item in result.new_items
        if isinstance(item, ToolCallItem) and hasattr(item.raw_item, "name")
    ]
    usage = result.context_wrapper.usage
    print(result.final_output)
    if os.environ.get("AGENT_RESULT_FILE"):
        with open(os.environ["AGENT_RESULT_FILE"], "w") as handle:
            json.dump(
                {
                    "finalMessage": str(result.final_output),
                    "toolCalls": tool_calls,
                    "turns": usage.requests,
                    "tokens": {"input": usage.input_tokens, "output": usage.output_tokens},
                    "model": str(agent.model or ""),
                },
                handle,
                indent=2,
            )


if __name__ == "__main__":
    asyncio.run(main())
