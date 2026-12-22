// Account-side setup for each run. The harness uses an account API key to create a fresh inbox and a
// scoped agent key that can only read that inbox (or one phone number). The agent only ever sees the
// scoped key, through the MailSlurp MCP server.
import { GetEmailsSortEnum, MailSlurp } from "mailslurp-client";
import { requireEnv } from "./env.js";

export const API_URL = process.env.MAILSLURP_API_URL ?? "https://api.mailslurp.com";
export const MCP_URL = process.env.MAILSLURP_MCP_URL ?? `${API_URL}/mcp`;

const clients = new Map<string, MailSlurp>();
/** A client for the account that owns the run's inbox or phone number. */
export function mailslurp(apiKey = requireEnv("MAILSLURP_API_KEY")): MailSlurp {
  if (!clients.has(apiKey)) clients.set(apiKey, new MailSlurp({ apiKey, basePath: API_URL }));
  return clients.get(apiKey)!;
}

async function accountApi<T>(path: string, init: RequestInit = {}, apiKey = requireEnv("MAILSLURP_API_KEY")): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "x-api-key": apiKey,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(`${init.method ?? "GET"} ${path} failed with ${response.status}: ${await response.text()}`);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

//<gen>agent_bench_scoped_key
export type AgentKey = { id: string; rawKeyValue: string };

/**
 * A key that can read one inbox and/or the SMS of one phone number, and nothing else. The
 * authenticator role (virtual TOTP devices) is account-wide by design, so it is used on its own.
 */
export async function createScopedAgentKey(options: {
  agentName: string;
  inboxIds?: string[];
  phoneNumberIds?: string[];
  role?: "AGENT_READ_ONLY" | "AGENT_TOTP_MANAGER";
  /** Account API key of the account that owns the inbox or phone number. */
  accountApiKey?: string;
}): Promise<AgentKey> {
  return accountApi<AgentKey>("/account/agent-api-keys", {
    method: "POST",
    body: JSON.stringify({
      agentName: options.agentName,
      role: options.role ?? "AGENT_READ_ONLY",
      accountWide: options.role === "AGENT_TOTP_MANAGER",
      inboxIds: options.inboxIds ?? [],
      inboxTags: [],
      phoneNumberIds: options.phoneNumberIds ?? [],
      phoneNumberPermissions: options.phoneNumberIds?.length ? ["READ_SMS"] : [],
    }),
  }, options.accountApiKey);
}

export async function deleteAgentKey(id: string, accountApiKey?: string) {
  await accountApi(`/account/agent-api-keys/${id}`, { method: "DELETE" }, accountApiKey);
}
//</gen>

export async function createRunInbox(name: string) {
  return mailslurp().createInboxWithOptions({ name, expiresIn: 60 * 60_000 });
}

export type ReceivedEmail = {
  id: string;
  subject: string | null;
  from: string | null;
  createdAt: string;
  codes: string[];
};

/** Everything that reached the inbox, with the codes in each message, for the failure analysis. */
export async function collectInboxEmails(inboxId: string): Promise<ReceivedEmail[]> {
  const ms = mailslurp();
  const previews = await ms.inboxController.getEmails({ inboxId, sort: GetEmailsSortEnum.ASC });
  const emails: ReceivedEmail[] = [];
  for (const preview of previews) {
    const result = await ms.emailController.getEmailCodes({ emailId: preview.id }).catch(() => undefined);
    const codes = new Set<string>();
    if (result?.code) codes.add(result.code);
    for (const candidate of result?.candidates ?? []) codes.add(candidate.code);
    emails.push({
      id: preview.id,
      subject: preview.subject ?? null,
      from: preview.from ?? null,
      createdAt: new Date(preview.createdAt).toISOString(),
      codes: [...codes],
    });
  }
  return emails;
}

export async function deleteInbox(inboxId: string) {
  await mailslurp().deleteInbox(inboxId);
}
