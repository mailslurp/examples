// Custom commands for the email and SMS recipes. MailSlurp calls go through the official
// cypress-mailslurp plugin (cy.mailslurp()), which reads MAILSLURP_API_KEY with cy.env().
import type { Email, InboxDto } from "mailslurp-client";
import { MatchOptionFieldEnum, MatchOptionShouldEnum } from "mailslurp-client";
import { API, EMAIL_TIMEOUT_MS, SMS_TIMEOUT_MS } from "./timeouts";

type Wait = { kind: "email" | "sms" | "totp"; label: string; waitMs: number; deliveryMs?: number };
type Text = { to: string; body: string; sentAt: string };

declare global {
  namespace Cypress {
    interface Chainable {
      newInbox(): Chainable<InboxDto>;
      waitForEmail(options: { inbox: InboxDto; subject: string; since: Date; label?: string }): Chainable<Email>;
      waitForSms(options: { to: string; since: Date; label?: string }): Chainable<Text>;
      totpCode(deviceId: string, previous?: string): Chainable<string>;
      recordWait(wait: Wait): Chainable<null>;
    }
  }
}

/** Keep each wait with the test that waited, so slow deliveries show up in the timings CSV. */
Cypress.Commands.add("recordWait", (wait: Wait) =>
  cy.task("timings:recordWait", { spec: Cypress.spec.relative, test: Cypress.currentTest.titlePath, ...wait }, { log: false }),
);

//<gen>cypress_cookbook_new_inbox
// A new inbox for every test that asks for one. Tests never share an address, so a
// retry, a second CI machine or a leftover email from yesterday can't satisfy a wait.
// The ids live in the spec's memory: if a test's first cy.visit goes to another origin,
// Cypress reloads the spec and starts the test again, so create inboxes after that visit.
const inboxIds: string[] = [];

Cypress.Commands.add("newInbox", () =>
  cy
    .mailslurp()
    .then(API, (mailslurp) => mailslurp.createInboxWithOptions({ expiresIn: 15 * 60_000 }))
    .then((inbox) => {
      inboxIds.push(inbox.id);
      return inbox;
    }),
);

// afterEach runs when a test fails too. Save what the inbox actually received, then delete it.
afterEach(function () {
  const ids = inboxIds.splice(0);
  if (!ids.length) return;
  const failed = this.currentTest?.state === "failed";
  cy.mailslurp()
    .then({ timeout: 30_000 }, async (mailslurp) => {
      const received = [];
      for (const inboxId of ids) {
        if (failed) {
          const emails = await mailslurp.inboxController.getEmails({ inboxId }).catch(() => []);
          received.push(...emails.map(({ subject, from, createdAt }) => ({ subject, from, createdAt })));
        }
        await mailslurp.deleteInbox(inboxId);
      }
      return received;
    })
    .then((received) => {
      if (!failed) return;
      const name = `${Cypress.spec.name} -- ${Cypress.currentTest.title}`.replace(/[^\w .-]+/g, "_");
      cy.task("artifacts:write", { file: `received-emails/${name}.json`, data: received });
    });
});
//</gen>

//<gen>cypress_cookbook_wait_for_email
// Wait for the first unread email to this inbox, received after `since`, whose subject
// contains `subject`. The API holds the request open until the email arrives or its own
// timeout passes; .then gets a slightly longer timeout so the API's clear 408 wins.
Cypress.Commands.add("waitForEmail", ({ inbox, subject, since, label = subject }) => {
  let started = 0;
  return cy
    .mailslurp()
    .then({ timeout: EMAIL_TIMEOUT_MS + 10_000 }, (mailslurp) => {
      started = Date.now();
      return mailslurp.waitController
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
    })
    .then((email) => {
      const waitMs = Date.now() - started;
      const deliveryMs = new Date(email.createdAt).getTime() - since.getTime();
      expect(email.to, "recipients").to.include(inbox.emailAddress);
      Cypress.log({
        name: "waitForEmail",
        message: `${label}: arrived in ${(waitMs / 1000).toFixed(1)} s`,
        consoleProps: () => ({ subject: email.subject, receivedAt: email.createdAt, waitMs, deliveryMs }),
      });
      return cy.recordWait({ kind: "email", label, waitMs, deliveryMs }).then(() => email);
    });
});
//</gen>

//<gen>cypress_cookbook_wait_for_sms
// Texts from the demo app's memory transport, read by a Node task with the outbox token.
// The task polls on its own; Cypress gives it a little longer than its deadline.
Cypress.Commands.add("waitForSms", ({ to, since, label = "sms code" }) =>
  cy
    .task<{ text: Text; waitMs: number }>(
      "northwind:waitForSms",
      { to, since: since.toISOString() },
      { timeout: SMS_TIMEOUT_MS + 5_000 },
    )
    .then(({ text, waitMs }) => {
      const deliveryMs = new Date(text.sentAt).getTime() - since.getTime();
      return cy.recordWait({ kind: "sms", label, waitMs, deliveryMs }).then(() => text);
    }),
);
//</gen>

//<gen>cypress_cookbook_totp_code
// A TOTP code from a MailSlurp virtual authenticator with at least 10 seconds left.
// When the current code has less, the API holds the call until the next step, so it
// gets a longer timeout than other API calls. Many servers accept a code once per
// 30-second step: if the device would return the code that was just used, wait for
// the next step instead of sending one the server refuses.
Cypress.Commands.add("totpCode", (deviceId: string, previous?: string) => {
  const getCode = () =>
    cy
      .mailslurp()
      .then({ timeout: 30_000 }, (mailslurp) => mailslurp.mfaController.getTotpDeviceCode({ id: deviceId, minSecondsUntilExpire: 10 }));
  return getCode().then((current) => {
    if (previous && current.code === previous) {
      cy.wait(new Date(current.expiresAt!).getTime() - Date.now() + 500);
      return getCode().its("code");
    }
    return cy.wrap(current.code, { log: false });
  });
});
//</gen>
