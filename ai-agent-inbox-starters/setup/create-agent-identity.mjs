#!/usr/bin/env node
// Give an AI agent its own email address (and optionally a phone number) in MailSlurp, with a
// scoped agent key that can read only those. Run it once per agent, from a trusted machine:
//
//   MAILSLURP_API_KEY=... node setup/create-agent-identity.mjs --name signup-tester [--phone]
//   MAILSLURP_API_KEY=... node setup/create-agent-identity.mjs --delete
//
// It writes the agent's values to .env.agent (readable only by you) and prints the address and
// number. Give the agent MAILSLURP_AGENT_KEY, never your account API key.
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const API = process.env.MAILSLURP_API_URL ?? "https://api.mailslurp.com";
const ENV_FILE = process.env.AGENT_ENV_FILE ?? ".env.agent";
const { values } = parseArgs({
  options: {
    name: { type: "string", default: "my-agent" },
    phone: { type: "boolean", default: false },
    role: { type: "string", default: "AGENT_READ_ONLY" },
    delete: { type: "boolean", default: false },
  },
});

const accountKey = process.env.MAILSLURP_API_KEY;
if (!accountKey) throw new Error("Set MAILSLURP_API_KEY to your account API key.");

async function api(method, path, body) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { "x-api-key": accountKey, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
  return response.status === 204 ? undefined : response.json();
}

if (values.delete) {
  if (!existsSync(ENV_FILE)) throw new Error(`${ENV_FILE} not found.`);
  const saved = Object.fromEntries(readFileSync(ENV_FILE, "utf8").split("\n").filter(Boolean).map((line) => line.split(/=(.*)/s).slice(0, 2)));
  await api("DELETE", `/account/agent-api-keys/${saved.MAILSLURP_AGENT_KEY_ID}`);
  if (saved.AGENT_INBOX_ID) await api("DELETE", `/inboxes/${saved.AGENT_INBOX_ID}`);
  writeFileSync(ENV_FILE, "");
  console.log(saved.AGENT_INBOX_ID ? "Revoked the agent key and deleted the inbox." : "Revoked the agent key.");
  process.exit(0);
}

//<gen>agent_identity_node
// The authenticator role (virtual TOTP devices) is account-wide by design and needs no inbox.
const authenticator = values.role === "AGENT_TOTP_MANAGER";

// 1. Optionally, a phone number the account already has (set MAILSLURP_PHONE_ID to choose one).
let phone;
if (values.phone && !authenticator) {
  phone = process.env.MAILSLURP_PHONE_ID
    ? await api("GET", `/phone/numbers/${process.env.MAILSLURP_PHONE_ID}`)
    : (await api("GET", "/phone/numbers?size=1")).content?.[0];
  if (!phone) throw new Error("No phone number in this account. Add one in MailSlurp first.");
}

// 2. An inbox of the agent's own.
const inbox = authenticator ? undefined : await api("POST", `/inboxes?name=${encodeURIComponent(values.name)}`);

// 3. A key that can read only that inbox and that phone's text messages.
const key = await api("POST", "/account/agent-api-keys", {
  agentName: values.name,
  role: values.role,
  accountWide: authenticator,
  inboxIds: inbox ? [inbox.id] : [],
  inboxTags: [],
  phoneNumberIds: phone ? [phone.id] : [],
  phoneNumberPermissions: phone ? ["READ_SMS"] : [],
});
//</gen>

writeFileSync(
  ENV_FILE,
  [
    `MAILSLURP_AGENT_KEY=${key.rawKeyValue}`,
    `MAILSLURP_AGENT_KEY_ID=${key.id}`,
    inbox ? `AGENT_INBOX_ID=${inbox.id}` : "",
    inbox ? `AGENT_EMAIL=${inbox.emailAddress}` : "",
    phone ? `AGENT_PHONE=${phone.phoneNumber}` : "",
  ].filter(Boolean).join("\n") + "\n",
);
chmodSync(ENV_FILE, 0o600);
if (inbox) console.log(`Agent email: ${inbox.emailAddress}`);
if (phone) console.log(`Agent phone: ${phone.phoneNumber}`);
console.log(`Saved the scoped agent key to ${ENV_FILE}. It is shown only once, so keep that file.`);
