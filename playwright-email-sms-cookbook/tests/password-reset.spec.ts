// Recipe: request a password reset, follow the emailed link, set a new password,
// then prove the old password stops working and the link can't be reused.
import { test, expect } from "./fixtures";
import { pickLink } from "./lib/messages";
import { createVerifiedAccount, newPassword, signIn, signOut } from "./lib/northwind";

//<gen>cookbook_password_reset
test("reset the password from the emailed link", async ({ page, inbox, mail, mailslurp, baseURL }) => {
  const { password: oldPassword } = await createVerifiedAccount(page, mail, inbox);
  await signOut(page);

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(inbox.emailAddress);
  const since = new Date();
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("status")).toContainText("we've emailed a link");

  const email = await mail.waitForEmail({ subject: "Reset your Northwind Tickets password", since, label: "password reset" });
  const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
  const link = pickLink(links ?? [], { origin: new URL(baseURL!).origin, pathname: /^\/api\/auth\/reset-password\/[\w-]+$/ });

  const password = newPassword();
  await page.goto(link.href);
  await expect(page.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  await page.getByLabel("New password", { exact: true }).fill(password);
  await page.getByLabel("Confirm new password").fill(password);
  await page.getByRole("button", { name: "Save new password" }).click();
  await expect(page.getByRole("status")).toHaveText("Your password has been changed. Sign in with your new password.");

  await signIn(page, inbox.emailAddress, oldPassword);
  await expect(page.getByRole("alert")).toHaveText("That email and password do not match an account.");

  await signIn(page, inbox.emailAddress, password);
  await expect(page).toHaveURL(/\/account$/);

  // A reset link works once.
  await page.goto(link.href);
  await expect(page.getByRole("heading", { name: "This reset link has expired" })).toBeVisible();
});
//</gen>
