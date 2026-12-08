import { test as base, expect } from "@playwright/test";
import { MailSlurp, type Email, type InboxDto } from "mailslurp-client";
import { otpLifetimeMs } from "../playwright.config";

type EmailFixtures = {
  mailslurp: MailSlurp;
  inbox: InboxDto;
  /** Wait for the next email after `since` and extract its code. */
  waitForCode: (since: Date) => Promise<{ email: Email; code: string }>;
};

//<gen>gha_email_otp_fixtures
export const test = base.extend<EmailFixtures>({
  mailslurp: async ({}, use) => {
    const apiKey = process.env.MAILSLURP_API_KEY;
    if (!apiKey) throw new Error("Set MAILSLURP_API_KEY (a repository secret in CI)");
    await use(new MailSlurp({ apiKey }));
  },

  // A new inbox for every test, so parallel workers and shards never share one.
  inbox: async ({ mailslurp }, use, testInfo) => {
    const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 30 * 60_000 });
    await use(inbox);

    try {
      if (testInfo.status !== testInfo.expectedStatus) {
        // Save what actually arrived, so a red CI run says "no email" or "wrong email".
        const previews = await mailslurp.inboxController.getEmails({ inboxId: inbox.id });
        const emails = await Promise.all(previews.map((p) => mailslurp.getEmail(p.id)));
        await testInfo.attach("received-emails.json", {
          contentType: "application/json",
          body: JSON.stringify(
            {
              inbox: inbox.emailAddress,
              emails: emails.map(({ id, subject, from, to, createdAt, body }) => ({
                id, subject, from, to, createdAt, body,
              })),
            },
            null,
            2,
          ),
        });
      }
    } finally {
      await mailslurp.deleteInbox(inbox.id);
    }
  },

  waitForCode: async ({ mailslurp, inbox }, use) => {
    await use(async (since) => {
      const email = await mailslurp.waitController
        .waitForLatestEmail({ inboxId: inbox.id, since, unreadOnly: true, timeout: otpLifetimeMs })
        .catch((err) => {
          // The wait endpoint answers 408 when nothing arrived in time.
          if (err?.status !== 408) throw err;
          throw new Error(`No email reached ${inbox.emailAddress} within ${otpLifetimeMs} ms`);
        });
      const result = await mailslurp.emailController.getEmailCodes({ emailId: email.id });
      expect(result.found, `no code in "${email.subject}"`).toBe(true);
      return { email, code: result.code! };
    });
  },
});
//</gen>

export { expect };
