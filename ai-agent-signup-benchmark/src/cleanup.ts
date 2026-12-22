// Delete benchmark inboxes and agent keys left behind by an interrupted run.
//   npx tsx src/cleanup.ts [--older-than-min 30]
// Only items older than the limit are deleted, so a batch that is still running is not disturbed.
import { parseArgs } from "node:util";
import { loadEnvFiles, requireEnv } from "./env.js";
import { API_URL, deleteAgentKey, mailslurp } from "./mailslurp.js";

loadEnvFiles();
const { values } = parseArgs({ options: { "older-than-min": { type: "string", default: "30" } } });
const cutoff = Date.now() - Number(values["older-than-min"]) * 60_000;
const old = (createdAt?: Date | string) => createdAt !== undefined && new Date(createdAt).getTime() < cutoff;

const ms = mailslurp();
let page = 0;
let deletedInboxes = 0;
for (;;) {
  const result = await ms.inboxController.getAllInboxes({ page, size: 100 });
  const stale = (result.content ?? []).filter((inbox) => inbox.name?.startsWith("agent-bench-") && old(inbox.createdAt));
  for (const inbox of stale) {
    await ms.deleteInbox(inbox.id);
    deletedInboxes += 1;
  }
  if (result.last || !result.content?.length) break;
  page += stale.length ? 0 : 1;
}

type Key = { id: string; agentName?: string; createdAt?: string };
const keys = (await (await fetch(`${API_URL}/account/agent-api-keys`, { headers: { "x-api-key": requireEnv("MAILSLURP_API_KEY") } })).json()) as Key[];
const staleKeys = keys.filter((key) => key.agentName?.startsWith("bench-") && old(key.createdAt));
for (const key of staleKeys) await deleteAgentKey(key.id);
console.log(`Deleted ${deletedInboxes} inboxes and ${staleKeys.length} agent keys older than ${values["older-than-min"]} minutes.`);
