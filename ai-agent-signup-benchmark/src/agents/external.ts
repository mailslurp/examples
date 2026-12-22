// Agents built with an SDK run as the starter kits in ../ai-agent-inbox-starters. Each starter reads
// its task from AGENT_PROMPT_FILE and, when AGENT_RESULT_FILE is set, writes a JSON summary
// ({ finalMessage, toolCalls, tokens, model }) that the harness reads back.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "../env.js";
import { cleanEnv, runWithTimeout } from "./spawn.js";
import type { AgentRunInput, AgentRunOutput, AgentRunner } from "./types.js";

const STARTERS = resolve(ROOT, "..", "ai-agent-inbox-starters");

export const EXTERNAL_AGENTS = {
  "claude-agent-sdk": { dir: "claude-agent-sdk", command: "npx", args: ["tsx", "src/agent.ts"], needs: ["ANTHROPIC_API_KEY"] },
  "openai-agents-sdk": { dir: "openai-agents-sdk", command: "uv", args: ["run", "agent.py"], needs: ["OPENAI_API_KEY"] },
  langgraph: { dir: "langgraph", command: "uv", args: ["run", "agent.py"], needs: ["AGENT_MODEL"] },
  "browser-use": { dir: "browser-use", command: "uv", args: ["run", "agent.py"], needs: ["AGENT_MODEL"] },
} as const;

export function externalRunner(name: keyof typeof EXTERNAL_AGENTS): AgentRunner {
  const spec = EXTERNAL_AGENTS[name];
  return {
    name,
    async run(input: AgentRunInput): Promise<AgentRunOutput> {
      for (const variable of spec.needs) {
        if (!process.env[variable]) throw new Error(`${name} needs ${variable} in the environment.`);
      }
      const promptFile = join(input.runDir, "prompt.txt");
      writeFileSync(promptFile, input.prompt);
      const resultFile = join(input.runDir, "agent-result.json");
      const transcriptFile = join(input.runDir, "transcript.log");
      const result = await runWithTimeout({
        command: spec.command,
        args: [...spec.args],
        cwd: join(STARTERS, spec.dir),
        env: cleanEnv({
          MAILSLURP_AGENT_KEY: input.agentKey,
          AGENT_PROMPT_FILE: promptFile,
          AGENT_RESULT_FILE: resultFile,
          AGENT_MODEL: input.model ?? process.env.AGENT_MODEL,
          ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
          OPENAI_API_KEY: process.env.OPENAI_API_KEY,
          PLAYWRIGHT_MCP_OUTPUT_DIR: join(input.runDir, "playwright-output"),
        }),
        stdoutFile: transcriptFile,
        stderrFile: join(input.runDir, "stderr.log"),
        timeoutMs: input.timeoutMs,
      });
      const summary = existsSync(resultFile) ? JSON.parse(readFileSync(resultFile, "utf8")) : {};
      return {
        ...result,
        finalMessage: summary.finalMessage ?? "",
        toolCalls: summary.toolCalls ?? [],
        tokens: summary.tokens ?? {},
        model: summary.model,
        costUsd: summary.costUsd,
        turns: summary.turns,
        error: summary.error,
        transcriptFile,
      };
    },
  };
}
