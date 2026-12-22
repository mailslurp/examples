// Recipe: enrol an authenticator app, then sign in with a TOTP code.
// A MailSlurp virtual TOTP device stands in for the phone app.
import type { InboxDto } from "mailslurp-client";
import { API } from "../support/timeouts";

describe("TOTP two-factor", () => {
  //<gen>cypress_cookbook_totp
  beforeEach(() => {
    cy.newInbox().as("inbox").then((inbox) => cy.createVerifiedAccount(inbox)).as("account");
  });

  it("enrols an authenticator and signs in with a TOTP code", function () {
    const inbox: InboxDto = this.inbox;
    const { password } = this.account;

    cy.visit("/account/two-factor");
    cy.get("#password").type(password, { log: false });
    cy.contains("button", "Continue").click();

    // The enrolment page shows a QR code and the same otpauth:// link as text.
    // Give that link to a MailSlurp virtual authenticator.
    cy.get("[data-testid=totp-uri]")
      .invoke("val")
      .should("match", /^otpauth:\/\/totp\//)
      .then((otpAuthUrl) =>
        cy.mailslurp().then(API, (mailslurp) =>
          mailslurp.mfaController.createTotpDeviceForOtpAuthUrl({
            createTotpDeviceOtpAuthUrlOptions: { otpAuthUrl: String(otpAuthUrl) },
          }),
        ),
      )
      .its("id")
      .as("deviceId")
      .then((deviceId) => cy.totpCode(deviceId))
      .as("enrolCode")
      .then((code) => cy.get("#code").type(code));
    cy.contains("button", "Turn on two-factor").click();
    cy.get("[data-testid=two-factor-status]").should("have.text", "On");

    cy.signOut();
    cy.signIn(inbox.emailAddress, password);
    cy.contains("h1", "Two-factor authentication");

    // The enrolment code may still be current. totpCode waits for the next step if so.
    let started = 0;
    cy.then(function () {
      started = Date.now();
      return cy.totpCode(this.deviceId, this.enrolCode);
    }).then((code) => {
      cy.recordWait({ kind: "totp", label: "next totp step", waitMs: Date.now() - started });
      cy.get("#code").type(code);
    });
    cy.contains("button", "Verify").click();
    cy.location("pathname").should("eq", "/account");
  });

  afterEach(function () {
    // Delete the virtual device, even when the test fails.
    if (this.deviceId) cy.mailslurp().then(API, (mailslurp) => mailslurp.mfaController.deleteTotpDevice({ id: this.deviceId }));
  });
  //</gen>
});

describe("offline TOTP generator", () => {
  //<gen>cypress_cookbook_totp_offline_matches
  it("matches the offline generator to the virtual authenticator", () => {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const secret = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => alphabet[b % 32]).join("");
    cy.mailslurp()
      .then(API, (mailslurp) =>
        mailslurp.mfaController
          .createTotpDeviceForBase32SecretKey({ createTotpDeviceBase32SecretKeyOptions: { base32SecretKey: secret } })
          .then((device) => ({ mailslurp, device })),
      )
      .then(({ mailslurp, device }) => {
        for (const at of [new Date(), new Date(Date.now() + 30_000), new Date("2030-01-01T00:00:00Z")]) {
          cy.then(API, () => mailslurp.mfaController.getTotpDeviceCode({ id: device.id, at })).then(({ code }) =>
            cy.task("totp:code", { secret, at: at.toISOString() }).should("equal", code),
          );
        }
        cy.then(API, () => mailslurp.mfaController.deleteTotpDevice({ id: device.id }));
      });
  });
  //</gen>
});
