// Recipe: sign in with a texted code, request a new one, and use the latest. The demo app's
// memory SMS transport stands in for an SMS provider, so this runs anywhere without a phone.
// sms-real-number.e2e.ts does the same with a real text to a real number.
import { $, browser, expect } from "@wdio/globals";
import { extractCode } from "../support/messages.ts";
import { ACCOUNT_URL, clickAndNoteTime } from "../support/northwind.ts";
import { waitForSms } from "../support/outbox.ts";

// A unique fictional number per test (555-01xx is reserved for fiction).
const fictionalNumber = () =>
  `+1${201 + Math.floor(Math.random() * 700)}55501${String(Math.floor(Math.random() * 100)).padStart(2, "0")}`;

//<gen>wdio_cookbook_sms_code
describe("SMS code", () => {
  it("signs in with the latest texted code after a resend", async () => {
    const phone = fictionalNumber();
    await browser.url("/sign-in/phone");
    await $("#phone").setValue(phone);
    const firstSince = await clickAndNoteTime("Text me a code");
    await expect($("h1")).toHaveText("Enter the code we texted you");
    const first = await waitForSms({ to: phone, since: firstSince, label: "sms code" });

    const resentSince = await clickAndNoteTime("Send a new code");
    await expect($("[role=status]")).toHaveText("We texted you a new code.", { containing: true });
    const latest = await waitForSms({ to: phone, since: resentSince, label: "resent sms code" });

    const oldCode = extractCode(first.body, { label: /code is/ });
    const newCode = extractCode(latest.body, { label: /code is/ });
    expect(newCode).not.toBe(oldCode);

    await $("#code").setValue(oldCode);
    await $("button=Verify and sign in").click();
    await expect($("[role=alert]")).toHaveText("That code is incorrect", { containing: true });

    await $("#code").setValue(newCode);
    await $("button=Verify and sign in").click();
    await expect(browser).toHaveUrl(ACCOUNT_URL);
    await expect($("[data-testid=account-phone]")).toHaveText(phone);
  });
});
//</gen>
