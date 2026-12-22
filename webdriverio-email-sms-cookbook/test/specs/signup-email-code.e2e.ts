// Recipe: sign up, read the 6-digit code from the verification email and confirm the account,
// then the same with MailSlurp's server-side code extraction, then a resent code.
import { $, browser, expect } from "@wdio/globals";
import type { InboxDto } from "mailslurp-client";
import { emailCode, newInbox, waitForEmail } from "../support/mailslurp.ts";
import { extractCode } from "../support/messages.ts";
import { ACCOUNT_URL, clickAndNoteTime, newPassword, signUp, submitEmailCode } from "../support/northwind.ts";

//<gen>wdio_cookbook_signup_code
describe("sign-up email code", () => {
  let inbox: InboxDto;

  beforeEach(async () => {
    inbox = await newInbox(); // a fresh address for every test
  });

  it("confirms the account with the emailed code", async () => {
    const since = await signUp({ name: "Ada Lovelace", email: inbox.emailAddress, password: newPassword() });
    const email = await waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" });
    await submitEmailCode(extractCode(email.body ?? "", { label: /verification code is/ }));

    await expect(browser).toHaveUrl(ACCOUNT_URL);
    await expect($("[data-testid=account-email]")).toHaveText(inbox.emailAddress);
    await expect($(".status-on")).toHaveText("Verified");
  });
  //</gen>

  //<gen>wdio_cookbook_server_side_code
  it("reads the same code with MailSlurp's code extractor", async () => {
    const since = await signUp({ name: "Mary Jackson", email: inbox.emailAddress, password: newPassword() });
    const email = await waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" });

    // Server-side extraction: no HTML parsing in the test.
    const code = await emailCode(email.id);
    expect(code).toBe(extractCode(email.body ?? "", { label: /verification code is/ }));
    await submitEmailCode(code);
    await expect(browser).toHaveUrl(ACCOUNT_URL);
  });
  //</gen>

  //<gen>wdio_cookbook_resend_code
  it("accepts only the latest code after a resend", async () => {
    const firstSince = await signUp({ name: "Dorothy Vaughan", email: inbox.emailAddress, password: newPassword() });
    const first = await waitForEmail({ inbox, subject: "Verify your email", since: firstSince, label: "verification code" });

    // A fresh `since`, taken just before the resend click, skips the first email.
    const resentSince = await clickAndNoteTime("Send a new code");
    await expect($("[role=status]")).toHaveText("We sent you a new code.", { containing: true });
    const second = await waitForEmail({ inbox, subject: "Verify your email", since: resentSince, label: "resent code" });

    expect(second.id).not.toBe(first.id);
    const oldCode = extractCode(first.body ?? "", { label: /verification code is/ });
    const newCode = extractCode(second.body ?? "", { label: /verification code is/ });
    expect(newCode).not.toBe(oldCode);

    await submitEmailCode(oldCode);
    await expect($("[role=alert]")).toHaveText("That code is incorrect", { containing: true });
    await submitEmailCode(newCode);
    await expect(browser).toHaveUrl(ACCOUNT_URL);
  });
});
//</gen>
