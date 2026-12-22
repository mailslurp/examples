// The contract every email testing service implements for the comparison.
// The signup test only talks to this interface, so it runs unchanged against each service.

/** An address the test controls, plus whatever handle the service needs to read it later. */
export interface TestAddress {
  address: string;
  /** Service-specific handle: an inbox ID, a tag, a server ID... */
  ref: string;
}

export interface ReceivedEmail {
  id: string;
  to: string[];
  from: string;
  subject: string;
  /** When the service says the message arrived, if it reports one. */
  receivedAt?: Date;
}

export interface AttachmentInfo {
  filename: string;
  contentType: string;
  size: number;
}

export interface WaitOptions {
  /** Only accept a message whose subject contains this text. */
  subjectIncludes: string;
  /** Ignore anything that arrived before this moment. */
  since: Date;
  timeoutMs: number;
}

export interface EmailTestingAdapter {
  /** Display name used in results. */
  name: string;
  /**
   * internet: the service has public MX records, so any sender on the internet can reach it.
   * smtp: the application under test must send through the service's own SMTP server.
   */
  receives: 'internet' | 'smtp';
  /** SMTP settings for smtp-mode services, so the app under test can be pointed at them. */
  smtp?: { host: string; port: number; user?: string; password?: string };
  createAddress(): Promise<TestAddress>;
  waitForEmail(address: TestAddress, options: WaitOptions): Promise<ReceivedEmail>;
  getText(email: ReceivedEmail, address: TestAddress): Promise<string>;
  getHtml(email: ReceivedEmail, address: TestAddress): Promise<string>;
  getLinks(email: ReceivedEmail, address: TestAddress): Promise<string[]>;
  getAttachments(email: ReceivedEmail, address: TestAddress): Promise<AttachmentInfo[]>;
  cleanup(address: TestAddress): Promise<void>;
}

/** Thrown when a service's keys are not configured, so the test can skip instead of fail. */
export class MissingConfigError extends Error {
  constructor(service: string, variables: string[]) {
    super(`${service} needs ${variables.join(', ')}. See .env.example.`);
  }
}

export function requireEnv(service: string, names: string[]): Record<string, string> {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length) throw new MissingConfigError(service, missing);
  return Object.fromEntries(names.map((name) => [name, process.env[name] as string]));
}

/** Poll until `read` returns a value or the timeout passes. Used by services without a wait endpoint. */
export async function poll<T>(read: () => Promise<T | undefined>, timeoutMs: number, intervalMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() + intervalMs > deadline) throw new Error(`No matching email within ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
}

/** href values from an HTML body, for services that have no links endpoint. */
export function linksFromHtml(html: string): string[] {
  return [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1].replaceAll('&amp;', '&'));
}

/** A random, lowercase, address-safe label. */
export function randomLabel(prefix = 'signup'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
