// Summarise runs/*/result.json into masked CSV files that are safe to share.
//   npm run summarise -- --label main [--out results]
// Capture runs (which add a screenshot observer to the browser) are left out of the statistics.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { FAILURE_CATEGORIES } from "./classify.js";
import { ROOT } from "./env.js";

const { values } = parseArgs({
  options: {
    label: { type: "string", multiple: true },
    out: { type: "string", default: join(ROOT, "results") },
  },
});

type Result = Record<string, any>;
const runsDir = join(ROOT, "runs");
const results: Result[] = readdirSync(runsDir)
  .map((dir) => join(runsDir, dir, "result.json"))
  .filter(existsSync)
  .map((file) => JSON.parse(readFileSync(file, "utf8")))
  .filter((result) => !result.capture && !result.excluded)
  .filter((result) => !values.label?.length || values.label.includes(result.label))
  .sort((a, b) => a.runId.localeCompare(b.runId));

const csvCell = (value: unknown) => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};
const toCsv = (rows: Record<string, unknown>[]) =>
  rows.length ? [Object.keys(rows[0]).join(","), ...rows.map((row) => Object.values(row).map(csvCell).join(","))].join("\n") + "\n" : "";

const median = (values: number[]) => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return "";
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
};

const runRows = results.map((r, index) => ({
  run: index + 1,
  agent: r.agent,
  task: r.task,
  model: r.model,
  success: r.success ? 1 : 0,
  check_state: r.checkState,
  agent_reported: r.agentReported,
  failure_category: r.failureCategory,
  failure_note: r.failureNote,
  timed_out: r.timedOut ? 1 : 0,
  wall_seconds: r.wallSeconds,
  tool_calls: r.toolCalls,
  mailslurp_calls: Object.entries(r.toolCallsByServer ?? {}).filter(([server]) => server.startsWith("mailslurp")).reduce((sum, [, n]) => sum + (n as number), 0),
  browser_calls: r.toolCallsByServer?.playwright ?? 0,
  input_tokens: r.tokens?.input ?? "",
  cache_read_tokens: r.tokens?.cacheRead ?? "",
  output_tokens: r.tokens?.output ?? "",
  cost_usd: r.costUsd ?? "",
  messages_received: r.messagesReceived,
  entered_newest_code: r.enteredNewestCode ? 1 : 0,
  mailslurp_tools: [...new Set((r.toolSequence as string[]).filter((t) => t.startsWith("mailslurp")).map((t) => t.split(".").slice(-1)[0]))].join(" "),
  final_message_excerpt: String(r.finalMessageMasked ?? "").replace(/\s+/g, " ").slice(-220),
}));

const groups = new Map<string, Result[]>();
for (const r of results) groups.set(`${r.agent}|${r.task}`, [...(groups.get(`${r.agent}|${r.task}`) ?? []), r]);
const summaryRows = [...groups.entries()].map(([key, rows]) => {
  const [agent, task] = key.split("|");
  const failures = Object.fromEntries(FAILURE_CATEGORIES.map((c) => [`failed_${c}`, rows.filter((r) => r.failureCategory === c).length]));
  return {
    agent,
    task,
    model: [...new Set(rows.map((r) => r.model))].join(" / "),
    runs: rows.length,
    successes: rows.filter((r) => r.success).length,
    success_rate: Math.round((rows.filter((r) => r.success).length / rows.length) * 100),
    median_wall_seconds: median(rows.map((r) => r.wallSeconds)),
    median_wall_seconds_successful: median(rows.filter((r) => r.success).map((r) => r.wallSeconds)),
    median_tool_calls: median(rows.map((r) => r.toolCalls)),
    median_input_tokens: median(rows.map((r) => r.tokens?.input)),
    median_output_tokens: median(rows.map((r) => r.tokens?.output)),
    median_cost_usd: median(rows.map((r) => r.costUsd)),
    reported_success_but_failed: rows.filter((r) => !r.success && r.agentReported === "success").length,
    reported_failure_but_succeeded: rows.filter((r) => r.success && r.agentReported !== "success").length,
    ...failures,
  };
});

const toolUse = new Map<string, Map<string, number>>();
for (const r of results) {
  const perAgent = toolUse.get(r.agent) ?? new Map<string, number>();
  for (const tool of new Set((r.toolSequence as string[]).map((t) => t.replace(/!$/, "")))) perAgent.set(tool, (perAgent.get(tool) ?? 0) + 1);
  toolUse.set(r.agent, perAgent);
}
const toolRows = [...toolUse.entries()].flatMap(([agent, tools]) =>
  [...tools.entries()].sort((a, b) => b[1] - a[1]).map(([tool, runs]) => ({ agent, tool, runs_using_tool: runs })),
);

const failureLines = results
  .filter((r) => !r.success)
  .map((r) => `- ${r.agent} / ${r.task}: ${r.failureCategory} (${r.checkState}, agent reported ${r.agentReported}). ${r.failureNote}\n  Final message: ${String(r.finalMessageMasked).replace(/\s+/g, " ").slice(-300)}`);

mkdirSync(values.out!, { recursive: true });
writeFileSync(join(values.out!, "runs.csv"), toCsv(runRows));
writeFileSync(join(values.out!, "summary.csv"), toCsv(summaryRows));
writeFileSync(join(values.out!, "tool-use.csv"), toCsv(toolRows));
writeFileSync(join(values.out!, "failures.md"), `# Failed runs\n\n${failureLines.join("\n") || "None."}\n`);
console.table(summaryRows.map(({ agent, task, runs, successes, median_wall_seconds, median_tool_calls }) => ({ agent, task, runs, successes, median_wall_seconds, median_tool_calls })));
