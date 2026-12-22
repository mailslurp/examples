// Claude Code in headless mode (claude -p) with two MCP servers and no built-in tools: MailSlurp for
// the inbox and Playwright for the browser.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MCP_URL } from "../mailslurp.js";
import { cleanEnv, playwrightMcpCommand, runWithTimeout } from "./spawn.js";
import { MAILSLURP_SERVER, PLAYWRIGHT_SERVER, type AgentRunInput, type AgentRunOutput, type AgentRunner, type ToolCall } from "./types.js";

export const claudeCode: AgentRunner = {
  name: "claude-code",
  async run(input: AgentRunInput): Promise<AgentRunOutput> {
    const playwright = playwrightMcpCommand([
      "--output-dir",
      join(input.runDir, "playwright-output"),
      ...(input.playwrightArgs ?? []),
    ]);
    //<gen>agent_bench_claude_mcp_config
    const mcpConfig = {
      mcpServers: {
        [MAILSLURP_SERVER]: {
          type: "http",
          url: MCP_URL,
          // Claude Code expands ${VAR} from its environment, so the key never touches the file.
          headers: { "x-api-key": "${MAILSLURP_AGENT_KEY}" },
        },
        [PLAYWRIGHT_SERVER]: {
          type: "stdio",
          command: playwright.command,
          args: playwright.args,
          env: input.playwrightEnv ?? {},
        },
      },
    };
    //</gen>
    const mcpFile = join(input.runDir, "mcp.json");
    writeFileSync(mcpFile, JSON.stringify(mcpConfig, null, 2));

    //<gen>agent_bench_claude_command
    const args = [
      "-p",
      input.prompt,
      "--mcp-config",
      mcpFile,
      "--strict-mcp-config",
      // No shell, file or web tools: the agent works only through the two MCP servers.
      "--tools",
      "",
      "--allowedTools",
      `mcp__${MAILSLURP_SERVER}`,
      `mcp__${PLAYWRIGHT_SERVER}`,
      "--permission-prompts",
      "none",
      "--setting-sources",
      "",
      "--no-session-persistence",
      "--output-format",
      "stream-json",
      "--verbose",
    ];
    //</gen>
    if (input.model) args.push("--model", input.model);

    const transcriptFile = join(input.runDir, "transcript.jsonl");
    const result = await runWithTimeout({
      command: process.env.CLAUDE_BIN ?? "claude",
      args,
      cwd: input.runDir,
      env: cleanEnv({
        MAILSLURP_AGENT_KEY: input.agentKey,
        CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN,
        ANTHROPIC_API_KEY: process.env.BENCH_ANTHROPIC_API_KEY,
      }),
      stdoutFile: transcriptFile,
      stderrFile: join(input.runDir, "stderr.log"),
      timeoutMs: input.timeoutMs,
      onStdoutLine: (line) => {
        if (!input.onToolCall || !line.includes('"tool_use"')) return;
        try {
          for (const block of JSON.parse(line).message?.content ?? []) {
            if (block.type !== "tool_use") continue;
            const parts = String(block.name).split("__");
            input.onToolCall(parts[0] === "mcp" ? parts[1] : "builtin", parts[0] === "mcp" ? parts.slice(2).join("__") : block.name);
          }
        } catch {
          // partial or non-JSON line
        }
      },
    });
    return { ...result, ...parseClaudeTranscript(readFileSync(transcriptFile, "utf8")), transcriptFile };
  },
};

export function parseClaudeTranscript(text: string) {
  const toolCalls: ToolCall[] = [];
  const byId = new Map<string, ToolCall>();
  let finalMessage = "";
  let lastAssistantText = "";
  let model: string | undefined;
  let costUsd: number | undefined;
  let turns: number | undefined;
  let error: string | undefined;
  const tokens: AgentRunOutput["tokens"] = {};
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "system" && event.subtype === "init") model = event.model ?? model;
    if (event.type === "assistant") {
      for (const block of event.message?.content ?? []) {
        if (block.type === "tool_use") {
          const parts = String(block.name).split("__");
          const isMcp = parts[0] === "mcp" && parts.length >= 3;
          const call: ToolCall = {
            server: isMcp ? parts[1] : "builtin",
            tool: isMcp ? parts.slice(2).join("__") : block.name,
            input: block.input,
          };
          toolCalls.push(call);
          byId.set(block.id, call);
        }
        if (block.type === "text" && block.text?.trim()) lastAssistantText = block.text;
      }
    }
    if (event.type === "user") {
      for (const block of event.message?.content ?? []) {
        if (block.type === "tool_result" && byId.has(block.tool_use_id)) byId.get(block.tool_use_id)!.isError = Boolean(block.is_error);
      }
    }
    if (event.type === "result") {
      finalMessage = typeof event.result === "string" ? event.result : lastAssistantText;
      costUsd = event.total_cost_usd;
      turns = event.num_turns;
      if (event.is_error) error = String(event.result ?? event.subtype);
      tokens.input = event.usage?.input_tokens;
      tokens.output = event.usage?.output_tokens;
      tokens.cacheRead = event.usage?.cache_read_input_tokens;
      tokens.cacheWrite = event.usage?.cache_creation_input_tokens;
      const models = Object.keys(event.modelUsage ?? {});
      if (models.length) model = models.join("+");
    }
  }
  return { toolCalls, finalMessage: finalMessage || lastAssistantText, model, costUsd, turns, tokens, error };
}
