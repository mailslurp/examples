// Recipe: a real SMS to a real number. MailSlurp's SMS Playground signs up with a phone number and
// texts a verification code through AWS. The test reads that text from a MailSlurp phone number,
// so no physical phone or SMS provider account is needed.
//
// Needs MAILSLURP_SMS_API_KEY: an API key for an account that has a US phone number (optionally
// pin one with MAILSLURP_PHONE_ID). Without it the test is skipped, and its title says why.
//
// Status: not yet run against a real number (no key with a phone number was available when it was
// written). It type-checks, and the skip path runs in every suite run.
import { $, browser, expect } from "@wdio/globals";
import { GetPhoneNumbersPhoneCountryEnum, MailSlurp, SmsMatchOptionFieldEnum, SmsMatchOptionShouldEnum } from "mailslurp-client";
import type { PhoneNumberDto } from "mailslurp-client";
import { extractCode } from "../support/messages.ts";
import { SMS_TIMEOUT_MS } from "../support/timeouts.ts";
import { recordWait } from "../support/timings.ts";

const PLAYGROUND = "https://playground-sms.mailslurp.com";
const smsApiKey = process.env.MAILSLURP_SMS_API_KEY;

//<gen>wdio_cookbook_sms_real_number
describe("SMS code to a real phone number", () => {
  const title = "signs up with the code texted to a MailSlurp number";
  // Without a key the test is reported as skipped, with the reason in its title.
  (smsApiKey ? it : it.skip)(smsApiKey ? title : `${title} (set MAILSLURP_SMS_API_KEY to run it)`, async () => {
    // A second client, for the account that owns the number.
    const sms = new MailSlurp({ apiKey: smsApiKey! });
    const phone = await findTestPhone(sms, process.env.MAILSLURP_PHONE_ID);
    const password = "test-password-123"; // fixed, so a later run can remove an account this run leaves
    await removeLeftoverUser(phone.phoneNumber, password);

    await browser.url(PLAYGROUND);
    await $("[data-test=sign-in-create-account-link]").click();
    // The form takes the national number; the dial-code picker supplies +1.
    await $("[data-test=phone-number-input]").setValue(phone.phoneNumber.replace(/^\+1/, ""));
    await $("[data-test=sign-up-non-phone-number-input]").setValue(password, { mask: true });
    const createAccount = await $("[data-test=sign-up-create-account-button]");
    const since = new Date();
    await createAccount.click();
    await expect($("[data-test=confirm-sign-up-confirmation-code-input]")).toBeDisplayed();

    const started = Date.now();
    const [text] = await sms.waitController.waitForSms({
      waitForSmsConditions: {
        phoneNumberId: phone.id,
        since,
        count: 1,
        timeout: SMS_TIMEOUT_MS,
        matches: [{ field: SmsMatchOptionFieldEnum.BODY, should: SmsMatchOptionShouldEnum.CONTAIN, value: "verification code" }],
      },
    });
    recordWait({
      kind: "sms",
      label: "real sms code",
      strategy: "api-wait",
      waitMs: Date.now() - started,
      deliveryMs: new Date(text.createdAt).getTime() - since.getTime(),
    });
    await $("[data-test=confirm-sign-up-confirmation-code-input]").setValue(extractCode(text.body, { label: /code is/ }));
    await $("[data-test=confirm-sign-up-confirm-button]").click();

    await signIn(phone.phoneNumber, password);
    await expect($("[data-test=greetings-nav]")).toBeDisplayed();
    await deleteSignedInUser(); // free the number for the next run
  });
});
//</gen>

async function findTestPhone(sms: MailSlurp, pinned?: string): Promise<PhoneNumberDto> {
  if (pinned?.trim()) return sms.phoneController.getPhoneNumber({ phoneNumberId: pinned.trim() });
  const { content } = await sms.phoneController.getPhoneNumbers({ phoneCountry: GetPhoneNumbersPhoneCountryEnum.US });
  if (!content?.[0]) throw new Error("This test needs a US phone number in the MailSlurp account.");
  return sms.phoneController.getPhoneNumber({ phoneNumberId: content[0].id });
}

async function signIn(phoneNumber: string, password: string) {
  await $("[data-test=username-input]").setValue(phoneNumber);
  await $("[data-test=sign-in-password-input]").setValue(password, { mask: true });
  await $("[data-test=sign-in-sign-in-button]").click();
}

// The Playground's username is the phone number, so delete any account an earlier run left behind.
async function removeLeftoverUser(phoneNumber: string, password: string) {
  await browser.url(PLAYGROUND);
  await signIn(phoneNumber, password);
  const outcome = await browser.waitUntil(
    async () => {
      if (await $("[data-test=greetings-nav]").isDisplayed()) return "signed in";
      return /User does not exist|Incorrect username or password|not confirmed/i.exec(await $("body").getText())?.[0];
    },
    { timeout: 15_000, timeoutMsg: "The Playground neither signed in nor refused the sign-in" },
  );
  if (outcome === "signed in") await deleteSignedInUser();
  else if (/not confirmed/i.test(outcome)) throw new Error(`${phoneNumber} has an unconfirmed Playground account. Use another number.`);
}

async function deleteSignedInUser() {
  const accessToken = await browser.execute(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error("No signed-in Playground session to delete.");
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const response = await fetch(`${new URL(iss).origin}/`, {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
    body: JSON.stringify({ AccessToken: accessToken }),
  });
  expect(response.status).toBe(200);
}
