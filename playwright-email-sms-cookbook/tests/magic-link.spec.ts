// Recipe: request a magic link, pick the right link from the email, check where it
// points before opening it, and confirm it signs in exactly once.
import { test, expect } from "./fixtures";
import { pickLink } from "./lib/messages";

//<gen>cookbook_magic_link
test("a magic link signs in the browser that opens it, once", async ({ page, browser, inbox, mail, mailslurp, baseURL }) => {
  await page.goto("/magic-link");
  await page.getByLabel("Email").fill(inbox.emailAddress);
  const since = new Date();
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("status")).toContainText("We sent a sign-in link");

  const email = await mail.waitForEmail({ subject: "Sign in to Northwind Tickets", since, label: "magic link" });
  const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
  // The email also links to the home page and help centre; take only the verify link,
  // and refuse it if it points at another host (a wrong base URL is a common bug).
  const link = pickLink(links ?? [], { origin: new URL(baseURL!).origin, pathname: "/api/auth/magic-link/verify" });
  expect(link.searchParams.get("callbackURL")).toBe("/account");

  await page.goto(link.href);
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByTestId("account-email")).toHaveText(inbox.emailAddress);

  // The same link must not sign in a second browser.
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await otherPage.goto(link.href);
  await expect(otherPage).toHaveURL(/\/sign-in\?error=INVALID_TOKEN/);
  await expect(otherPage.getByRole("alert")).toHaveText("That sign-in link is invalid or has expired.");
  await other.close();
});
//</gen>
