export type CheckResult = {
  /** True only when the harness itself signed in to the confirmed account. */
  success: boolean;
  /** What the independent check found: signed_in, unconfirmed, no_account, wrong_password, error. */
  state: string;
  detail: string;
  screenshot?: string;
};

export type Message = {
  id: string;
  createdAt: string;
  subject?: string | null;
  codes: string[];
};

export type TaskRun = {
  /** Values substituted into the prompt template, such as {{EMAIL}}. */
  vars: Record<string, string>;
  /** Resources the scoped agent key may read, and the account key that owns them (default MAILSLURP_API_KEY). */
  scope: { inboxIds?: string[]; phoneNumberIds?: string[]; role?: "AGENT_READ_ONLY" | "AGENT_TOTP_MANAGER"; accountApiKey?: string };
  /** Private values the checker needs; never printed. */
  secrets: Record<string, string>;
  /** Messages that reached the inbox or phone, collected after the agent finishes. */
  collectMessages(): Promise<Message[]>;
  /** Sign in independently and report what state the account is in. */
  check(options: { runDir: string; screenshot: boolean }): Promise<CheckResult>;
  cleanup(): Promise<void>;
};

export type Task = {
  id: string;
  title: string;
  promptFile: string;
  /** null when the task can run, otherwise the reason it cannot. */
  unavailableReason(): Promise<string | null>;
  start(runId: string): Promise<TaskRun>;
  /** Stop anything the task started for the whole batch, such as a local app. */
  teardown?(): Promise<void>;
};
