import { expect, invite, inviteLinkFrom, memberRow, newPassword, newUserPage, pendingInvites, signUp, test, waitForEmail } from "./invites";

test("an admin invites a new user, who joins the right team", async ({ browser, baseURL, newInbox }, testInfo) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });

  // 1. The admin invites the new user.
  const sentAt = await invite(admin.page, inviteeInbox.emailAddress);
  await expect(pendingInvites(admin.page)).toContainText(inviteeInbox.emailAddress);
  await admin.page.screenshot({ path: testInfo.outputPath("pending-invite.png"), fullPage: true });

  // 2. The invitee's inbox receives the invitation.
  const email = await waitForEmail(inviteeInbox, sentAt);
  expect(email.subject).toBe("Ada Park invited you to join Acme on Demo App");
  expect(email.to).toEqual([inviteeInbox.emailAddress]);
  expect(email.body).toContain(`This invitation is for ${inviteeInbox.emailAddress} and expires in 7 days.`);
  const link = await inviteLinkFrom(email, baseURL!);

  // 3. The invitee opens the link in their own browser context and creates an account.
  const invitee = await newUserPage(browser);
  await invitee.setContent(email.body!); // the email as the invitee sees it, for the report
  await invitee.screenshot({ path: testInfo.outputPath("invite-email.png"), fullPage: true });

  await invitee.goto(link);
  await expect(invitee.getByRole("heading", { level: 1 })).toHaveText("Join Acme");
  await expect(invitee.getByText(`Ada Park invited ${inviteeInbox.emailAddress} to join Acme.`)).toBeVisible();
  await invitee.getByLabel("Your name").fill("Bea Ortiz");
  await invitee.getByLabel("Password").fill(newPassword());
  const acceptedAt = new Date();
  await invitee.getByRole("button", { name: "Create account and join" }).click();

  // 4. They land on the admin's team, not just a team called Acme, as a member.
  await expect(invitee.getByRole("status")).toHaveText("You joined Acme.");
  expect(invitee.url()).toBe(admin.teamUrl);
  await expect(memberRow(invitee, inviteeInbox.emailAddress)).toContainText("Member");
  await expect(invitee.getByRole("heading", { name: "Invite a teammate" })).toBeHidden(); // members can't invite
  await invitee.screenshot({ path: testInfo.outputPath("joined-team.png"), fullPage: true });

  // 5. The admin sees the new member, and the admin's inbox gets the "joined" notice.
  await admin.page.reload();
  await expect(memberRow(admin.page, inviteeInbox.emailAddress)).toContainText("Bea Ortiz");
  await expect(admin.page.getByText("No pending invitations.")).toBeVisible();
  const notice = await waitForEmail(adminInbox, acceptedAt);
  expect(notice.subject).toBe("Bea Ortiz joined Acme");
});

test("an invite link works only once", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  const link = await inviteLinkFrom(await waitForEmail(inviteeInbox, await invite(admin.page, inviteeInbox.emailAddress)), baseURL!);

  const invitee = await newUserPage(browser);
  await invitee.goto(link);
  await invitee.getByLabel("Your name").fill("Bea Ortiz");
  await invitee.getByLabel("Password").fill(newPassword());
  await invitee.getByRole("button", { name: "Create account and join" }).click();
  await expect(invitee.getByRole("status")).toHaveText("You joined Acme.");

  // The same link, opened again from a forwarded email or browser history.
  const replay = await newUserPage(browser);
  const response = await replay.goto(link);
  expect(response?.status()).toBe(410);
  await expect(replay.getByRole("alert")).toHaveText("This invitation has already been used.");
});

test("the link only works for the invited address", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  const link = await inviteLinkFrom(await waitForEmail(inviteeInbox, await invite(admin.page, inviteeInbox.emailAddress)), baseURL!);

  // The admin opens the link in their own, signed-in browser. It must not join them as the invitee.
  await admin.page.goto(link);
  await expect(admin.page.getByRole("alert")).toHaveText(
    `This invitation is for ${inviteeInbox.emailAddress}. You're signed in as ${adminInbox.emailAddress}.`,
  );
  await expect(admin.page.getByRole("button", { name: /join/i })).toHaveCount(0);

  // The invite is still usable by the right person.
  const invitee = await newUserPage(browser);
  await invitee.goto(link);
  await expect(invitee.getByRole("button", { name: "Create account and join" })).toBeVisible();
});

test("a revoked invite is rejected", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  const link = await inviteLinkFrom(await waitForEmail(inviteeInbox, await invite(admin.page, inviteeInbox.emailAddress)), baseURL!);

  await pendingInvites(admin.page).getByRole("row", { name: inviteeInbox.emailAddress }).getByRole("button", { name: "Revoke" }).click();
  await expect(admin.page.getByRole("status")).toHaveText(`Invitation to ${inviteeInbox.emailAddress} revoked.`);

  const invitee = await newUserPage(browser);
  const response = await invitee.goto(link);
  expect(response?.status()).toBe(410);
  await expect(invitee.getByRole("alert")).toHaveText("This invitation was revoked. Ask Ada Park for a new one.");
});

test("resending an invite replaces the old link", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const inviteeInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  const firstLink = await inviteLinkFrom(await waitForEmail(inviteeInbox, await invite(admin.page, inviteeInbox.emailAddress)), baseURL!);

  const resentAt = new Date();
  await pendingInvites(admin.page).getByRole("row", { name: inviteeInbox.emailAddress }).getByRole("button", { name: "Resend" }).click();
  await expect(admin.page.getByRole("status")).toHaveText(`Invitation resent to ${inviteeInbox.emailAddress}.`);
  const secondLink = await inviteLinkFrom(await waitForEmail(inviteeInbox, resentAt), baseURL!);
  expect(secondLink).not.toBe(firstLink);

  const invitee = await newUserPage(browser);
  const oldResponse = await invitee.goto(firstLink);
  expect(oldResponse?.status()).toBe(404);
  await expect(invitee.getByRole("alert")).toHaveText(
    "This invitation link isn't valid. It may have been replaced by a newer invitation.",
  );

  await invitee.goto(secondLink);
  await invitee.getByLabel("Your name").fill("Bea Ortiz");
  await invitee.getByLabel("Password").fill(newPassword());
  await invitee.getByRole("button", { name: "Create account and join" }).click();
  await expect(invitee.getByRole("status")).toHaveText("You joined Acme.");
});

test("an existing user signs in and joins a second team", async ({ browser, baseURL, newInbox }) => {
  const adminInbox = await newInbox();
  const existingInbox = await newInbox();
  const admin = await signUp(browser, { name: "Ada Park", email: adminInbox.emailAddress, team: "Acme" });
  // This user already has an account and a team of their own.
  const existing = await signUp(browser, { name: "Cal Reyes", email: existingInbox.emailAddress, team: "Globex" });
  await existing.page.context().close();

  const link = await inviteLinkFrom(await waitForEmail(existingInbox, await invite(admin.page, existingInbox.emailAddress)), baseURL!);

  // A fresh browser with no session, as when the link is opened on another device.
  const page = await newUserPage(browser);
  await page.goto(link);
  await expect(page.getByText("You already have a Demo App account. Sign in to join.")).toBeVisible();
  await expect(page.getByLabel("Your name")).toHaveCount(0); // no second account for the same address
  await page.getByLabel("Password").fill(existing.password);
  await page.getByRole("button", { name: "Sign in and join" }).click();

  await expect(page.getByRole("status")).toHaveText("You joined Acme.");
  expect(page.url()).toBe(admin.teamUrl);
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Your teams" }).getByRole("listitem")).toHaveText(["Acme", "Globex"]);
});
