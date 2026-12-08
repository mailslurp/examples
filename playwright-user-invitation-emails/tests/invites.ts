// Shared steps for the invitation tests: real inboxes, sign-up, sending an invite and reading its link.
import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { MailSlurp, type Email, type InboxDto } from "mailslurp-client";

export const mailslurp = new MailSlurp({ apiKey: process.env.MAILSLURP_API_KEY! });
export { expect };

// `newInbox()` creates a real inbox for this test; every inbox it created is deleted afterwards.
export const test = base.extend<{ newInbox: () => Promise<InboxDto & { emailAddress: string }> }>({
  newInbox: async ({}, use) => {
    const created: string[] = [];
    await use(async () => {
      const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 3_600_000 });
      created.push(inbox.id);
      return inbox as InboxDto & { emailAddress: string };
    });
    await Promise.all(created.map((id) => mailslurp.deleteInbox(id)));
  },
});

export const newPassword = () => `pw-${crypto.randomUUID()}`;

/** Each user gets their own browser context, so their sessions never mix. */
export async function newUserPage(browser: Browser) {
  return (await browser.newContext()).newPage();
}

/** Signs up in a new browser context with a new team, and returns that user's page on the team page. */
export async function signUp(browser: Browser, user: { name: string; email: string; team: string }) {
  const page = await newUserPage(browser);
  const password = newPassword();
  await page.goto("/sign-up");
  await page.getByLabel("Your name").fill(user.name);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Team name").fill(user.team);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(user.team);
  return { page, password, teamUrl: page.url() };
}

/** The admin sends an invite from the team page. Returns the time just before sending. */
export async function invite(admin: Page, email: string) {
  await admin.getByLabel("Email address").fill(email);
  const since = new Date();
  await admin.getByRole("button", { name: "Send invite" }).click();
  await expect(admin.getByRole("status")).toHaveText(`Invitation sent to ${email}.`);
  return since;
}

/** Waits on the MailSlurp side for a new email in the inbox, received after `since`. */
export function waitForEmail(inbox: InboxDto, since: Date) {
  return mailslurp.waitController.waitForLatestEmail({ inboxId: inbox.id, since, unreadOnly: true, timeout: 60_000 });
}

/** Extracts the one invite link from the email and checks its host, path and token. */
export async function inviteLinkFrom(email: Email, baseURL: string) {
  const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
  const inviteLinks = [...new Set(links)].filter((href) => new URL(href).pathname === "/invites/accept");
  expect(inviteLinks, "exactly one invite link").toHaveLength(1);

  const link = new URL(inviteLinks[0]);
  expect(link.origin, "the link points at this app").toBe(new URL(baseURL).origin);
  expect(link.searchParams.get("token"), "an unguessable token").toMatch(/^[\w-]{43}$/);
  return link.href;
}

export const pendingInvites = (page: Page) => page.getByRole("table", { name: "Pending invitations" });
export const memberRow = (page: Page, email: string) =>
  page.getByRole("table", { name: "Members" }).getByRole("row").filter({ hasText: email });
