// The Cypress runner after a passing sign-up test, with its command log around the email
// wait. The address is typed without logging; it and the inbox id are masked just before
// the screenshot.
import type { InboxDto } from "mailslurp-client";
import { extractCode } from "../cypress/support/messages";
import { newPassword } from "../cypress/support/northwind";
import { maskAddresses, maskCommandLog } from "./mask";

let masked: string[] = [];

describe("sign-up email code", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox");
  });

  it("confirms the account with the emailed code", function () {
    const inbox: InboxDto = this.inbox;
    masked = [inbox.emailAddress, inbox.id]; // the inbox id appears in logged API URLs
    cy.visit("/sign-up");
    cy.get("#name").type("Ada Lovelace");
    cy.get("#email").type(inbox.emailAddress, { log: false });
    cy.get("#password").type(newPassword(), { log: false });
    cy.clickAndNoteTime("Create account")
      .then((since) => cy.waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" }))
      .then((email) => cy.submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ })));

    cy.location("pathname").should("eq", "/account");
    cy.contains(".status-on", "Verified");
  });

  after(() => {
    cy.screenshot("runner-signup", {
      capture: "runner",
      overwrite: true,
      onBeforeScreenshot() {
        const top = window.top!.document;
        maskAddresses(top, masked); // the URL bar
        for (const frame of Array.from(top.querySelectorAll("iframe"))) {
          const doc = frame.contentDocument;
          if (!doc?.body) continue;
          maskAddresses(doc, masked);
          if (frame.id === "reporter-frame") {
            maskCommandLog(doc, masked);
            // Show the steps around the email wait rather than the end of the log.
            doc.querySelector(".command-name-waitForEmail")?.scrollIntoView({ block: "center" });
          }
        }
      },
    });
  });
});
