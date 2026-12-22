// The sign-up recipe with MailSlurp called from Node through cy.task instead of the plugin.
// The API key never reaches the browser; everything that crosses is JSON.
import type { Email, InboxDto } from "mailslurp-client";
import { extractCode } from "../support/messages";
import { newPassword } from "../support/northwind";
import { EMAIL_TIMEOUT_MS } from "../support/timeouts";

//<gen>cypress_cookbook_signup_with_tasks
describe("sign-up email code, MailSlurp through cy.task", () => {
  beforeEach(() => {
    cy.task<InboxDto>("mailslurp:createInbox").as("inbox");
  });

  afterEach(function () {
    cy.task("mailslurp:deleteInbox", this.inbox.id);
  });

  it("confirms the account with the emailed code", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Katherine Johnson", email: inbox.emailAddress, password: newPassword() })
      .then((since) =>
        // taskTimeout is 60 s by default: give the task longer than the API's own wait.
        cy.task<{ email: Email; waitMs: number }>(
          "mailslurp:waitForEmail",
          { inboxId: inbox.id, subject: "Verify your email", since: since.toISOString() },
          { timeout: EMAIL_TIMEOUT_MS + 10_000 },
        ).then(({ email, waitMs }) => {
          // Dates arrive as ISO strings after the trip through JSON.
          const deliveryMs = new Date(email.createdAt).getTime() - since.getTime();
          return cy.recordWait({ kind: "email", label: "verification code (task)", waitMs, deliveryMs }).then(() => email);
        }),
      )
      .then((email) => cy.submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ })));

    cy.location("pathname").should("eq", "/account");
    cy.get("[data-testid=account-email]").should("have.text", inbox.emailAddress);
  });
});
//</gen>
