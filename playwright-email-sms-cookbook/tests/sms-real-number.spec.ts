// Recipe: a real SMS to a real number. MailSlurp's SMS Playground signs up with a phone
// number and texts a verification code through AWS. The test reads that text from a
// MailSlurp phone number, so no physical phone or SMS provider account is needed.
//
// Needs MAILSLURP_SMS_API_KEY: an API key for an account that has a US phone number
// (optionally pin one with MAILSLURP_PHONE_ID). Without it the test is skipped.
import { test, expect } from "@playwright/test";
import {
  GetPhoneNumbersPhoneCountryEnum,
  MailSlurp,
  SmsMatchOptionFieldEnum,
  SmsMatchOptionShouldEnum,
} from "mailslurp-client";
import { recordWait } from "./fixtures";
import { extractCode } from "./lib/messages";
import type { Page } from "@playwright/test";

const PLAYGROUND = "https://playground-sms.mailslurp.com";
const apiKey = process.env.MAILSLURP_SMS_API_KEY;

//<gen>cookbook_sms_real_number
test("sign up with the SMS code sent to a real phone number", async ({ page }, testInfo) => {
  test.skip(!apiKey, "Set MAILSLURP_SMS_API_KEY to an API key whose account has a US phone number.");
  const mailslurp = new MailSlurp({ apiKey: apiKey! });
  const phone = await findTestPhone(mailslurp);
  const password = "test-password-123";
  await removeLeftoverUser(page, phone.phoneNumber, password);

  await page.goto(PLAYGROUND);
  await page.locator('[data-test="sign-in-create-account-link"]').click();
  // The form takes the national number; the dial-code picker supplies +1.
  await page.locator('[data-test="phone-number-input"]').fill(phone.phoneNumber.replace(/^\+1/, ""));
  await page.locator('[data-test="sign-up-non-phone-number-input"]').fill(password);
  const since = new Date();
  await page.locator('[data-test="sign-up-create-account-button"]').click();
  await expect(page.locator('[data-test="confirm-sign-up-confirmation-code-input"]')).toBeVisible();

  const started = Date.now();
  const [sms] = await mailslurp.waitController.waitForSms({
    waitForSmsConditions: {
      phoneNumberId: phone.id,
      since,
      count: 1,
      timeout: 60_000,
      matches: [{ field: SmsMatchOptionFieldEnum.BODY, should: SmsMatchOptionShouldEnum.CONTAIN, value: "verification code" }],
    },
  });
  recordWait(testInfo, {
    kind: "sms",
    label: "real sms code",
    waitMs: Date.now() - started,
    deliveryMs: new Date(sms.createdAt).getTime() - since.getTime(),
  });

  await page.locator('[data-test="confirm-sign-up-confirmation-code-input"]').fill(extractCode(sms.body, { label: /code is/ }));
  await page.locator('[data-test="confirm-sign-up-confirm-button"]').click();
  await signIn(page, phone.phoneNumber, password);
  await expect(page.locator('[data-test="greetings-nav"]')).toBeVisible();
  await deleteSignedInUser(page); // free the number for the next run
});
//</gen>

async function findTestPhone(mailslurp: MailSlurp) {
  const pinned = process.env.MAILSLURP_PHONE_ID?.trim();
  if (pinned) return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: pinned });
  const { content } = await mailslurp.phoneController.getPhoneNumbers({ phoneCountry: GetPhoneNumbersPhoneCountryEnum.US });
  if (!content?.[0]) throw new Error("This test needs a US phone number in the MailSlurp account.");
  return content[0];
}

async function signIn(page: Page, phoneNumber: string, password: string) {
  await page.locator('[data-test="username-input"]').fill(phoneNumber);
  await page.locator('[data-test="sign-in-password-input"]').fill(password);
  await page.locator('[data-test="sign-in-sign-in-button"]').click();
}

// The playground's username is the phone number, so delete any user an earlier run left behind.
async function removeLeftoverUser(page: Page, phoneNumber: string, password: string) {
  await page.goto(PLAYGROUND);
  await signIn(page, phoneNumber, password);
  const greeting = page.locator('[data-test="greetings-nav"]');
  const failed = page.getByText(/User does not exist|Incorrect username or password|not confirmed/i);
  await expect(greeting.or(failed).first()).toBeVisible({ timeout: 15_000 });
  if (await greeting.isVisible()) await deleteSignedInUser(page);
  else if (await page.getByText(/not confirmed/i).isVisible()) {
    throw new Error(`${phoneNumber} has an unconfirmed playground account. Use another number.`);
  }
}

async function deleteSignedInUser(page: Page) {
  const accessToken = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error("No signed-in playground session to delete.");
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const response = await page.request.post(`${new URL(iss).origin}/`, {
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
    data: JSON.stringify({ AccessToken: accessToken }),
  });
  expect(response.ok(), `DeleteUser failed: ${await response.text()}`).toBeTruthy();
}
