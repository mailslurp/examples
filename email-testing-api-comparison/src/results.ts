// Append one JSON line per test run to results/runs.jsonl, for scripts/summarize.mjs.
import { appendFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';

export interface RunRecord {
  service: string;
  app: string;
  /** "sequential", "parallel-8"... set with RUN_LABEL. */
  run: string;
  worker: number;
  repeat: number;
  passed: boolean;
  /** Form submitted to the test holding the email: what the test actually waits. */
  msToEmail?: number;
  /** Form submitted to the service's own receive timestamp (subject to clock differences). */
  msToServiceReceipt?: number;
  /** Whole test, including browser steps and cleanup. */
  msTest?: number;
  recipientMatched?: boolean;
  /** Short hash of the service's message ID, to check no two workers read the same message. */
  messageHash?: string;
  error?: string;
}

const dir = new URL('../results/', import.meta.url);

export function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 12);
}

export function record(row: RunRecord): void {
  mkdirSync(dir, { recursive: true });
  appendFileSync(new URL('runs.jsonl', dir), JSON.stringify({ at: new Date().toISOString(), ...row }) + '\n');
}
