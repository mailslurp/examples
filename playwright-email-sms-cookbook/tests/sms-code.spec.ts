// Recipe: sign in with a texted code, request a new one, and use the latest.
// The demo app's memory SMS transport stands in for an SMS provider, so this runs
// anywhere without a phone. sms-real-number.spec.ts does the same with a real text.
import { test, expect } from "./fixtures";
import { extractCode } from "./lib/messages";

//<gen>cookbook_sms_code
test("sign in with the latest texted code after a resend", async ({ page, phone }) => {
  await page.goto("/sign-in/phone");
  await page.getByLabel("Mobile number").fill(phone.number);
  const firstSince = new Date();
  await page.getByRole("button", { name: "Text me a code" }).click();
  await expect(page.getByRole("heading", { name: "Enter the code we texted you" })).toBeVisible();
  const first = await phone.waitForSms({ since: firstSince, label: "sms code" });

  const resendSince = new Date();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("status")).toHaveText("We texted you a new code.");
  const latest = await phone.waitForSms({ since: resendSince, label: "resent sms code" });

  const oldCode = extractCode(first.body, { label: /code is/ });
  const newCode = extractCode(latest.body, { label: /code is/ });
  expect(newCode).not.toBe(oldCode);

  await page.getByLabel("Code").fill(oldCode);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page.getByRole("alert")).toContainText("That code is incorrect");

  await page.getByLabel("Code").fill(newCode);
  await page.getByRole("button", { name: "Verify and sign in" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId("account-phone")).toHaveText(phone.number);
});
//</gen>
