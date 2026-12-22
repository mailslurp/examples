// A Claude Agent SDK agent with its own email address and phone number (MailSlurp's MCP server)
// and a headless browser (Playwright MCP).
//
//   export MAILSLURP_AGENT_KEY=...   # a scoped agent key, see ../setup
//   export ANTHROPIC_API_KEY=...
//   npm start -- "Create an account on https://playground.mailslurp.com with ..."
//
// Optional: AGENT_MODEL chooses the model; AGENT_PROMPT_FILE supplies the task instead of an
// argument; AGENT_RESULT_FILE receives a JSON summary of the run.
import { query } from "@anthropic-ai/claude-agent-sdk";
import { readFileSync, writeFileSync } from "node:fs";

const task = process.argv[2] ?? readFileSync(process.env.AGENT_PROMPT_FILE ?? "/dev/stdin", "utf8");
const agentKey = process.env.MAILSLURP_AGENT_KEY;
if (!agentKey) throw new Error("Set MAILSLURP_AGENT_KEY to a scoped MailSlurp agent key.");

//<gen>starter_claude_agent_sdk
const run = query({
  prompt: task,
  options: {
    model: process.env.AGENT_MODEL || undefined,
    mcpServers: {
      // The agent's inbox and phone number. The key can read only what it was scoped to.
      mailslurp: {
        type: "http",
        url: "https://api.mailslurp.com/mcp",
        headers: { "x-api-key": agentKey },
      },
      // A browser the agent drives through accessibility snapshots.
      playwright: {
        type: "stdio",
        command: "npx",
        args: ["@playwright/mcp", "--headless", "--isolated"],
      },
    },
    tools: [], // no shell, file or web tools
    allowedTools: ["mcp__mailslurp", "mcp__playwright"],
    settingSources: [],
    maxTurns: 80,
  },
});
//</gen>

const toolCalls: { server: string; tool: string }[] = [];
let finalMessage = "";
let summary: Record<string, unknown> = {};
for await (const message of run) {
  if (message.type === "assistant") {
    for (const block of message.message.content) {
      if (block.type !== "tool_use") continue;
      const [, server, tool] = block.name.split("__");
      toolCalls.push({ server, tool });
      console.error(`${server} ${tool}`);
    }
  }
  if (message.type === "result") {
    finalMessage = message.subtype === "success" ? message.result : `Stopped: ${message.subtype}`;
    summary = {
      costUsd: message.total_cost_usd,
      turns: message.num_turns,
      tokens: {
        input: message.usage.input_tokens,
        cacheRead: message.usage.cache_read_input_tokens,
        cacheWrite: message.usage.cache_creation_input_tokens,
        output: message.usage.output_tokens,
      },
      model: Object.keys(message.modelUsage ?? {}).join(" "),
    };
  }
}

console.log(finalMessage);
if (process.env.AGENT_RESULT_FILE) {
  writeFileSync(process.env.AGENT_RESULT_FILE, JSON.stringify({ finalMessage, toolCalls, ...summary }, null, 2));
}
