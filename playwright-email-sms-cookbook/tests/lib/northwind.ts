// Page steps for the Northwind Tickets demo app. Swap these for your own app's
// selectors; the email and SMS parts of each recipe stay the same.
import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { InboxDto } from "mailslurp-client";
import type { Mail } from "../fixtures";
import { extractCode } from "./messages";

export const newPassword = () => `Nw-${randomUUID()}`;

//<gen>cookbook_sign_up_steps
export async function signUp(page: Page, { name, email, password }: { name: string; email: string; password: string }) {
  await page.goto("/sign-up");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  const since = new Date(); // only count emails sent after this click
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  return since;
}

export async function submitEmailCode(page: Page, code: string) {
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Verify email" }).click();
}
//</gen>

/** Sign up and verify, leaving the browser signed in. Used by recipes that need an account first. */
export async function createVerifiedAccount(page: Page, mail: Mail, inbox: InboxDto, name = "Ada Lovelace") {
  const password = newPassword();
  const since = await signUp(page, { name, email: inbox.emailAddress, password });
  const email = await mail.waitForEmail({ subject: "Verify your email", since, label: "verification code" });
  await submitEmailCode(page, extractCode(email.body ?? "", { label: /verification code is/ }));
  await expect(page).toHaveURL(/\/account/);
  return { password };
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function signOut(page: Page) {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
}
