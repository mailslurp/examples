import type { FullConfig } from "@playwright/test";
import { MailSlurp } from "mailslurp-client";

// Runs after Playwright has started the app. Creates the inbox the app sends invitations from,
// hands its ID to each copy of the app, and deletes the inbox when the run ends.
export default async function globalSetup(config: FullConfig) {
  const apiKey = process.env.MAILSLURP_API_KEY;
  if (!apiKey) throw new Error("Set MAILSLURP_API_KEY (see README)");
  const mailslurp = new MailSlurp({ apiKey });
  const sender = await mailslurp.createInboxWithOptions({ name: "Demo App", expiresIn: 3_600_000 });
  for (const project of config.projects) {
    const res = await fetch(`${project.use.baseURL}/test/mail-sender`, { method: "POST", body: JSON.stringify({ inboxId: sender.id }) });
    if (!res.ok) throw new Error(`Could not configure the app at ${project.use.baseURL}: ${res.status}`);
  }
  return async () => {
    await mailslurp.deleteInbox(sender.id);
  };
}
