// MailSlurp helpers for the specs. Everything here runs in the WebdriverIO worker (Node), not in
// the browser, so the API key never travels over the WebDriver connection or into the page.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { browser, expect } from "@wdio/globals";
import { MailSlurp, MatchOptionFieldEnum, MatchOptionShouldEnum } from "mailslurp-client";
import type { Email, InboxDto } from "mailslurp-client";
import { EMAIL_TIMEOUT_MS } from "./timeouts.ts";
import { recordWait } from "./timings.ts";

//<gen>wdio_cookbook_client
// The key comes from the environment (a repository secret in CI). wdio.conf.ts checks it is set
// before any browser starts, so a missing key fails once, clearly, instead of in every test.
export const mailslurp = new MailSlurp({ apiKey: process.env.MAILSLURP_API_KEY ?? "" });
//</gen>

//<gen>wdio_cookbook_new_inbox
// A new inbox for every test that asks for one. Tests never share an address, so a parallel
// worker, a second CI job or a leftover email from yesterday can't satisfy a wait.
const inboxIds: string[] = [];

export async function newInbox(): Promise<InboxDto> {
  // expiresIn is a safety net: if a run is killed before the afterEach hook, the inbox
  // deletes itself after 15 minutes.
  const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 15 * 60_000 });
  inboxIds.push(inbox.id);
  return inbox;
}

// Registered as a Mocha root hook (test/support/hooks.ts), so it runs after every test, including
// one that failed. That is when you most want to know what the inbox received: save the subjects,
// then delete the inbox.
export async function deleteTestInboxes(test: Mocha.Test | undefined) {
  const ids = inboxIds.splice(0);
  const failed = test?.state === "failed";
  const received: { subject?: string | null; createdAt: Date }[] = [];
  for (const inboxId of ids) {
    if (failed) {
      const emails = await mailslurp.inboxController.getEmails({ inboxId }).catch(() => []);
      received.push(...emails.map(({ subject, createdAt }) => ({ subject, createdAt })));
    }
    await mailslurp.deleteInbox(inboxId);
  }
  if (failed && test) {
    const dir = join("output", "received-emails");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${test.fullTitle().replace(/[^\w .-]+/g, "_")}.json`), JSON.stringify(received, null, 2));
  }
}
//</gen>

type WaitOptions = { inbox: InboxDto; subject: string; since: Date; label?: string };

//<gen>wdio_cookbook_wait_for_email
// Wait for the first unread email to this inbox, received after `since`, whose subject contains
// `subject`. The API holds one request open until the email arrives or its own timeout passes,
// and answers 408 when nothing matching arrived. Turn that into an error that says what was missing.
export async function waitForEmail({ inbox, subject, since, label = subject }: WaitOptions): Promise<Email> {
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
      if (error?.status !== 408) throw error;
      throw new Error(`No email with "${subject}" in the subject reached the test inbox within ${EMAIL_TIMEOUT_MS} ms`);
    });
  expect(email.to).toContain(inbox.emailAddress);
  recordWait({
    kind: "email",
    label,
    strategy: "api-wait",
    waitMs: Date.now() - started,
    deliveryMs: new Date(email.createdAt).getTime() - since.getTime(),
  });
  return email;
}
//</gen>

//<gen>wdio_cookbook_poll_for_email
// The same wait with browser.waitUntil, which retries any async function until it returns
// something truthy. Here it lists the inbox every 250 ms: more requests, but the test sees
// the email within a quarter of a second of its arrival.
export async function pollForEmail({ inbox, subject, since, label = subject }: WaitOptions): Promise<Email> {
  const started = Date.now();
  const preview = await browser.waitUntil(
    async () => {
      const emails = await mailslurp.inboxController.getEmails({ inboxId: inbox.id, since });
      return emails.find((email) => email.subject?.includes(subject) && !email.read);
    },
    {
      timeout: EMAIL_TIMEOUT_MS,
      interval: 250,
      timeoutMsg: `No email with "${subject}" in the subject reached the test inbox within ${EMAIL_TIMEOUT_MS} ms`,
    },
  );
  const email = await mailslurp.getEmail(preview.id); // marks it read, like the wait endpoint
  recordWait({
    kind: "email",
    label,
    strategy: "poll",
    waitMs: Date.now() - started,
    deliveryMs: new Date(email.createdAt).getTime() - since.getTime(),
  });
  return email;
}
//</gen>

//<gen>wdio_cookbook_email_code
// Server-side code extraction. Tell it the length you expect, so other numbers in the email
// (an expiry time, an order number, a postcode in the footer) are not candidates.
export async function emailCode(emailId: string): Promise<string> {
  const result = await mailslurp.emailController.getEmailCodes({
    emailId,
    extractCodesOptions: { minLength: 6, maxLength: 6 },
  });
  if (!result.found || !result.code) throw new Error(`No 6-digit code found in email ${emailId}`);
  return result.code;
}
//</gen>
