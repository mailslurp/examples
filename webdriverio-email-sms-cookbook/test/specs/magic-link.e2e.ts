// Recipe: request a magic link, pick the sign-in link out of the email, check where it goes,
// open it with browser.url, then prove it only works once.
import { $, browser, expect } from "@wdio/globals";
import { mailslurp, newInbox, waitForEmail } from "../support/mailslurp.ts";
import { pickLink } from "../support/messages.ts";
import { ACCOUNT_URL, clickAndNoteTime } from "../support/northwind.ts";

//<gen>wdio_cookbook_magic_link
describe("magic link", () => {
  it("signs in the browser that opens it, once", async () => {
    const appOrigin = new URL(browser.options.baseUrl!).origin;
    const inbox = await newInbox(); // a fresh address: the link signs up a new customer

    await browser.url("/magic-link");
    await $("#email").setValue(inbox.emailAddress);
    const since = await clickAndNoteTime("Email me a link");
    await expect($("[role=status]")).toHaveText("We sent a sign-in link", { containing: true });
    const email = await waitForEmail({ inbox, subject: "Sign in to Northwind Tickets", since, label: "magic link" });

    // The email also links to the home page and help centre, and the button's URL appears again
    // as plain text. Keep only the verify link, and refuse it if it points at another host:
    // a wrong base URL is one of the most common bugs in these emails.
    const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
    const link = pickLink(links ?? [], { origin: appOrigin, pathname: "/api/auth/magic-link/verify" });
    expect(link.searchParams.get("callbackURL")).toBe("/account");

    await browser.url(link.href);
    await expect(browser).toHaveUrl(ACCOUNT_URL);
    await expect($("[data-testid=account-email]")).toHaveText(inbox.emailAddress);

    // The same link must not sign anyone in again. Drop the session and try it.
    await browser.deleteCookies();
    await browser.url(link.href);
    await expect(browser).toHaveUrl("error=INVALID_TOKEN", { containing: true });
    await expect($("[role=alert]")).toHaveText("That sign-in link is invalid or has expired.");
  });
});
//</gen>
