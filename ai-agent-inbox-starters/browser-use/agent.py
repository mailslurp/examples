"""A browser-use agent with its own email address and phone number from MailSlurp.

browser-use drives a local Chromium itself. MailSlurp's MCP server is called from two custom
actions, so the agent can list MailSlurp's tools and call any of them (wait for an email, read a
code or link, wait for a text message, generate an authenticator code).

    export MAILSLURP_AGENT_KEY=...         # a scoped agent key, see ../setup
    export AGENT_MODEL=anthropic:<model>   # or openai:<model>, with that provider's API key
    uv run agent.py "Create an account on https://playground.mailslurp.com with ..."

Optional: AGENT_PROMPT_FILE supplies the task instead of an argument; AGENT_RESULT_FILE receives a
JSON summary of the run.
"""

import asyncio
import json
import os
import sys
from contextlib import AsyncExitStack

os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")

from browser_use import Agent, Browser, ChatAnthropic, ChatOpenAI, Tools  # noqa: E402
from mcp import ClientSession  # noqa: E402
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client  # noqa: E402

MAILSLURP_MCP = "https://api.mailslurp.com/mcp"


def chat_model(spec: str):
    provider, _, name = spec.partition(":")
    return {"anthropic": ChatAnthropic, "openai": ChatOpenAI}[provider](name)


async def main() -> None:
    task = sys.argv[1] if len(sys.argv) > 1 else open(os.environ.get("AGENT_PROMPT_FILE", "/dev/stdin")).read()
    calls: list[dict] = []

    async with AsyncExitStack() as stack:
        # <gen>starter_browser_use
        # One MCP session to MailSlurp for the whole run. The key can read only what it was scoped to.
        http = create_mcp_http_client(headers={"x-api-key": os.environ["MAILSLURP_AGENT_KEY"]})
        streams = await stack.enter_async_context(streamable_http_client(MAILSLURP_MCP, http_client=http))
        mailslurp = await stack.enter_async_context(ClientSession(*streams[:2]))
        await mailslurp.initialize()

        tools = Tools()

        @tools.action("List the MailSlurp tools for the agent's own email inbox, phone number and authenticator")
        async def mailslurp_tools() -> str:
            listed = await mailslurp.list_tools()
            return "\n".join(f"{tool.name}: {tool.description}" for tool in listed.tools)

        @tools.action("Call a MailSlurp tool by name with JSON arguments, for example to wait for the newest email")
        async def mailslurp_call(tool: str, arguments_json: str = "{}") -> str:
            calls.append({"tool": tool})
            result = await mailslurp.call_tool(tool, json.loads(arguments_json), read_timeout_seconds=120)
            return "\n".join(getattr(part, "text", "") for part in result.content)

        agent = Agent(
            task,
            llm=chat_model(os.environ["AGENT_MODEL"]),
            browser=Browser("chromium", headless=True),
            tools=tools,
            judge=False,
        )
        result = await agent.run(max_steps=80)
        # </gen>

    final = result.final_result() or result.error or ""
    print(final)
    if os.environ.get("AGENT_RESULT_FILE"):
        with open(os.environ["AGENT_RESULT_FILE"], "w") as handle:
            json.dump(
                {
                    "finalMessage": final,
                    "toolCalls": calls,
                    "turns": result.steps,
                    "tokens": dict(result.usage),
                    "costUsd": result.cost_usd,
                    "model": os.environ["AGENT_MODEL"],
                },
                handle,
                indent=2,
            )


if __name__ == "__main__":
    asyncio.run(main())
