// Recipe: sign up, read the 6-digit code from the verification email and confirm the account.
import type { InboxDto } from "mailslurp-client";
import { API } from "../support/timeouts";
import { extractCode } from "../support/messages";
import { newPassword } from "../support/northwind";

//<gen>cypress_cookbook_signup_code
describe("sign-up email code", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox"); // a fresh address for every test
  });

  it("confirms the account with the emailed code", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Ada Lovelace", email: inbox.emailAddress, password: newPassword() })
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .then((email) => cy.submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ })));

    cy.location("pathname").should("eq", "/account");
    cy.get("[data-testid=account-email]").should("have.text", inbox.emailAddress);
    cy.contains(".status-on", "Verified");
  });
  //</gen>

  //<gen>cypress_cookbook_server_side_code
  it("agrees with MailSlurp's code extractor when told the code format", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Mary Jackson", email: inbox.emailAddress, password: newPassword() })
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .then((email) =>
        // Server-side extraction: no HTML parsing in the test. Give it the length you expect.
        cy
          .mailslurp()
          .then(API, (mailslurp) =>
            mailslurp.emailController.getEmailCodes({ emailId: email.id, extractCodesOptions: { minLength: 6, maxLength: 6 } }),
          )
          .then((result) => {
            expect(result.found).to.equal(true);
            expect(result.code).to.equal(extractCode(email.body ?? "", { label: /verification code is/ }));
          }),
      );
  });
  //</gen>

  //<gen>cypress_cookbook_resend_code
  it("accepts only the latest code after a resend", function () {
    const inbox: InboxDto = this.inbox;
    cy.signUp({ name: "Dorothy Vaughan", email: inbox.emailAddress, password: newPassword() })
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .as("first");

    // A fresh `since`, taken just before the resend click, skips the first email.
    cy.clickAndNoteTime("Send a new code")
      .then((since) => {
        cy.contains("[role=status]", "We sent you a new code.");
        return cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "resent code" });
      })
      .as("second");

    cy.then(function () {
      expect(this.second.id).not.to.equal(this.first.id);
      const oldCode = extractCode(this.first.body, { label: /verification code is/ });
      const newCode = extractCode(this.second.body, { label: /verification code is/ });
      expect(newCode).not.to.equal(oldCode);

      cy.submitEmailCode(oldCode);
      cy.contains("[role=alert]", "That code is incorrect");
      cy.submitEmailCode(newCode);
      cy.location("pathname").should("eq", "/account");
    });
  });
});
//</gen>
