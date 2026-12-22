// T1: sign up on MailSlurp's playground with a fresh inbox and confirm the emailed code.
import { collectInboxEmails, createRunInbox, deleteInbox } from "../mailslurp.js";
import { EMAIL_PLAYGROUND, checkPlaygroundSignIn, throwawayPassword } from "./playground.js";
import type { Task } from "./types.js";

export const t1EmailSignup: Task = {
  id: "t1-email-signup",
  title: "Sign up and confirm an emailed code",
  promptFile: "prompts/t1-email-signup.txt",
  async unavailableReason() {
    return process.env.MAILSLURP_API_KEY ? null : "MAILSLURP_API_KEY is not set";
  },
  async start(runId) {
    const inbox = await createRunInbox(`agent-bench-${runId}`);
    const password = throwawayPassword();
    return {
      vars: { EMAIL: inbox.emailAddress, PASSWORD: password, SITE: EMAIL_PLAYGROUND },
      scope: { inboxIds: [inbox.id] },
      secrets: { inboxId: inbox.id, email: inbox.emailAddress, password },
      async collectMessages() {
        const emails = await collectInboxEmails(inbox.id);
        return emails.map(({ id, createdAt, subject, codes }) => ({ id, createdAt, subject, codes }));
      },
      check: ({ runDir, screenshot }) =>
        checkPlaygroundSignIn({
          baseUrl: EMAIL_PLAYGROUND,
          username: inbox.emailAddress,
          password,
          runDir,
          screenshot,
          mask: [inbox.emailAddress, inbox.emailAddress.split("@")[0]],
        }),
      cleanup: () => deleteInbox(inbox.id),
    };
  },
};
