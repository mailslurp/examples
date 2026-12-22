// Recipe: request a magic link, pick the right link from the email, check where it
// points before visiting it, and confirm it signs in exactly once.
import type { InboxDto } from "mailslurp-client";
import { API } from "../support/timeouts";
import { pickLink } from "../support/messages";

//<gen>cypress_cookbook_magic_link
describe("magic link", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox");
  });

  it("signs in the browser that opens it, once", function () {
    const inbox: InboxDto = this.inbox;
    const appOrigin = new URL(Cypress.config("baseUrl")!).origin;

    cy.visit("/magic-link");
    cy.get("#email").type(inbox.emailAddress);
    cy.clickAndNoteTime("Email me a link")
      .then((since) => {
        cy.contains("[role=status]", "We sent a sign-in link");
        return cy.waitForEmail({ inbox, subject: "Sign in to Northwind Tickets", since, label: "magic link" });
      })
      .then((email) => cy.mailslurp().then(API, (mailslurp) => mailslurp.emailController.getEmailLinks({ emailId: email.id })))
      .then(({ links }) => {
        // The email also links to the home page and help centre; take only the verify link,
        // and refuse it if it points at another host (a wrong base URL is a common bug).
        const link = pickLink(links ?? [], { origin: appOrigin, pathname: "/api/auth/magic-link/verify" });
        expect(link.searchParams.get("callbackURL")).to.equal("/account");
        cy.wrap(link.href, { log: false }).as("link");
      });

    cy.get<string>("@link").then((href) => cy.visit(href));
    cy.location("pathname").should("eq", "/account");
    cy.get("[data-testid=account-email]").should("have.text", inbox.emailAddress);

    // The same link must not sign anyone in again. Drop the session and try it.
    cy.clearAllCookies();
    cy.get<string>("@link").then((href) => cy.visit(href));
    cy.location("search").should("contain", "error=INVALID_TOKEN");
    cy.contains("[role=alert]", "That sign-in link is invalid or has expired.");
  });
});
//</gen>
