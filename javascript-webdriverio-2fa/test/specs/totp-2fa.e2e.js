// TOTP: enroll a new user in the local demo app (app/server.js), add its otpauth:// URL to a
// MailSlurp virtual authenticator, then sign in with a code from that device.
import { randomUUID } from "node:crypto";
import { TOTP_APP_PORT } from "../../wdio.conf.js";
import { mailslurp } from "../support/mailslurp.js";

const appUrl = `http://127.0.0.1:${TOTP_APP_PORT}`;

//<gen>wdio_2fa_totp_fresh_code
// The app rejects a code it has already accepted, so wait for the next 30-second code if needed.
async function freshCode(deviceId, usedCode) {
  return browser.waitUntil(
    async () => {
      const { code } = await mailslurp.mfaController.getTotpDeviceCode({ id: deviceId });
      return code !== usedCode && code;
    },
    { timeout: 45_000, interval: 2_000, timeoutMsg: "No new TOTP code within 45 seconds" },
  );
}
//</gen>

//<gen>wdio_2fa_totp
describe("TOTP authenticator", () => {
  it("signs in with a code from a MailSlurp virtual authenticator", async () => {
    const email = `wdio-${randomUUID()}@example.test`;
    const password = "Test-password-42!";

    await browser.url(`${appUrl}/signup`);
    await $("#email").setValue(email);
    await $("#password").setValue(password);
    await $("button=Create account").click();

    // The setup page shows the otpauth:// URL that its QR code would encode.
    const otpAuthUrl = await $("#otpauth-url").getText();
    const device = await mailslurp.mfaController.createTotpDeviceForOtpAuthUrl({
      createTotpDeviceOtpAuthUrlOptions: { otpAuthUrl },
    });
    try {
      const { code: setupCode } = await mailslurp.mfaController.getTotpDeviceCode({ id: device.id });
      await $("#code").setValue(setupCode);
      await $("button=Turn on 2FA").click();
      await expect($('[role="status"]')).toHaveText("Two-factor authentication is on. Sign in to continue.");

      await $("#email").setValue(email);
      await $("#password").setValue(password);
      await $("button=Sign in").click();
      await expect($("h1")).toHaveText("Enter your authenticator code");

      await $("#code").setValue(await freshCode(device.id, setupCode));
      await $("button=Verify").click();
      await expect($('[role="status"]')).toHaveText(`Signed in as ${email}`);
    } finally {
      await mailslurp.mfaController.deleteTotpDevice({ id: device.id });
    }
  });
});
//</gen>
