// MailSlurp from Node through cy.task: the API key stays in the Cypress config process
// and never reaches the browser. Arguments and results cross as JSON, so dates arrive
// as ISO strings. cypress/e2e/signup-with-tasks.cy.ts uses these.
import { MailSlurp, MatchOptionFieldEnum, MatchOptionShouldEnum } from "mailslurp-client";

export const EMAIL_TIMEOUT_MS = Number(process.env.EMAIL_TIMEOUT_MS ?? 60_000);

//<gen>cypress_cookbook_mailslurp_tasks
export function mailslurpTasks({ apiKey }: { apiKey?: string }) {
  const client = () => {
    if (!apiKey) throw new Error("Set MAILSLURP_API_KEY before running Cypress (a repository secret in CI).");
    return new MailSlurp({ apiKey });
  };
  return {
    "mailslurp:createInbox": () => client().createInboxWithOptions({ expiresIn: 15 * 60_000 }),

    async "mailslurp:waitForEmail"({ inboxId, subject, since }: { inboxId: string; subject: string; since: string }) {
      const started = Date.now();
      try {
        const email = await client().waitController.waitForMatchingFirstEmail({
          inboxId,
          since: new Date(since),
          unreadOnly: true,
          timeout: EMAIL_TIMEOUT_MS,
          matchOptions: {
            matches: [{ field: MatchOptionFieldEnum.SUBJECT, should: MatchOptionShouldEnum.CONTAIN, value: subject }],
          },
        });
        return { email, waitMs: Date.now() - started };
      } catch (error: any) {
        // The wait endpoint answers 408 when nothing matching arrived in time.
        if (error?.status !== 408) throw error;
        throw new Error(`No email with "${subject}" in the subject reached the test inbox within ${EMAIL_TIMEOUT_MS} ms`);
      }
    },

    async "mailslurp:deleteInbox"(inboxId: string) {
      await client().deleteInbox(inboxId);
      return null; // a task must not resolve with undefined
    },
  };
}
//</gen>
