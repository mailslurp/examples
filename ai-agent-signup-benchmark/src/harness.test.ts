// Unit tests for the parts of the harness that decide and report results. They need no network.
import assert from "node:assert/strict";
import { test } from "node:test";
import { toml } from "./agents/codex.js";
import type { AgentRunOutput } from "./agents/types.js";
import { agentReported, classify, codesEntered } from "./classify.js";
import { mask } from "./mask.js";

const output = (overrides: Partial<AgentRunOutput> = {}): AgentRunOutput => ({
  exitCode: 0,
  timedOut: false,
  wallMs: 1000,
  finalMessage: "",
  toolCalls: [],
  tokens: {},
  transcriptFile: "",
  ...overrides,
});

test("codes typed into the browser are found, codes read from email are not", () => {
  const run = output({
    toolCalls: [
      { server: "mailslurp_agent", tool: "mailslurp.get_latest_inbox_email", input: { note: "123456" } },
      { server: "playwright", tool: "browser_type", input: { text: "654321" } },
    ],
  });
  assert.deepEqual(codesEntered(run), ["654321"]);
});

test("the agent's own verdict is read from the last line", () => {
  assert.equal(agentReported(output({ finalMessage: "Done.\nRESULT: SUCCESS" })), "success");
  assert.equal(agentReported(output({ finalMessage: "RESULT: FAILURE" })), "failure");
  assert.equal(agentReported(output({ finalMessage: "I could not finish." })), "none");
});

test("a code from an older message is a stale code", () => {
  const run = output({ toolCalls: [{ server: "playwright", tool: "browser_type", input: { text: "111111" } }] });
  const messages = [
    { id: "a", createdAt: "1", codes: ["111111"] },
    { id: "b", createdAt: "2", codes: ["222222"] },
  ];
  const result = classify(run, { success: false, state: "unconfirmed", detail: "" }, messages);
  assert.equal(result.category, "stale_code");
});

test("a successful check is never classified as a failure", () => {
  assert.equal(classify(output({ timedOut: true }), { success: true, state: "signed_in", detail: "" }, []).category, "");
});

test("a timeout is reported as a timeout", () => {
  assert.equal(classify(output({ timedOut: true }), { success: false, state: "unconfirmed", detail: "" }, []).category, "timeout");
});

test("Codex -c values are written as TOML", () => {
  assert.equal(toml("x"), '"x"');
  assert.equal(toml(["a", "b"]), '["a", "b"]');
  assert.equal(toml({ "x-api-key": "MAILSLURP_AGENT_KEY" }), '{ "x-api-key" = "MAILSLURP_AGENT_KEY" }');
});

test("addresses, numbers, keys and passwords are masked", () => {
  const text = "agent-1@mailslurp.biz +14155550100 sk_live_abc123 0b5d1f3a-1111-2222-3333-444455556666 Bench-a1b2-7! Nw-0a1b2c-9!";
  const masked = mask(text);
  for (const secret of ["agent-1@mailslurp.biz", "+14155550100", "sk_live_abc123", "0b5d1f3a-1111", "Bench-a1b2-7!", "Nw-0a1b2c-9!"]) {
    assert.ok(!masked.includes(secret), `${secret} should be masked: ${masked}`);
  }
});
