// Helpers for MailSlurp's SMS playground (https://playground-sms.mailslurp.com), a demo app whose
// sign-up texts a real verification code. Accounts live in an AWS Cognito user pool and the phone
// number is the username, so each number can hold one account at a time.
import { GetPhoneNumbersPhoneCountryEnum } from "mailslurp-client";
import { mailslurp } from "./mailslurp.js";

export const PLAYGROUND_SMS_URL = "https://playground-sms.mailslurp.com";
export const PLAYGROUND_PASSWORD = "test-password-123";

//<gen>wdio_2fa_find_phone
// Use MAILSLURP_PHONE_ID if set, otherwise the first US number in the account, or null if there is none.
export async function findTestPhone() {
  const pinned = process.env.MAILSLURP_PHONE_ID?.trim();
  if (pinned) return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: pinned });
  const { content } = await mailslurp.phoneController.getPhoneNumbers({
    phoneCountry: GetPhoneNumbersPhoneCountryEnum.US,
  });
  return content?.[0] ?? null;
}
//</gen>

export async function signUp(phoneNumber) {
  await browser.url(PLAYGROUND_SMS_URL);
  await $('[data-test="sign-in-create-account-link"]').click();
  // The form takes the number without its +1 country code, which the dial code select provides.
  await $('[data-test="phone-number-input"]').setValue(phoneNumber.replace(/^\+1/, ""));
  await $('[data-test="sign-up-non-phone-number-input"]').setValue(PLAYGROUND_PASSWORD);
  await $('[data-test="sign-up-create-account-button"]').click();
  await expect($('[data-test="confirm-sign-up-confirmation-code-input"]')).toBeDisplayed();
}

export async function signIn(phoneNumber) {
  await $('[data-test="username-input"]').setValue(phoneNumber);
  await $('[data-test="sign-in-password-input"]').setValue(PLAYGROUND_PASSWORD);
  await $('[data-test="sign-in-sign-in-button"]').click();
}

// Delete the signed-in playground user with Cognito's DeleteUser call, using the access token the
// app stored at sign-in, so the same number can sign up again on the next run.
export async function deleteSignedInUser() {
  const accessToken = await browser.execute(() => {
    const key = Object.keys(localStorage).find(
      (k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"),
    );
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error("No signed-in playground session to delete.");
  // The token's issuer names the Cognito region, for example https://cognito-idp.us-west-2.amazonaws.com/<pool>.
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const response = await fetch(`${new URL(iss).origin}/`, {
    method: "POST",
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser",
    },
    body: JSON.stringify({ AccessToken: accessToken }),
  });
  if (!response.ok) throw new Error(`DeleteUser failed: ${await response.text()}`);
}

// If an earlier run stopped before cleaning up, sign in with the known password and delete that user.
export async function removeLeftoverUser(phoneNumber) {
  await browser.url(PLAYGROUND_SMS_URL);
  await signIn(phoneNumber);
  const greeting = $('[data-test="greetings-nav"]');
  const outcome = await browser.waitUntil(
    async () => {
      if (await greeting.isDisplayed()) return "signed-in";
      const text = await $("body").getText();
      if (/not confirmed/i.test(text)) return "unconfirmed";
      if (/User does not exist|Incorrect username or password/i.test(text)) return "absent";
      return false;
    },
    { timeout: 15_000, timeoutMsg: "The playground sign-in neither succeeded nor failed" },
  );
  if (outcome === "signed-in") await deleteSignedInUser();
  if (outcome === "unconfirmed") {
    throw new Error(`${phoneNumber} has an unconfirmed playground account. Use another number.`);
  }
}
