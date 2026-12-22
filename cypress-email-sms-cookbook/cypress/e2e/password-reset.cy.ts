// Recipe: request a password reset, follow the emailed link, set a new password,
// then prove the old password stops working and the link can't be reused.
import type { InboxDto } from "mailslurp-client";
import { API } from "../support/timeouts";
import { pickLink } from "../support/messages";
import { newPassword } from "../support/northwind";

//<gen>cypress_cookbook_password_reset
describe("password reset", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox");
  });

  it("resets the password from the emailed link", function () {
    const inbox: InboxDto = this.inbox;
    const appOrigin = new URL(Cypress.config("baseUrl")!).origin;
    const password = newPassword();

    cy.createVerifiedAccount(inbox).as("account");
    cy.signOut();

    cy.visit("/forgot-password");
    cy.get("#email").type(inbox.emailAddress);
    cy.clickAndNoteTime("Send reset link")
      .then((since) => {
        cy.contains("[role=status]", "we've emailed a link");
        return cy.waitForEmail({ inbox, subject: "Reset your Northwind Tickets password", since, label: "password reset" });
      })
      .then((email) => cy.mailslurp().then(API, (mailslurp) => mailslurp.emailController.getEmailLinks({ emailId: email.id })))
      .then(({ links }) => {
        const link = pickLink(links ?? [], { origin: appOrigin, pathname: /^\/api\/auth\/reset-password\/[\w-]+$/ });
        cy.wrap(link.href, { log: false }).as("link");
      });

    cy.get<string>("@link").then((href) => cy.visit(href));
    cy.contains("h1", "Choose a new password");
    cy.get("#password").type(password, { log: false });
    cy.get("#confirm").type(password, { log: false });
    cy.contains("button", "Save new password").click();
    cy.contains("[role=status]", "Your password has been changed. Sign in with your new password.");

    cy.get<{ password: string }>("@account").then(({ password: oldPassword }) => cy.signIn(inbox.emailAddress, oldPassword));
    cy.contains("[role=alert]", "That email and password do not match an account.");

    cy.signIn(inbox.emailAddress, password);
    cy.location("pathname").should("eq", "/account");

    // A reset link works once.
    cy.get<string>("@link").then((href) => cy.visit(href, { failOnStatusCode: false }));
    cy.contains("h1", "This reset link has expired");
  });
});
//</gen>
