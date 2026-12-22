// Takes the screenshots used in the guide: the app mid-flow and the received emails.
// runner-signup.cy.ts takes the runner. Addresses are masked before each screenshot.
import type { InboxDto } from "mailslurp-client";
import { extractCode } from "../cypress/support/messages";
import { newPassword } from "../cypress/support/northwind";
import { maskAddresses } from "./mask";

const maskEverywhere = (addresses: string[]) =>
  cy.window({ log: false }).then((win) => {
    maskAddresses(win.document, addresses);
    maskAddresses(win.top!.document, addresses);
  });

describe("guide screenshots", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox");
  });

  it("app with the emailed code entered", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Ada Lovelace", email: inbox.emailAddress, password: newPassword() })
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .as("email")
      .then((email) => {
        const code = extractCode(email.body ?? "", { label: /verification code is/ });
        cy.get("#code").type(code);
        maskEverywhere([inbox.emailAddress]);
        cy.get(".panel").screenshot("app-verify-email-code-entered", { overwrite: true });
        cy.contains("button", "Verify email").click();
      });
    cy.location("pathname").should("eq", "/account");
    cy.get("[data-testid=account-email]").should("have.text", inbox.emailAddress);
  });

  it("verification email", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Ada Lovelace", email: inbox.emailAddress, password: newPassword() })
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .then((email) => {
        cy.document({ log: false }).invoke({ log: false }, "write", email.body);
        maskEverywhere([inbox.emailAddress]);
        cy.get("body > table").screenshot("email-verification-code", { overwrite: true });
      });
  });

  it("receipt email", function () {
    const inbox: InboxDto = this.inbox;
    cy.createVerifiedAccount(inbox);
    cy.get("[data-testid=order-number]").invoke("text").as("orderNumber");
    cy.clickAndNoteTime("Email my receipt")
      .then((since) =>
        cy.get<string>("@orderNumber").then((n) => cy.waitForEmail({ inbox, subject: `(order ${n})`, since, label: "receipt" })),
      )
      .then((email) => {
        cy.document({ log: false }).invoke({ log: false }, "write", email.body);
        maskEverywhere([inbox.emailAddress]);
        cy.get("body > table").screenshot("email-receipt", { overwrite: true });
      });
  });
});
