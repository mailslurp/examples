// Recipe: sign in with a texted code, request a new one, and use the latest.
// The demo app's memory SMS transport stands in for an SMS provider, so this runs
// anywhere without a phone. sms-real-number.cy.ts does the same with a real text.
import { extractCode } from "../support/messages";

// A unique fictional number per test (555-01xx is reserved for fiction).
const fictionalNumber = () =>
  `+1${201 + Math.floor(Math.random() * 700)}55501${String(Math.floor(Math.random() * 100)).padStart(2, "0")}`;

//<gen>cypress_cookbook_sms_code
describe("SMS code", () => {
  it("signs in with the latest texted code after a resend", () => {
    const phone = fictionalNumber();
    cy.visit("/sign-in/phone");
    cy.get("#phone").type(phone);
    cy.clickAndNoteTime("Text me a code")
      .then((since) => {
        cy.contains("h1", "Enter the code we texted you");
        return cy.waitForSms({ to: phone, since, label: "sms code" });
      })
      .as("first");

    cy.clickAndNoteTime("Send a new code")
      .then((since) => {
        cy.contains("[role=status]", "We texted you a new code.");
        return cy.waitForSms({ to: phone, since, label: "resent sms code" });
      })
      .as("latest");

    cy.then(function () {
      const oldCode = extractCode(this.first.body, { label: /code is/ });
      const newCode = extractCode(this.latest.body, { label: /code is/ });
      expect(newCode).not.to.equal(oldCode);

      cy.get("#code").type(oldCode);
      cy.contains("button", "Verify and sign in").click();
      cy.contains("[role=alert]", "That code is incorrect");

      cy.get("#code").clear().type(newCode);
      cy.contains("button", "Verify and sign in").click();
      cy.location("pathname").should("eq", "/account");
      cy.get("[data-testid=account-phone]").should("have.text", phone);
    });
  });
});
//</gen>
