export type ToolCall = {
  /** MCP server name, or "builtin" for a client's own tools. */
  server: string;
  tool: string;
  input?: unknown;
  isError?: boolean;
};

export type TokenUsage = {
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  reasoning?: number;
};

export type AgentRunInput = {
  runDir: string;
  prompt: string;
  timeoutMs: number;
  /** Scoped MailSlurp agent key, passed to the MCP server in the x-api-key header. */
  agentKey: string;
  /** Extra Playwright MCP arguments, for example a capture config. */
  playwrightArgs?: string[];
  /** Extra environment for the Playwright MCP server process. */
  playwrightEnv?: Record<string, string>;
  model?: string;
  /** Called with "server tool" as each tool call starts, for a live log. */
  onToolCall?: (server: string, tool: string) => void;
};

export type AgentRunOutput = {
  exitCode: number | null;
  timedOut: boolean;
  wallMs: number;
  finalMessage: string;
  toolCalls: ToolCall[];
  model?: string;
  tokens: TokenUsage;
  costUsd?: number;
  turns?: number;
  error?: string;
  transcriptFile: string;
};

export type AgentRunner = {
  name: string;
  run(input: AgentRunInput): Promise<AgentRunOutput>;
};

/**
 * The MCP server name both CLIs see. It is not "mailslurp" on purpose: Codex keeps OAuth logins in a
 * shared keyring by server name, and a server with the same name as an OAuth login tries that login
 * instead of the x-api-key header.
 */
export const MAILSLURP_SERVER = "mailslurp_agent";
export const PLAYWRIGHT_SERVER = "playwright";
