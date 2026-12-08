import { expect, invite, inviteLinkFrom, newUserPage, pendingInvites, signUp, test, waitForEmail } from "./invites";

// Runs against a copy of the app started with INVITE_TTL_MS=5000 (see playwright.config.ts).
const ttlMs = 5_000;

test("an expired invite is rejected", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  const sentAt = await invite(admin.page, inviteeInbox.emailAddress);
  const email = await waitForEmail(inviteeInbox, sentAt);
  expect(email.body).toContain("expires in 5 seconds");
  const link = await inviteLinkFrom(email, baseURL!);

  // Wait until the invite has certainly expired, then open the link.
  const expiredAt = sentAt.getTime() + ttlMs + 1_000;
  await admin.page.waitForTimeout(Math.max(0, expiredAt - Date.now()));

  const invitee = await newUserPage(browser);
  const response = await invitee.goto(link);
  expect(response?.status()).toBe(410);
  await expect(invitee.getByRole("alert")).toHaveText("This invitation has expired. Ask Ada Park to send a new one.");

  // The admin can see it expired and send a new one.
  await admin.page.reload();
  await expect(pendingInvites(admin.page).getByRole("row", { name: inviteeInbox.emailAddress })).toContainText("Expired");
});
