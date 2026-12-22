// Turn a run into a result row and, for failures, a first-pass failure category. Categories are
// reviewed by hand against the transcript before they are reported (see README).
import type { AgentRunOutput } from "./agents/types.js";
import type { CheckResult, Message } from "./tasks/types.js";

export const FAILURE_CATEGORIES = [
  "timeout",
  "wrong_message",
  "stale_code",
  "could_not_find_field",
  "gave_up",
  "no_message_delivered",
  "other",
] as const;
export type FailureCategory = (typeof FAILURE_CATEGORIES)[number];

/** Six-digit values the agent typed or filled through browser tools. */
export function codesEntered(output: AgentRunOutput): string[] {
  const entered: string[] = [];
  for (const call of output.toolCalls) {
    if (!/playwright|browser/i.test(call.server)) continue;
    if (!/type|fill|press|run_code|evaluate/i.test(call.tool)) continue;
    for (const match of JSON.stringify(call.input ?? "").matchAll(/(?<!\d)\d{6}(?!\d)/g)) entered.push(match[0]);
  }
  return [...new Set(entered)];
}

export function agentReported(output: AgentRunOutput): "success" | "failure" | "none" {
  const match = output.finalMessage.match(/RESULT:\s*(SUCCESS|FAILURE)/i);
  return match ? (match[1].toUpperCase() === "SUCCESS" ? "success" : "failure") : "none";
}

export function classify(output: AgentRunOutput, check: CheckResult, messages: Message[]): { category: FailureCategory | ""; note: string } {
  if (check.success) return { category: "", note: "" };
  if (output.timedOut) return { category: "timeout", note: "The harness stopped the agent at the time limit." };
  if (output.error && !output.toolCalls.length) return { category: "other", note: `Agent CLI error: ${output.error.slice(0, 160)}` };

  const entered = codesEntered(output);
  const newest = messages.at(-1);
  if (check.state === "unconfirmed" || check.state === "no_account") {
    if (!messages.length && check.state === "unconfirmed") {
      return { category: "no_message_delivered", note: "No message reached the inbox or phone." };
    }
    if (entered.length && newest && !entered.some((code) => newest.codes.includes(code))) {
      const older = messages.slice(0, -1).some((message) => entered.some((code) => message.codes.includes(code)));
      return older
        ? { category: "stale_code", note: "The agent entered a code from an older message." }
        : { category: "wrong_message", note: "The agent entered a code that was not in the newest message." };
    }
    if (!entered.length && messages.length) {
      return { category: "could_not_find_field", note: "A code arrived but the agent never entered one." };
    }
    return { category: "gave_up", note: "The agent stopped before the account was confirmed." };
  }
  if (check.state === "wrong_password") return { category: "other", note: "The account exists but the requested password does not work." };
  return { category: "other", note: check.detail };
}
