// Page steps for the Northwind Tickets demo app. Swap these for your own app's selectors;
// the email and SMS parts of each recipe stay the same.
import { $, browser, expect } from "@wdio/globals";
import type { InboxDto } from "mailslurp-client";
import { extractCode } from "./messages.ts";
import { waitForEmail } from "./mailslurp.ts";

export const newPassword = () => `Nw-${crypto.randomUUID()}`;

// The account page, with or without a notice in the query string.
export const ACCOUNT_URL = /\/account(\?.*)?$/;

//<gen>wdio_cookbook_click_and_note_time
// WebdriverIO runs each command when you await it, so the time taken on the line before the
// click really is the time of the click. Pass it to the wait as `since`, so an email sent
// before this click (an earlier code, yesterday's message) can't satisfy the wait.
export async function clickAndNoteTime(label: string): Promise<Date> {
  const button = await $(`button=${label}`);
  await button.waitForClickable();
  const since = new Date();
  await button.click();
  return since;
}
//</gen>

//<gen>wdio_cookbook_sign_up_steps
export async function signUp({ name, email, password }: { name: string; email: string; password: string }): Promise<Date> {
  await browser.url("/sign-up");
  await $("#name").setValue(name);
  await $("#email").setValue(email);
  await $("#password").setValue(password, { mask: true }); // masked in WebdriverIO's logs and reporters
  const since = await clickAndNoteTime("Create account");
  await expect($("h1")).toHaveText("Check your email");
  return since;
}

export async function submitEmailCode(code: string) {
  await $("#code").setValue(code); // setValue clears the field first
  await $("button=Verify email").click();
}
//</gen>

/** Sign up and verify, leaving the browser signed in. Used by recipes that need an account first. */
export async function createVerifiedAccount(inbox: InboxDto, name = "Ada Lovelace"): Promise<{ password: string }> {
  const password = newPassword();
  const since = await signUp({ name, email: inbox.emailAddress, password });
  const email = await waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" });
  await submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ }));
  await expect(browser).toHaveUrl(ACCOUNT_URL);
  return { password };
}

export async function signIn(email: string, password: string) {
  await browser.url("/sign-in");
  await $("#email").setValue(email);
  await $("#password").setValue(password, { mask: true });
  await $("button=Sign in").click();
}

export async function signOut() {
  await $("button=Sign out").click();
  await expect($("h1")).toHaveText("Sign in");
}
