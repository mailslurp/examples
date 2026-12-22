// Codex CLI in non-interactive mode (codex exec) with the same two MCP servers. Shell, web search,
// browser and app tools are switched off so that the agent works only through MCP, as Claude Code does.
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { MCP_URL } from "../mailslurp.js";
import { cleanEnv, playwrightMcpCommand, runWithTimeout } from "./spawn.js";
import { MAILSLURP_SERVER, PLAYWRIGHT_SERVER, type AgentRunInput, type AgentRunOutput, type AgentRunner, type ToolCall } from "./types.js";

/** Serialise a value for a codex -c key=value override (TOML inline syntax). */
export function toml(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(toml).join(", ")}]`;
  if (value && typeof value === "object") {
    return `{ ${Object.entries(value).map(([k, v]) => `${JSON.stringify(k)} = ${toml(v)}`).join(", ")} }`;
  }
  return typeof value === "string" ? JSON.stringify(value) : String(value);
}

/** The model and effort from your own Codex config, so a run matches how you normally use Codex. */
function userCodexDefaults(): { model?: string; effort?: string } {
  const file = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "config.toml");
  if (!existsSync(file)) return {};
  const text = readFileSync(file, "utf8").split(/\n\[/)[0];
  return {
    model: text.match(/^model\s*=\s*"([^"]+)"/m)?.[1],
    effort: text.match(/^model_reasoning_effort\s*=\s*"([^"]+)"/m)?.[1],
  };
}

/**
 * A private CODEX_HOME for benchmark runs, holding only your sign-in. It keeps your global AGENTS.md,
 * skills, plugins and other MCP servers out of the run. If Codex refreshes the sign-in during a run,
 * the refreshed file is copied back so your normal Codex session keeps working.
 */
export function prepareCodexHome(): { home: string; restore: () => void } {
  const source = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "auth.json");
  if (!existsSync(source)) throw new Error("Sign in to Codex first (codex login).");
  const home = join(tmpdir(), `ai-agent-signup-benchmark-codex-${process.pid}`);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const copy = join(home, "auth.json");
  copyFileSync(source, copy);
  const copiedAt = statSync(source).mtimeMs;
  const original = readFileSync(copy, "utf8");
  return {
    home,
    restore() {
      if (existsSync(copy) && readFileSync(copy, "utf8") !== original && statSync(source).mtimeMs === copiedAt) {
        copyFileSync(copy, source);
      }
      rmSync(home, { recursive: true, force: true });
    },
  };
}

export function codexRunner(codexHome: string): AgentRunner {
  return {
    name: "codex",
    async run(input: AgentRunInput): Promise<AgentRunOutput> {
      const playwright = playwrightMcpCommand([
        "--output-dir",
        join(input.runDir, "playwright-output"),
        ...(input.playwrightArgs ?? []),
      ]);
      const defaults = userCodexDefaults();
      const model = input.model ?? process.env.CODEX_MODEL ?? defaults.model;
      const effort = process.env.CODEX_REASONING_EFFORT ?? defaults.effort;

      //<gen>agent_bench_codex_command
      const config: Record<string, unknown> = {
        web_search: "disabled",
        [`mcp_servers.${MAILSLURP_SERVER}.url`]: MCP_URL,
        // Codex reads the header value from this environment variable.
        [`mcp_servers.${MAILSLURP_SERVER}.env_http_headers`]: { "x-api-key": "MAILSLURP_AGENT_KEY" },
        // codex exec cannot ask for approval, so tools run without a prompt.
        [`mcp_servers.${MAILSLURP_SERVER}.default_tools_approval_mode`]: "approve",
        [`mcp_servers.${PLAYWRIGHT_SERVER}.command`]: playwright.command,
        [`mcp_servers.${PLAYWRIGHT_SERVER}.args`]: playwright.args,
        [`mcp_servers.${PLAYWRIGHT_SERVER}.env`]: input.playwrightEnv ?? {},
        [`mcp_servers.${PLAYWRIGHT_SERVER}.default_tools_approval_mode`]: "approve",
        [`mcp_servers.${PLAYWRIGHT_SERVER}.startup_timeout_sec`]: 60,
        [`mcp_servers.${PLAYWRIGHT_SERVER}.tool_timeout_sec`]: 120,
      };
      const disabled = [
        "shell_tool", "unified_exec", "browser_use", "browser_use_external", "in_app_browser",
        "computer_use", "apps", "plugins", "image_generation", "multi_agent", "goals",
      ];
      const args = [
        "exec",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--ephemeral",
        "--json",
        "--sandbox",
        "read-only",
        ...disabled.flatMap((feature) => ["--disable", feature]),
        ...Object.entries(config).flatMap(([key, value]) => ["-c", `${key}=${toml(value)}`]),
      ];
      //</gen>
      if (model) args.push("--model", model);
      if (effort) args.push("-c", `model_reasoning_effort=${toml(effort)}`);
      args.push(input.prompt);

      const transcriptFile = join(input.runDir, "transcript.jsonl");
      const result = await runWithTimeout({
        command: process.env.CODEX_BIN ?? "codex",
        args,
        cwd: input.runDir,
        env: cleanEnv({ MAILSLURP_AGENT_KEY: input.agentKey, CODEX_HOME: codexHome }),
        stdoutFile: transcriptFile,
        stderrFile: join(input.runDir, "stderr.log"),
        timeoutMs: input.timeoutMs,
        onStdoutLine: (line) => {
          if (!input.onToolCall || !line.includes('"item.started"')) return;
          try {
            const item = JSON.parse(line).item ?? {};
            if (item.type === "mcp_tool_call") input.onToolCall(item.server, item.tool);
          } catch {
            // partial or non-JSON line
          }
        },
      });
      const parsed = parseCodexTranscript(readFileSync(transcriptFile, "utf8"));
      return { ...result, ...parsed, model: [model, effort].filter(Boolean).join(" ") || undefined, transcriptFile };
    },
  };
}

export function parseCodexTranscript(text: string) {
  const toolCalls: ToolCall[] = [];
  const messages: string[] = [];
  const tokens: AgentRunOutput["tokens"] = { input: 0, output: 0, cacheRead: 0, reasoning: 0 };
  let turns = 0;
  let error: string | undefined;
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let event: any;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event.type === "item.completed") {
      const item = event.item ?? {};
      if (item.type === "mcp_tool_call") {
        toolCalls.push({ server: item.server, tool: item.tool, input: item.arguments, isError: Boolean(item.error) || item.status === "failed" });
      } else if (item.type === "agent_message" && item.text) {
        messages.push(item.text);
      } else if (["command_execution", "web_search", "file_change"].includes(item.type)) {
        toolCalls.push({ server: "builtin", tool: item.type });
      }
    }
    if (event.type === "turn.completed") {
      turns += 1;
      tokens.input! += event.usage?.input_tokens ?? 0;
      tokens.output! += event.usage?.output_tokens ?? 0;
      tokens.cacheRead! += event.usage?.cached_input_tokens ?? 0;
      tokens.reasoning! += event.usage?.reasoning_output_tokens ?? 0;
    }
    if (event.type === "turn.failed" || event.type === "error") error = event.error?.message ?? event.message ?? "error";
  }
  return { toolCalls, finalMessage: messages.at(-1) ?? "", tokens, turns, error };
}
