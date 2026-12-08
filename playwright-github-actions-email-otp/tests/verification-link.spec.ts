import { test, expect } from "./fixtures";

// The playground confirms accounts with a code. For the link pattern this test uses
// MailSlurp's test application, which emails a confirmation link instead.
const linkApp = "https://api.mailslurp.com/test-application/";

//<gen>gha_email_verification_link
test("opens the emailed verification link", async ({ page, mailslurp, inbox }) => {
  await page.goto(new URL("magic-link", linkApp).href);
  await page.getByTestId("emailAddress").fill(inbox.emailAddress);
  const since = new Date();
  await page.getByTestId("submit").click();

  const email = await mailslurp.waitController.waitForLatestEmail({
    inboxId: inbox.id, since, unreadOnly: true, timeout: 60_000,
  });
  const { links } = await mailslurp.emailController.getEmailLinks({
    emailId: email.id,
    selector: ".confirm-btn", // only the button's link, not footer or tracking links
  });
  expect(links).toHaveLength(1);
  const link = new URL(links[0]);
  expect(link.origin).toBe(new URL(linkApp).origin);
  expect(link.pathname).toBe("/test-application/magic-link-validate");

  await page.goto(link.href);
  await expect(page.getByTestId("dashboard-success")).toBeVisible();
});
//</gen>
