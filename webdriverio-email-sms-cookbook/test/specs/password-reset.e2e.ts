// Recipe: request a password reset, follow the emailed link, set a new password, then prove
// the old password stops working and the link can't be used again.
import { $, browser, expect } from "@wdio/globals";
import { mailslurp, newInbox, waitForEmail } from "../support/mailslurp.ts";
import { pickLink } from "../support/messages.ts";
import { ACCOUNT_URL, clickAndNoteTime, createVerifiedAccount, newPassword, signIn, signOut } from "../support/northwind.ts";

//<gen>wdio_cookbook_password_reset
describe("password reset", () => {
  it("resets the password from the emailed link", async () => {
    const appOrigin = new URL(browser.options.baseUrl!).origin;
    const inbox = await newInbox();
    const { password: oldPassword } = await createVerifiedAccount(inbox);
    await signOut();

    await browser.url("/forgot-password");
    await $("#email").setValue(inbox.emailAddress);
    const since = await clickAndNoteTime("Send reset link");
    await expect($("[role=status]")).toHaveText("we've emailed a link", { containing: true });
    const email = await waitForEmail({ inbox, subject: "Reset your Northwind Tickets password", since, label: "password reset" });

    const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
    const link = pickLink(links ?? [], { origin: appOrigin, pathname: /^\/api\/auth\/reset-password\/[\w-]+$/ });

    const password = newPassword();
    await browser.url(link.href);
    await expect($("h1")).toHaveText("Choose a new password");
    await $("#password").setValue(password, { mask: true });
    await $("#confirm").setValue(password, { mask: true });
    await $("button=Save new password").click();
    await expect($("[role=status]")).toHaveText("Your password has been changed. Sign in with your new password.");

    await signIn(inbox.emailAddress, oldPassword);
    await expect($("[role=alert]")).toHaveText("That email and password do not match an account.");

    await signIn(inbox.emailAddress, password);
    await expect(browser).toHaveUrl(ACCOUNT_URL);

    // A reset link works once.
    await browser.url(link.href);
    await expect($("h1")).toHaveText("This reset link has expired");
  });
});
//</gen>
