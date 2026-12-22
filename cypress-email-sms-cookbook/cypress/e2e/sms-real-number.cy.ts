// Recipe: a real SMS to a real number. MailSlurp's SMS Playground signs up with a phone number
// and texts a verification code through AWS. The test reads that text from a MailSlurp phone
// number, so no physical phone or SMS provider account is needed.
//
// Needs MAILSLURP_SMS_API_KEY: an API key for an account that has a US phone number
// (optionally pin one with MAILSLURP_PHONE_ID). Without it the test is skipped.
//
// Status: not yet run against a real number (no key with a phone number was available).
// It type-checks and its leftover-user check was tried on the playground; see README.md.
import { GetPhoneNumbersPhoneCountryEnum, MailSlurp, SmsMatchOptionFieldEnum, SmsMatchOptionShouldEnum } from "mailslurp-client";
import type { PhoneNumberDto } from "mailslurp-client";
import { API } from "../support/timeouts";
import { extractCode } from "../support/messages";

const PLAYGROUND = "https://playground-sms.mailslurp.com";
const SMS_TIMEOUT_MS = 60_000;
const smsKeyPresent = Cypress.expose("smsKeyPresent");

//<gen>cypress_cookbook_sms_real_number
describe("SMS code to a real phone number", () => {
  const title = "signs up with the code texted to a MailSlurp number";
  // Without a key the test shows as pending, and its title says why.
  (smsKeyPresent ? it : it.skip)(smsKeyPresent ? title : `${title} (set MAILSLURP_SMS_API_KEY to run it)`, () => {
    const password = "test-password-123";
    // A second key for the account that owns the number, read with cy.env like the main key.
    cy.env(["MAILSLURP_SMS_API_KEY", "MAILSLURP_PHONE_ID"], { log: false }).then(({ MAILSLURP_SMS_API_KEY, MAILSLURP_PHONE_ID }) =>
      cy.mailslurp({ apiKey: MAILSLURP_SMS_API_KEY! }).then((mailslurp) => {
        cy.then(API, () => findTestPhone(mailslurp, MAILSLURP_PHONE_ID)).then((phone) => {
          removeLeftoverUser(phone.phoneNumber, password);

          cy.visit(PLAYGROUND);
          cy.get("[data-test=sign-in-create-account-link]").click();
          // The form takes the national number; the dial-code picker supplies +1.
          cy.get("[data-test=phone-number-input]").type(phone.phoneNumber.replace(/^\+1/, ""));
          cy.get("[data-test=sign-up-non-phone-number-input]").type(password, { log: false });
          let since: Date;
          cy.then(() => {
            since = new Date();
          });
          cy.get("[data-test=sign-up-create-account-button]").click();
          cy.get("[data-test=confirm-sign-up-confirmation-code-input]").should("be.visible");

          let started = 0;
          cy.then({ timeout: SMS_TIMEOUT_MS + 10_000 }, () => {
            started = Date.now();
            return mailslurp.waitController.waitForSms({
              waitForSmsConditions: {
                phoneNumberId: phone.id,
                since,
                count: 1,
                timeout: SMS_TIMEOUT_MS,
                matches: [{ field: SmsMatchOptionFieldEnum.BODY, should: SmsMatchOptionShouldEnum.CONTAIN, value: "verification code" }],
              },
            });
          }).then(([sms]) => {
            const deliveryMs = new Date(sms.createdAt).getTime() - since.getTime();
            cy.recordWait({ kind: "sms", label: "real sms code", waitMs: Date.now() - started, deliveryMs });
            cy.get("[data-test=confirm-sign-up-confirmation-code-input]").type(extractCode(sms.body, { label: /code is/ }));
          });
          cy.get("[data-test=confirm-sign-up-confirm-button]").click();
          signIn(phone.phoneNumber, password);
          cy.get("[data-test=greetings-nav]").should("be.visible");
          deleteSignedInUser(); // free the number for the next run
        });
      }),
    );
  });
});
//</gen>

async function findTestPhone(mailslurp: MailSlurp, pinned?: string): Promise<PhoneNumberDto> {
  if (pinned?.trim()) return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: pinned.trim() });
  const { content } = await mailslurp.phoneController.getPhoneNumbers({ phoneCountry: GetPhoneNumbersPhoneCountryEnum.US });
  if (!content?.[0]) throw new Error("This test needs a US phone number in the MailSlurp account.");
  return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: content[0].id });
}

function signIn(phoneNumber: string, password: string) {
  cy.get("[data-test=username-input]").type(phoneNumber);
  cy.get("[data-test=sign-in-password-input]").type(password, { log: false });
  cy.get("[data-test=sign-in-sign-in-button]").click();
}

// The playground's username is the phone number, so delete any user an earlier run left behind.
function removeLeftoverUser(phoneNumber: string, password: string) {
  const failed = /User does not exist|Incorrect username or password|not confirmed/i;
  cy.visit(PLAYGROUND);
  signIn(phoneNumber, password);
  cy.get("body", { timeout: 15_000 }).should(($body) => {
    expect($body.find("[data-test=greetings-nav]").length > 0 || failed.test($body.text()), "signed in or refused").to.equal(true);
  });
  cy.get("body").then(($body) => {
    if ($body.find("[data-test=greetings-nav]").length) deleteSignedInUser();
    else if (/not confirmed/i.test($body.text())) throw new Error(`${phoneNumber} has an unconfirmed playground account. Use another number.`);
  });
}

function deleteSignedInUser() {
  cy.window({ log: false }).then((win) => {
    const key = Object.keys(win.localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    const accessToken = key && win.localStorage.getItem(key);
    if (!accessToken) throw new Error("No signed-in playground session to delete.");
    const { iss } = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    cy.request({
      method: "POST",
      url: `${new URL(iss).origin}/`,
      headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
      body: JSON.stringify({ AccessToken: accessToken }),
      log: false,
    });
  });
}
