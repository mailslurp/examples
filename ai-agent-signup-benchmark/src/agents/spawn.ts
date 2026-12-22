import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

/** Run the Playwright MCP server from this project's pinned dependency rather than through npx. */
export function playwrightMcpCommand(extraArgs: string[] = []): { command: string; args: string[] } {
  return {
    command: process.execPath,
    args: [join(dirname(require.resolve("@playwright/mcp/package.json")), "cli.js"), "--headless", "--isolated", ...extraArgs],
  };
}

/**
 * A minimal environment for an agent CLI. The child must not inherit this machine's other API keys,
 * or settings from a parent agent session, so only the basics are copied.
 */
export function cleanEnv(extra: Record<string, string | undefined>): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const key of ["HOME", "PATH", "USER", "LOGNAME", "SHELL", "LANG", "TERM", "TMPDIR"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.TMPDIR ??= tmpdir();
  for (const [key, value] of Object.entries(extra)) if (value !== undefined) env[key] = value;
  return env;
}

export type SpawnResult = { exitCode: number | null; timedOut: boolean; wallMs: number };

/** Spawn a process group, write stdout to a file, and kill the whole group on timeout. */
export function runWithTimeout(options: {
  command: string;
  args: string[];
  cwd: string;
  env: NodeJS.ProcessEnv;
  stdoutFile: string;
  stderrFile: string;
  timeoutMs: number;
  onStdoutLine?: (line: string) => void;
}): Promise<SpawnResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(options.command, options.args, {
      cwd: options.cwd,
      env: options.env,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const out = createWriteStream(options.stdoutFile);
    const err = createWriteStream(options.stderrFile);
    let buffer = "";
    child.stdout.on("data", (chunk: Buffer) => {
      out.write(chunk);
      if (!options.onStdoutLine) return;
      buffer += chunk.toString("utf8");
      let index: number;
      while ((index = buffer.indexOf("\n")) >= 0) {
        options.onStdoutLine(buffer.slice(0, index));
        buffer = buffer.slice(index + 1);
      }
    });
    child.stderr.pipe(err);
    let timedOut = false;
    const kill = (signal: NodeJS.Signals) => {
      try {
        if (child.pid) process.kill(-child.pid, signal);
      } catch {
        // already gone
      }
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill("SIGTERM");
      setTimeout(() => kill("SIGKILL"), 5_000).unref();
    }, options.timeoutMs);
    child.on("close", (code) => {
      clearTimeout(timer);
      // Browsers started by the MCP server share the process group; make sure none outlive the run.
      kill("SIGKILL");
      out.end();
      err.end();
      resolve({ exitCode: code, timedOut, wallMs: Date.now() - started });
    });
  });
}
