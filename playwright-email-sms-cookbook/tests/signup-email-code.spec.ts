// Recipe: sign up, read the 6-digit code from the verification email and confirm the account.
// Three shoppers sign up at once to show that per-test inboxes keep parallel runs apart.
import { test, expect } from "./fixtures";
import { extractCode } from "./lib/messages";
import { newPassword, signUp, submitEmailCode } from "./lib/northwind";

//<gen>cookbook_signup_code
for (const name of ["Ada Lovelace", "Grace Hopper", "Katherine Johnson"]) {
  test(`${name} signs up and confirms the emailed code`, async ({ page, inbox, mail }) => {
    const since = await signUp(page, { name, email: inbox.emailAddress, password: newPassword() });

    const email = await mail.waitForEmail({ subject: "Verify your email", since, label: "verification code" });
    const code = extractCode(email.body ?? "", { label: /verification code is/ });

    await submitEmailCode(page, code);
    await expect(page).toHaveURL(/\/account/);
    await expect(page.getByTestId("account-email")).toHaveText(inbox.emailAddress);
    await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  });
}
//</gen>

//<gen>cookbook_server_side_code
test("MailSlurp's code extractor agrees when told the code format", async ({ page, inbox, mail, mailslurp }) => {
  const since = await signUp(page, { name: "Mary Jackson", email: inbox.emailAddress, password: newPassword() });
  const email = await mail.waitForEmail({ subject: "Verify your email", since, label: "verification code" });

  // Server-side extraction: no HTML parsing in the test. Give it the length you expect.
  const result = await mailslurp.emailController.getEmailCodes({
    emailId: email.id,
    extractCodesOptions: { minLength: 6, maxLength: 6 },
  });
  expect(result.found).toBe(true);
  expect(result.code).toBe(extractCode(email.body ?? "", { label: /verification code is/ }));
});
//</gen>

//<gen>cookbook_resend_code
test("a resent code replaces the first one", async ({ page, inbox, mail }) => {
  const firstSince = await signUp(page, { name: "Dorothy Vaughan", email: inbox.emailAddress, password: newPassword() });
  const first = await mail.waitForEmail({ subject: "Verify your email", since: firstSince, label: "verification code" });

  const resendSince = new Date();
  await page.getByRole("button", { name: "Send a new code" }).click();
  await expect(page.getByRole("status")).toHaveText("We sent you a new code.");
  // `since` and unreadOnly skip the first email, so this is the resent one.
  const second = await mail.waitForEmail({ subject: "Verify your email", since: resendSince, label: "resent code" });
  expect(second.id).not.toBe(first.id);

  const oldCode = extractCode(first.body ?? "", { label: /verification code is/ });
  const newCode = extractCode(second.body ?? "", { label: /verification code is/ });
  expect(newCode).not.toBe(oldCode);

  await submitEmailCode(page, oldCode);
  await expect(page.getByRole("alert")).toContainText("That code is incorrect");
  await submitEmailCode(page, newCode);
  await expect(page).toHaveURL(/\/account/);
});
//</gen>
