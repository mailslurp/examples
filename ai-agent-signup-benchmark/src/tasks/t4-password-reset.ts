// T4: reset a forgotten Northwind Tickets password through an emailed link, then sign in.
import { apiSignIn, createVerifiedAccount, inboxMessages, newRunInbox, northwindUnavailable, removeInbox, result, SITE, stopNorthwind, throwaway } from "./northwind.js";
import type { Task } from "./types.js";

export const t4PasswordReset: Task = {
  id: "t4-password-reset",
  title: "Reset a password with an emailed link",
  promptFile: "prompts/t4-password-reset.txt",
  unavailableReason: northwindUnavailable,
  async start(runId) {
    const inbox = await newRunInbox(runId);
    const oldPassword = throwaway();
    const newPassword = throwaway();
    await createVerifiedAccount(inbox, oldPassword);
    return {
      vars: { EMAIL: inbox.emailAddress, NEW_PASSWORD: newPassword, SITE },
      scope: { inboxIds: [inbox.id] },
      secrets: { inboxId: inbox.id, email: inbox.emailAddress, oldPassword, newPassword },
      collectMessages: () => inboxMessages(inbox.id),
      async check() {
        const withNew = await apiSignIn(inbox.emailAddress, newPassword);
        if (withNew.status === 200) return result(true, "signed_in", "the new password signs in");
        const withOld = await apiSignIn(inbox.emailAddress, oldPassword);
        return withOld.status === 200
          ? result(false, "password_unchanged", "the old password still signs in")
          : result(false, "wrong_password", `neither password signs in (${withNew.status})`);
      },
      cleanup: () => removeInbox(inbox.id),
    };
  },
  teardown: stopNorthwind,
};
