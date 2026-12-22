// Recipe: a real third-party sender. MailSlurp's Playground is a demo app whose sign-up
// is handled by Amazon Cognito, so the confirmation email comes from AWS, not from code
// in this repository. The test confirms the account with that code, signs in, and then
// deletes the user so nothing is left behind.
import { randomUUID } from "node:crypto";
import { test, expect } from "./fixtures";
import { extractCode } from "./lib/messages";
import type { Page } from "@playwright/test";

const PLAYGROUND = "https://playground.mailslurp.com";

//<gen>cookbook_playground_signup
test("confirm a Cognito sign-up with the emailed code", async ({ page, inbox, mail }) => {
  const password = `Pg-${randomUUID()}`;
  await page.goto(PLAYGROUND);
  await page.locator('[data-test="sign-in-create-account-link"]').click();
  await page.locator("input[name=email]").fill(inbox.emailAddress);
  await page.locator("input[name=password]").fill(password);
  const since = new Date();
  await page.locator('[data-test="sign-up-create-account-button"]').click();
  const codeField = page.locator('[data-test="confirm-sign-up-confirmation-code-input"]');
  await expect(codeField).toBeVisible();

  const email = await mail.waitForEmail({ subject: "confirm your email", since, label: "cognito code" });
  await codeField.fill(extractCode(email.body ?? "", { label: /code is/ }));
  await page.locator('[data-test="confirm-sign-up-confirm-button"]').click();

  await page.locator('[data-test="username-input"]').fill(inbox.emailAddress);
  await page.locator('[data-test="sign-in-password-input"]').fill(password);
  await page.locator('[data-test="sign-in-sign-in-button"]').click();
  await expect(page.locator('[data-test="greetings-nav"]')).toBeVisible();

  await deleteSignedInUser(page);
});
//</gen>

// Cognito's DeleteUser call with the access token the playground stored at sign-in.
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
