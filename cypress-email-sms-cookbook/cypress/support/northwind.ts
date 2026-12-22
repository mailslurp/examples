// Page steps for the Northwind Tickets demo app. Swap these for your own app's selectors;
// the email and SMS parts of each recipe stay the same.
import type { InboxDto } from "mailslurp-client";
import { extractCode } from "./messages";

declare global {
  namespace Cypress {
    interface Chainable {
      signUp(details: { name: string; email: string; password: string }): Chainable<Date>;
      submitEmailCode(code: string): Chainable<void>;
      createVerifiedAccount(inbox: InboxDto, name?: string): Chainable<{ password: string }>;
      signIn(email: string, password: string): Chainable<void>;
      signOut(): Chainable<void>;
      clickAndNoteTime(label: string): Chainable<Date>;
    }
  }
}

export const newPassword = () => `Nw-${crypto.randomUUID()}`;

//<gen>cypress_cookbook_click_and_note_time
// Cypress queues commands before running them, so `new Date()` written in the test body
// is the time the test was queued, not the time of the click. Take it inside the chain,
// just before the click that sends the message, and pass it to the wait as `since`.
Cypress.Commands.add("clickAndNoteTime", (label: string) => {
  let since: Date;
  cy.then(() => {
    since = new Date();
  });
  cy.contains("button", label).click();
  return cy.then(() => since);
});
//</gen>

//<gen>cypress_cookbook_sign_up_steps
Cypress.Commands.add("signUp", ({ name, email, password }) => {
  cy.visit("/sign-up");
  cy.get("#name").type(name);
  cy.get("#email").type(email);
  cy.get("#password").type(password, { log: false });
  return cy.clickAndNoteTime("Create account").then((since) => {
    cy.contains("h1", "Check your email");
    return cy.wrap(since, { log: false });
  });
});

Cypress.Commands.add("submitEmailCode", (code: string) => {
  cy.get("#code").clear().type(code);
  cy.contains("button", "Verify email").click();
});
//</gen>

/** Sign up and verify, leaving the browser signed in. Used by recipes that need an account first. */
Cypress.Commands.add("createVerifiedAccount", (inbox: InboxDto, name = "Ada Lovelace") => {
  const password = newPassword();
  return cy
    .signUp({ name, email: inbox.emailAddress, password })
    .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
    .then((email) => {
      cy.submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ }));
      cy.location("pathname").should("eq", "/account");
      return cy.wrap({ password }, { log: false });
    });
});

Cypress.Commands.add("signIn", (email: string, password: string) => {
  cy.visit("/sign-in");
  cy.get("#email").type(email);
  cy.get("#password").type(password, { log: false });
  cy.contains("button", "Sign in").click();
});

Cypress.Commands.add("signOut", () => {
  cy.contains("button", "Sign out").click();
  cy.contains("h1", "Sign in");
});
