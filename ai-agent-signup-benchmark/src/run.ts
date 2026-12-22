// Run repeated sign-up attempts with an AI agent and check each one independently.
//
//   npm run bench -- --agent codex --task t1-email-signup --runs 10
//   npm run bench -- --agent claude-code --task t1-email-signup --runs 1 --capture
//
// Each run gets a fresh inbox (or the configured phone number), a scoped agent key that can read only
// that inbox or number, the same prompt wording for every agent, and a time limit. After the agent
// stops, the harness collects the messages that arrived, signs in to the site itself and records the
// result in runs/<run-id>/result.json. Run folders are private: they hold transcripts and passwords.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { claudeCode } from "./agents/claude-code.js";
import { codexRunner, prepareCodexHome } from "./agents/codex.js";
import { externalRunner, EXTERNAL_AGENTS } from "./agents/external.js";
import type { AgentRunner } from "./agents/types.js";
import { agentReported, classify, codesEntered } from "./classify.js";
import { ROOT, loadEnvFiles } from "./env.js";
import { createScopedAgentKey, deleteAgentKey } from "./mailslurp.js";
import { mask } from "./mask.js";
import { TASKS } from "./tasks/index.js";

loadEnvFiles();

const { values } = parseArgs({
  options: {
    agent: { type: "string", default: "codex" },
    task: { type: "string", default: "t1-email-signup" },
    runs: { type: "string", default: "1" },
    "timeout-min": { type: "string", default: "10" },
    capture: { type: "boolean", default: false },
    model: { type: "string" },
    label: { type: "string", default: "" },
  },
});

const task = TASKS[values.task!];
if (!task) throw new Error(`Unknown task ${values.task}. Choose one of: ${Object.keys(TASKS).join(", ")}`);
const unavailable = await task.unavailableReason();
if (unavailable) {
  console.error(`${task.id} cannot run: ${unavailable}`);
  process.exit(2);
}

let restoreCodex: (() => void) | undefined;
function runnerFor(name: string): AgentRunner {
  if (name === "claude-code") return claudeCode;
  if (name === "codex") {
    const home = prepareCodexHome();
    restoreCodex = home.restore;
    return codexRunner(home.home);
  }
  if (name in EXTERNAL_AGENTS) return externalRunner(name as keyof typeof EXTERNAL_AGENTS);
  throw new Error(`Unknown agent ${name}`);
}

const runner = runnerFor(values.agent!);
const template = readFileSync(join(ROOT, task.promptFile), "utf8");
const timeoutMs = Number(values["timeout-min"]) * 60_000;
const total = Number(values.runs);
const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "");

try {
  for (let n = 1; n <= total; n++) {
    const runId = `${stamp}-${runner.name}-${task.id}-${String(n).padStart(2, "0")}`;
    const runDir = join(ROOT, "runs", runId);
    mkdirSync(runDir, { recursive: true });
    const log = (message: string) => console.log(`[${runner.name} ${task.id} ${n}/${total}] ${message}`);

    const taskRun = await task.start(runId);
    try {
    const privateValues = Object.values(taskRun.secrets);
    const key = await createScopedAgentKey({ agentName: `bench-${runId}`.slice(0, 60), ...taskRun.scope });
    const prompt = Object.entries(taskRun.vars).reduce((text, [name, value]) => text.split(`{{${name}}}`).join(value), template);
    writeFileSync(join(runDir, "prompt.txt"), prompt);
    log(`started with a fresh ${taskRun.scope.phoneNumberIds?.length ? "phone number" : taskRun.scope.role === "AGENT_TOTP_MANAGER" ? "authenticator" : "inbox"} and a scoped agent key`);

    const captureDir = join(runDir, "capture");
    const captureConfig = join(runDir, "playwright-capture.json");
    if (values.capture) {
      writeFileSync(captureConfig, JSON.stringify({
        browser: {
          contextOptions: { deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } },
          initPage: [join(ROOT, "src", "capture", "init-page.cjs")],
        },
      }, null, 2));
    }

    let output;
    try {
      output = await runner.run({
        runDir,
        prompt,
        timeoutMs,
        agentKey: key.rawKeyValue,
        model: values.model,
        playwrightArgs: values.capture ? ["--config", captureConfig] : [],
        playwrightEnv: values.capture ? { BENCH_CAPTURE_DIR: captureDir } : {},
        onToolCall: (server, tool) => log(`${server} ${tool}`),
      });
    } finally {
      await deleteAgentKey(key.id, taskRun.scope.accountApiKey).catch((error) => log(`could not delete agent key: ${error.message}`));
    }

    // Collect messages before the check: signing in to an unconfirmed account can trigger a resend.
    const messages = await taskRun.collectMessages().catch(() => []);
    const check = await taskRun.check({ runDir, screenshot: values.capture! }).catch((error: Error) => ({
      success: false,
      state: "error",
      detail: `The harness check failed: ${error.message.split("\n")[0]}`,
    }));
    const { category, note } = classify(output, check, messages);
    const result = {
      runId,
      label: values.label,
      agent: runner.name,
      task: task.id,
      capture: values.capture,
      model: output.model ?? "",
      success: check.success,
      checkState: check.state,
      checkDetail: check.detail,
      agentReported: agentReported(output),
      failureCategory: category,
      failureNote: note,
      timedOut: output.timedOut,
      exitCode: output.exitCode,
      wallSeconds: Math.round(output.wallMs / 100) / 10,
      toolCalls: output.toolCalls.length,
      toolCallsByServer: output.toolCalls.reduce<Record<string, number>>((acc, call) => ({ ...acc, [call.server]: (acc[call.server] ?? 0) + 1 }), {}),
      toolSequence: output.toolCalls.map((call) => `${call.server}.${call.tool}${call.isError ? "!" : ""}`),
      turns: output.turns ?? null,
      tokens: output.tokens,
      costUsd: output.costUsd ?? null,
      messagesReceived: messages.length,
      codesEntered: codesEntered(output).length,
      enteredNewestCode: messages.length > 0 && codesEntered(output).some((code) => messages.at(-1)!.codes.includes(code)),
      finalMessageMasked: mask(output.finalMessage, privateValues).slice(-600),
      error: output.error ? mask(output.error, privateValues) : null,
      timeoutMinutes: Number(values["timeout-min"]),
      finishedAt: new Date().toISOString(),
    };
    writeFileSync(join(runDir, "result.json"), JSON.stringify(result, null, 2));
    writeFileSync(join(runDir, "messages.json"), JSON.stringify(messages, null, 2));
    writeFileSync(join(runDir, "secrets.json"), JSON.stringify(taskRun.secrets, null, 2));
    log(`${check.success ? "SUCCESS" : `FAILED (${category})`} in ${result.wallSeconds}s with ${result.toolCalls} tool calls; agent reported ${result.agentReported}`);
    } finally {
      await taskRun.cleanup().catch((error) => log(`cleanup failed: ${error.message}`));
    }
  }
} finally {
  restoreCodex?.();
  await task.teardown?.();
}
