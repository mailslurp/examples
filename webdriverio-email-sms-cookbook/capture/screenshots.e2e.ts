// Takes the screenshots used in the guide at 2x: the app mid-flow and received emails.
// Addresses are masked before each screenshot. Run with `npm run capture`; not part of `npm test`.
import { mkdirSync } from "node:fs";
import { $, browser } from "@wdio/globals";
import { newInbox, waitForEmail } from "../test/support/mailslurp.ts";
import { extractCode } from "../test/support/messages.ts";
import { clickAndNoteTime, createVerifiedAccount, newPassword, signUp } from "../test/support/northwind.ts";
import { maskAddresses } from "./mask.ts";

const DIR = "capture/screenshots";
mkdirSync(DIR, { recursive: true });

// Show an email the width a reader's email app would give it, framed by its grey background.
async function showEmail(html: string) {
  await browser.setViewport({ width: 640, height: 1100, devicePixelRatio: 2 });
  await browser.execute((html) => {
    document.open();
    document.write(html);
    document.close();
  }, html);
}

describe("guide screenshots", () => {
  beforeEach(async () => {
    // Chrome starts at 2x (--force-device-scale-factor=2 in wdio.capture.conf.ts). setViewport
    // changes the size over WebDriver BiDi, so it has to repeat the pixel ratio.
    await browser.setViewport({ width: 1280, height: 960, devicePixelRatio: 2 });
  });

  it("app with the emailed code entered, and the verification email", async () => {
    const inbox = await newInbox();
    const since = await signUp({ name: "Ada Lovelace", email: inbox.emailAddress, password: newPassword() });
    const email = await waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" });
    await $("#code").setValue(extractCode(email.body ?? "", { label: /verification code is/ }));
    await maskAddresses([inbox.emailAddress]);
    await $(".panel").saveScreenshot(`${DIR}/app-verify-email-code-entered.png`);

    await showEmail(email.body ?? "");
    await maskAddresses([inbox.emailAddress]);
    await $("body > table").saveScreenshot(`${DIR}/email-verification-code.png`);
  });

  it("magic link email", async () => {
    const inbox = await newInbox();
    await browser.url("/magic-link");
    await $("#email").setValue(inbox.emailAddress);
    const since = await clickAndNoteTime("Email me a link");
    await maskAddresses([inbox.emailAddress]);
    await $(".panel").saveScreenshot(`${DIR}/app-magic-link-sent.png`);
    const email = await waitForEmail({ inbox, subject: "Sign in to Northwind Tickets", since, label: "magic link" });
    await showEmail(email.body ?? "");
    await maskAddresses([inbox.emailAddress]);
    await $("body > table").saveScreenshot(`${DIR}/email-magic-link.png`);
  });

  it("receipt email", async () => {
    const inbox = await newInbox();
    await createVerifiedAccount(inbox);
    const orderNumber = await $("[data-testid=order-number]").getText();
    const since = await clickAndNoteTime("Email my receipt");
    const email = await waitForEmail({ inbox, subject: `(order ${orderNumber})`, since, label: "receipt" });
    await showEmail(email.body ?? "");
    await maskAddresses([inbox.emailAddress]);
    await $("body > table").saveScreenshot(`${DIR}/email-receipt.png`);
  });
});
