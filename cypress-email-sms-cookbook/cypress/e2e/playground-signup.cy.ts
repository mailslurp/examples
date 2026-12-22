// Recipe: a real third-party sender. MailSlurp's Playground is a demo app whose sign-up is
// handled by Amazon Cognito, so the confirmation email comes from AWS, not from code in this
// repository. The test confirms the account with that code, signs in, then deletes the user.
import type { InboxDto } from "mailslurp-client";
import { extractCode } from "../support/messages";

const PLAYGROUND = "https://playground.mailslurp.com";

//<gen>cypress_cookbook_playground_signup
describe("sign-up on a third-party app (Amazon Cognito)", () => {
  it("confirms the sign-up with the emailed code", function () {
    const password = `Pg-${crypto.randomUUID()}`;

    // Visit before creating the inbox. When a test's first visit goes to a different
    // origin than the previous test's, Cypress reloads and starts the test again, so
    // anything created before that visit (in beforeEach too) would be created twice.
    cy.visit(PLAYGROUND);
    cy.newInbox().as("inbox");

    cy.then(function () {
      const inbox: InboxDto = this.inbox;
      cy.get("[data-test=sign-in-create-account-link]").click();
      cy.get("input[name=email]").type(inbox.emailAddress);
      cy.get("input[name=password]").type(password, { log: false });
      cy.clickAndNoteTime("Create Account")
        .then((since) => {
          cy.get("[data-test=confirm-sign-up-confirmation-code-input]").should("be.visible");
          return cy.waitForEmail({ inbox, subject: "confirm your email", since, label: "cognito code" });
        })
        .then((email) => cy.get("[data-test=confirm-sign-up-confirmation-code-input]").type(extractCode(email.body ?? "", { label: /code is/ })));
      cy.get("[data-test=confirm-sign-up-confirm-button]").click();

      cy.get("[data-test=username-input]").type(inbox.emailAddress);
      cy.get("[data-test=sign-in-password-input]").type(password, { log: false });
      cy.get("[data-test=sign-in-sign-in-button]").click();
      cy.get("[data-test=greetings-nav]").should("be.visible");
    });

    cy.window({ log: false }).then((win) => deleteCognitoUser(cognitoAccessToken(win))); // leave nothing behind
  });
  //</gen>

  //<gen>cypress_cookbook_playground_origin
  // When your app sends people to a hosted sign-up page (Cognito, Auth0 and others offer
  // one), the test crosses origins. Navigation just works; commands that touch the other
  // origin's page go inside cy.origin, which gets values through args. The email wait is
  // an API call, so it stays outside.
  it("crosses from your app to a hosted sign-up page with cy.origin", function () {
    const password = `Pg-${crypto.randomUUID()}`;

    cy.visit("/"); // the app under test is the test's first origin
    cy.newInbox().as("inbox");
    cy.visit(PLAYGROUND); // as a "Sign up" link to the hosted page would

    cy.then(function () {
      const inbox: InboxDto = this.inbox;
      const args = { email: inbox.emailAddress, password };

      cy.origin(PLAYGROUND, { args }, ({ email, password }) => {
        cy.get("[data-test=sign-in-create-account-link]").click();
        cy.get("input[name=email]").type(email);
        cy.get("input[name=password]").type(password, { log: false });
      });
      cy.then(() => new Date()).as("since");
      cy.origin(PLAYGROUND, () => {
        cy.get("[data-test=sign-up-create-account-button]").click();
        cy.get("[data-test=confirm-sign-up-confirmation-code-input]").should("be.visible");
      });

      cy.get<Date>("@since")
        .then((since) => cy.waitForEmail({ inbox, subject: "confirm your email", since, label: "cognito code (cy.origin)" }))
        .then((email) => {
          const code = extractCode(email.body ?? "", { label: /code is/ });
          cy.origin(PLAYGROUND, { args: { ...args, code } }, ({ email, password, code }) => {
            cy.get("[data-test=confirm-sign-up-confirmation-code-input]").type(code);
            cy.get("[data-test=confirm-sign-up-confirm-button]").click();
            cy.get("[data-test=username-input]").type(email);
            cy.get("[data-test=sign-in-password-input]").type(password, { log: false });
            cy.get("[data-test=sign-in-sign-in-button]").click();
            cy.get("[data-test=greetings-nav]").should("be.visible");
          });
        });
    });

    // Read the session token on the hosted page, then delete the user from the test.
    cy.origin(PLAYGROUND, () =>
      cy.window({ log: false }).then((win) => {
        const key = Object.keys(win.localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
        return key ? win.localStorage.getItem(key) : null;
      }),
    ).then((token) => deleteCognitoUser(token as string | null));
  });
});
//</gen>

function cognitoAccessToken(win: Window) {
  const key = Object.keys(win.localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
  return key ? win.localStorage.getItem(key) : null;
}

// Cognito's DeleteUser call, with the access token the playground stored at sign-in.
function deleteCognitoUser(accessToken: string | null) {
  if (!accessToken) throw new Error("No signed-in playground session to delete.");
  const { iss } = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  cy.request({
    method: "POST",
    url: `${new URL(iss).origin}/`,
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
    body: JSON.stringify({ AccessToken: accessToken }),
    log: false,
  })
    .its("status")
    .should("eq", 200);
}
