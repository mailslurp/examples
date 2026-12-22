// Recipe: enrol an authenticator app, then sign in with a TOTP code. A MailSlurp virtual TOTP
// device stands in for the phone app.
import { $, browser, expect } from "@wdio/globals";
import { mailslurp, newInbox } from "../support/mailslurp.ts";
import { ACCOUNT_URL, createVerifiedAccount, signIn, signOut } from "../support/northwind.ts";
import { recordWait } from "../support/timings.ts";

//<gen>wdio_cookbook_totp_code
// A code from the virtual device with at least 10 seconds left, so it can't expire while the
// test types it. When the current code has less, the API holds the call until the next one.
// Many servers accept each code once per 30-second step: if the device would return the code
// that was just used, wait for the next step instead of sending one the server refuses.
async function totpCode(deviceId: string, previous?: string): Promise<string> {
  const current = await mailslurp.mfaController.getTotpDeviceCode({ id: deviceId, minSecondsUntilExpire: 10 });
  if (previous && current.code === previous) {
    await browser.pause(new Date(current.expiresAt!).getTime() - Date.now() + 500);
    return totpCode(deviceId, previous);
  }
  return current.code!;
}
//</gen>

//<gen>wdio_cookbook_totp
describe("TOTP two-factor", () => {
  let deviceId: string | undefined;

  afterEach(async () => {
    // Delete the virtual device, even when the test fails.
    if (deviceId) await mailslurp.mfaController.deleteTotpDevice({ id: deviceId });
    deviceId = undefined;
  });

  it("enrols an authenticator and signs in with a TOTP code", async () => {
    const inbox = await newInbox();
    const { password } = await createVerifiedAccount(inbox);

    await browser.url("/account/two-factor");
    await $("#password").setValue(password, { mask: true });
    await $("button=Continue").click();

    // The enrolment page shows a QR code and the same otpauth:// link as text.
    // Give that link to a MailSlurp virtual authenticator.
    const otpAuthUrl = await $("[data-testid=totp-uri]").getValue();
    expect(otpAuthUrl).toMatch(/^otpauth:\/\/totp\//);
    const device = await mailslurp.mfaController.createTotpDeviceForOtpAuthUrl({
      createTotpDeviceOtpAuthUrlOptions: { otpAuthUrl },
    });
    deviceId = device.id;

    const enrolCode = await totpCode(device.id);
    await $("#code").setValue(enrolCode);
    await $("button=Turn on two-factor").click();
    await expect($("[data-testid=two-factor-status]")).toHaveText("On");

    await signOut();
    await signIn(inbox.emailAddress, password);
    await expect($("h1")).toHaveText("Two-factor authentication");

    // The enrolment code may still be current. totpCode waits for the next step if so.
    const started = Date.now();
    const code = await totpCode(device.id, enrolCode);
    recordWait({ kind: "totp", label: "next totp step", waitMs: Date.now() - started });
    await $("#code").setValue(code);
    await $("button=Verify").click();
    await expect(browser).toHaveUrl(ACCOUNT_URL);
  });
});
//</gen>
