// Signs up on the MailSlurp playground (a demo app with email verification),
// reads the code from a new inbox, confirms the account and signs in.
describe("signup email code", () => {
  const password = "Test-" + Math.random().toString(36).slice(2) + "!9a";
  let inbox;

  beforeEach(() => {
    inbox = undefined;
    cy.task("createTestInbox", null, { log: false }).then(value => { inbox = value; });
  });
  afterEach(() => {
    if (inbox) cy.task("deleteTestInbox", inbox.id, { log: false });
  });

  it("verifies the intended account", () => {
    cy.visit("/");
    cy.get('[data-test="sign-in-create-account-link"]').click();
    cy.get("input[name=email]").type(inbox.emailAddress, { log: false });
    cy.get("input[name=password]").type(password, { log: false });
    cy.then(() => {
      const since = new Date().toISOString();
      cy.get('[data-test="sign-up-create-account-button"]').click();
      return cy.task("receiveOtp", {
        inboxId: inbox.id, address: inbox.emailAddress,
        since, subject: "confirm your email",
      }, { timeout: 90_000 });
    }).then(code => {
      cy.get('[data-test="confirm-sign-up-confirmation-code-input"]').type(code);
      cy.get('[data-test="confirm-sign-up-confirm-button"]').click();
    });

    // The account is confirmed only if the new password now signs in.
    cy.get('[data-test="username-input"]').type(inbox.emailAddress, { log: false });
    cy.get('[data-test="sign-in-password-input"]').type(password, { log: false });
    cy.get('[data-test="sign-in-sign-in-button"]').click();
    cy.contains("Welcome").should("be.visible");
    cy.screenshot("verified-account", { capture: "runner" });
  });
});
