import { test as base, expect, type TestInfo } from "@playwright/test";
import {
  MailSlurp,
  MatchOptionFieldEnum,
  MatchOptionShouldEnum,
  type Email,
  type InboxDto,
} from "mailslurp-client";
import { APP_URL } from "../playwright.config";

// How long to wait for a message. Match it to your app: a code that arrives after
// it has expired is a failure, not a slow pass. The demo app's codes last 5 minutes.
export const EMAIL_TIMEOUT_MS = Number(process.env.EMAIL_TIMEOUT_MS ?? 60_000);
export const SMS_TIMEOUT_MS = Number(process.env.SMS_TIMEOUT_MS ?? 30_000);

type Wait = { kind: "email" | "sms" | "totp"; label: string; waitMs: number; deliveryMs?: number };

/** Keep each wait in the report, so slow deliveries show up next to the test that waited. */
export function recordWait(testInfo: TestInfo, { kind, label, waitMs, deliveryMs }: Wait) {
  const delivered = deliveryMs === undefined ? "" : `, delivered ${deliveryMs} ms after the action`;
  testInfo.annotations.push({ type: "wait", description: `${kind} ${label}: waited ${waitMs} ms${delivered}` });
}

export type Mail = {
  /** Wait for the first unread email in this test's inbox received after `since` whose subject contains `subject`. */
  waitForEmail(options: { subject: string; since: Date; label?: string }): Promise<Email>;
};

export type TestPhone = {
  number: string;
  /** Wait for the next text to this number sent after `since`. */
  waitForSms(options: { since: Date; label?: string }): Promise<{ to: string; body: string; sentAt: string }>;
};

//<gen>cookbook_fixtures
export const test = base.extend<{ inbox: InboxDto; mail: Mail; phone: TestPhone }, { mailslurp: MailSlurp }>({
  // One API client per worker.
  mailslurp: [
    async ({}, use) => {
      const apiKey = process.env.MAILSLURP_API_KEY;
      if (!apiKey) throw new Error("Set MAILSLURP_API_KEY (a repository secret in CI).");
      await use(new MailSlurp({ apiKey }));
    },
    { scope: "worker" },
  ],

  // A new inbox for every test: parallel workers never read each other's mail.
  inbox: async ({ mailslurp }, use, testInfo) => {
    const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 15 * 60_000 });
    try {
      await use(inbox);
    } finally {
      // Runs after a failure too. Attach what actually arrived, then delete the inbox.
      if (testInfo.status !== testInfo.expectedStatus) {
        const received = await mailslurp.inboxController.getEmails({ inboxId: inbox.id }).catch(() => []);
        await testInfo.attach("received-emails.json", {
          contentType: "application/json",
          body: JSON.stringify(received.map(({ subject, from, createdAt }) => ({ subject, from, createdAt })), null, 2),
        });
      }
      await mailslurp.deleteInbox(inbox.id);
    }
  },

  mail: async ({ mailslurp, inbox }, use, testInfo) => {
    await use({
      async waitForEmail({ subject, since, label = subject }) {
        const started = Date.now();
        const email = await mailslurp.waitController
          .waitForMatchingFirstEmail({
            inboxId: inbox.id,
            since,
            unreadOnly: true,
            timeout: EMAIL_TIMEOUT_MS,
            matchOptions: {
              matches: [{ field: MatchOptionFieldEnum.SUBJECT, should: MatchOptionShouldEnum.CONTAIN, value: subject }],
            },
          })
          .catch((error) => {
            // The wait endpoint answers 408 when nothing matching arrived in time.
            if (error?.status !== 408) throw error;
            throw new Error(`No email with "${subject}" in the subject reached the test inbox within ${EMAIL_TIMEOUT_MS} ms`);
          });
        expect(email.to, "sent to this test's address").toContain(inbox.emailAddress);
        recordWait(testInfo, {
          kind: "email",
          label,
          waitMs: Date.now() - started,
          deliveryMs: new Date(email.createdAt).getTime() - since.getTime(),
        });
        return email;
      },
    });
  },
//</gen>

  //<gen>cookbook_phone_fixture
  // A unique fictional number (555-01xx is reserved for fiction) per test. The demo app's
  // memory SMS transport keeps texts in its outbox; the test reads them with the outbox token.
  phone: async ({}, use, testInfo) => {
    const area = 201 + Math.floor(Math.random() * 700);
    const number = `+1${area}55501${String(Math.floor(Math.random() * 100)).padStart(2, "0")}`;
    await use({
      number,
      async waitForSms({ since, label = "sms code" }) {
        const started = Date.now();
        const query = new URLSearchParams({ channel: "sms", to: number, since: since.toISOString() });
        while (Date.now() - started < SMS_TIMEOUT_MS) {
          const response = await fetch(`${APP_URL}/__test/outbox?${query}`, {
            headers: { authorization: `Bearer ${process.env.TEST_OUTBOX_TOKEN}` },
          });
          const texts = await response.json();
          if (texts.length) {
            const text = texts.at(-1);
            recordWait(testInfo, {
              kind: "sms",
              label,
              waitMs: Date.now() - started,
              deliveryMs: new Date(text.sentAt).getTime() - since.getTime(),
            });
            return text;
          }
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        throw new Error(`No text to ${number} within ${SMS_TIMEOUT_MS} ms`);
      },
    });
  },
  //</gen>
});

export { expect };
