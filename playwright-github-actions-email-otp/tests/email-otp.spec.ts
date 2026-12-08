import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const password = "Test-password-42!";

async function signUp(page: Page, emailAddress: string) {
  await page.goto("/");
  await page.getByTestId("sign-in-create-account-link").click();
  await page.locator("input[name=email]").fill(emailAddress);
  await page.locator("input[name=password]").fill(password);
  const since = new Date();
  await page.getByTestId("sign-up-create-account-button").click();
  return since;
}

async function confirm(page: Page, code: string) {
  await page.getByTestId("confirm-sign-up-confirmation-code-input").fill(code);
  await page.getByTestId("confirm-sign-up-confirm-button").click();
}

test.use({ testIdAttribute: "data-test" });

//<gen>gha_email_otp_signup
test("signs up with the emailed code and signs in", async ({ page, inbox, waitForCode }) => {
  const since = await signUp(page, inbox.emailAddress);

  const { email, code } = await waitForCode(since);
  expect(email.subject).toBe("Please confirm your email address");
  expect(code).toMatch(/^\d{6}$/);

  await confirm(page, code);
  await page.getByTestId("username-input").fill(inbox.emailAddress);
  await page.getByTestId("sign-in-password-input").fill(password);
  await page.getByTestId("sign-in-sign-in-button").click();
  await expect(page.getByTestId("greetings-nav")).toBeVisible();
});
//</gen>

//<gen>gha_email_otp_resend
test("a resent code works and the old code is rejected", async ({ page, inbox, waitForCode }) => {
  const first = await waitForCode(await signUp(page, inbox.emailAddress));

  const resentAt = new Date();
  await page.getByTestId("confirm-sign-up-resend-code-link").click();
  const second = await waitForCode(resentAt);
  expect(second.email.id).not.toBe(first.email.id);
  expect(second.code).not.toBe(first.code);

  await confirm(page, first.code);
  await expect(page.getByTestId("authenticator-error")).toContainText("Invalid verification code");

  await confirm(page, second.code);
  await expect(page.getByTestId("sign-in-sign-in-button")).toBeVisible();
});
//</gen>
