// Helpers for the two MailSlurp demo apps the scenarios sign up to. Change these selectors and URLs
// to point the same steps at your own app.
import assert from "node:assert/strict";

export const EMAIL_APP_URL = process.env.EMAIL_APP_URL ?? "https://playground.mailslurp.com";
export const SMS_APP_URL = process.env.SMS_APP_URL ?? "https://playground-sms.mailslurp.com";
// The SMS playground's username is the phone number, so a run that stopped early leaves an account
// behind. A fixed password lets the next run sign in and remove it.
export const SMS_APP_PASSWORD = "test-password-123";

export const selectors = {
  createAccountLink: '[data-test="sign-in-create-account-link"]',
  createAccountButton: '[data-test="sign-up-create-account-button"]',
  codeInput: '[data-test="confirm-sign-up-confirmation-code-input"]',
  confirmButton: '[data-test="confirm-sign-up-confirm-button"]',
  usernameInput: '[data-test="username-input"]',
  passwordInput: '[data-test="sign-in-password-input"]',
  signInButton: '[data-test="sign-in-sign-in-button"]',
  signedIn: '[data-test="greetings-nav"]',
};

// Use MAILSLURP_PHONE_ID if set, otherwise the first US number in the account (or undefined).
export async function findTestPhone(mailslurp) {
  const pinned = process.env.MAILSLURP_PHONE_ID?.trim();
  if (pinned) return mailslurp.phoneController.getPhoneNumber({ phoneNumberId: pinned });
  const { content } = await mailslurp.phoneController.getPhoneNumbers({ phoneCountry: "US" });
  return content?.[0];
}

// Accept exactly one six-digit code, so a message with two candidates fails loudly.
export function onlyCode(result) {
  const candidates = new Set(result.candidates.map((candidate) => candidate.code));
  assert.ok(result.found, "No verification code found in the message");
  assert.match(result.code ?? "", /^\d{6}$/);
  assert.deepEqual([...candidates], [result.code], "Expected one six-digit code");
  return result.code;
}

export async function signIn(page, username, password) {
  await page.fill(selectors.usernameInput, username);
  await page.fill(selectors.passwordInput, password);
  await page.click(selectors.signInButton);
}

// Delete the signed-in SMS playground user with Cognito's DeleteUser call, using the access token
// the app stored when it signed in.
export async function deleteSignedInUser(page) {
  const accessToken = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(
      (k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"),
    );
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error("No signed-in playground session to delete.");
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const response = await page.request.post(`${new URL(iss).origin}/`, {
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser",
    },
    data: JSON.stringify({ AccessToken: accessToken }),
  });
  assert.ok(response.ok(), `DeleteUser failed: ${await response.text()}`);
}

// If an earlier run stopped before cleanup, sign in with the fixed password and delete that user.
export async function removeLeftoverSmsUser(page, phoneNumber) {
  await page.goto(SMS_APP_URL);
  await signIn(page, phoneNumber, SMS_APP_PASSWORD);
  const signedIn = page.locator(selectors.signedIn);
  const failed = page.getByText(/User does not exist|Incorrect username or password|not confirmed/i);
  await signedIn.or(failed).first().waitFor({ timeout: 15_000 });
  if (await signedIn.isVisible()) {
    await deleteSignedInUser(page);
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
  } else if (await page.getByText(/not confirmed/i).isVisible()) {
    throw new Error(`${phoneNumber} has an unconfirmed playground account. Use another number.`);
  }
}
