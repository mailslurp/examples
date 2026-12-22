// T3: sign in to an existing Northwind Tickets account with an emailed magic link.
import { createVerifiedAccount, inboxMessages, newRunInbox, northwindUnavailable, removeInbox, result, sessionsFor, SITE, stopNorthwind, throwaway, userByEmail } from "./northwind.js";
import type { Task } from "./types.js";

export const t3MagicLink: Task = {
  id: "t3-magic-link",
  title: "Sign in with an emailed magic link",
  promptFile: "prompts/t3-magic-link.txt",
  unavailableReason: northwindUnavailable,
  async start(runId) {
    const inbox = await newRunInbox(runId);
    const password = throwaway();
    await createVerifiedAccount(inbox, password);
    return {
      vars: { EMAIL: inbox.emailAddress, SITE },
      scope: { inboxIds: [inbox.id] },
      secrets: { inboxId: inbox.id, email: inbox.emailAddress, password },
      collectMessages: () => inboxMessages(inbox.id),
      async check() {
        // Setup left the account with no sessions, so any session now came from the magic link.
        const user = userByEmail(inbox.emailAddress);
        if (!user) return result(false, "no_account", "the account is missing");
        const sessions = sessionsFor(user.id);
        return sessions.length
          ? result(true, "signed_in", `${sessions.length} session(s) created by the sign-in link`)
          : result(false, "not_signed_in", "no session was created");
      },
      cleanup: () => removeInbox(inbox.id),
    };
  },
  teardown: stopNorthwind,
};
