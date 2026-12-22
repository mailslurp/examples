"""A LangGraph agent with its own email address and phone number (MailSlurp's MCP server) and a
headless browser (Playwright MCP), connected with langchain-mcp-adapters.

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

from langchain.chat_models import init_chat_model
from langchain_core.messages import AIMessage, HumanMessage
from langchain_mcp_adapters.client import MultiServerMCPClient
from langchain_mcp_adapters.tools import load_mcp_tools
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition


async def main() -> None:
    task = sys.argv[1] if len(sys.argv) > 1 else open(os.environ.get("AGENT_PROMPT_FILE", "/dev/stdin")).read()

    # <gen>starter_langgraph
    client = MultiServerMCPClient(
        {
            # The agent's inbox and phone number. The key can read only what it was scoped to.
            "mailslurp": {
                "transport": "streamable_http",
                "url": "https://api.mailslurp.com/mcp",
                "headers": {"x-api-key": os.environ["MAILSLURP_AGENT_KEY"]},
            },
            # A browser the agent drives through accessibility snapshots.
            "playwright": {
                "transport": "stdio",
                "command": "npx",
                "args": ["@playwright/mcp@0.0.88", "--headless", "--isolated"],
            },
        }
    )
    # The browser keeps its page between calls only inside one session, so hold both sessions open.
    async with client.session("mailslurp") as mailslurp, client.session("playwright") as browser:
        tools = await load_mcp_tools(mailslurp) + await load_mcp_tools(browser)
        for tool in tools:
            tool.name = tool.name.replace(".", "_")  # model APIs do not accept dots in tool names

        model = init_chat_model(os.environ["AGENT_MODEL"]).bind_tools(tools)

        async def call_model(state: MessagesState):
            return {"messages": [await model.ainvoke(state["messages"])]}

        graph = StateGraph(MessagesState)
        graph.add_node("model", call_model)
        graph.add_node("tools", ToolNode(tools))
        graph.add_edge(START, "model")
        graph.add_conditional_edges("model", tools_condition)  # tool calls go to "tools", else finish
        graph.add_edge("tools", "model")
        app = graph.compile()

        state = await app.ainvoke({"messages": [HumanMessage(task)]}, {"recursion_limit": 160})
    # </gen>

    replies = [m for m in state["messages"] if isinstance(m, AIMessage)]
    final = str(replies[-1].text) if replies else ""
    print(final)
    if os.environ.get("AGENT_RESULT_FILE"):
        usage = [m.usage_metadata or {} for m in replies]
        with open(os.environ["AGENT_RESULT_FILE"], "w") as handle:
            json.dump(
                {
                    "finalMessage": final,
                    "toolCalls": [{"tool": call["name"]} for m in replies for call in m.tool_calls],
                    "turns": len(replies),
                    "tokens": {
                        "input": sum(u.get("input_tokens", 0) for u in usage),
                        "output": sum(u.get("output_tokens", 0) for u in usage),
                    },
                    "model": os.environ["AGENT_MODEL"],
                },
                handle,
                indent=2,
            )


if __name__ == "__main__":
    asyncio.run(main())
