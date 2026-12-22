// Recipe: enrol an authenticator app, then sign in with a TOTP code.
// A MailSlurp virtual TOTP device stands in for the phone app.
import { randomBytes } from "node:crypto";
import { test, expect, recordWait } from "./fixtures";
import { createVerifiedAccount, signIn, signOut } from "./lib/northwind";
import { freshTotpCode, totp } from "./lib/totp";

//<gen>cookbook_totp_enrol_and_sign_in
test("enrol an authenticator and sign in with a TOTP code", async ({ page, inbox, mail, mailslurp }, testInfo) => {
  const { password } = await createVerifiedAccount(page, mail, inbox);

  await page.goto("/account/two-factor");
  await page.getByLabel("Confirm your password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  // The enrolment page shows a QR code and the same otpauth:// link as text.
  const otpAuthUrl = await page.getByTestId("totp-uri").inputValue();
  expect(otpAuthUrl).toMatch(/^otpauth:\/\/totp\//);

  const device = await mailslurp.mfaController.createTotpDeviceForOtpAuthUrl({
    createTotpDeviceOtpAuthUrlOptions: { otpAuthUrl },
  });
  try {
    const enrolCode = await freshTotpCode(mailslurp, device.id);
    await page.getByLabel("Code from your app").fill(enrolCode);
    await page.getByRole("button", { name: "Turn on two-factor" }).click();
    await expect(page.getByTestId("two-factor-status")).toHaveText("On");

    await signOut(page);
    await signIn(page, inbox.emailAddress, password);
    await expect(page.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();

    const started = Date.now();
    const signInCode = await freshTotpCode(mailslurp, device.id, enrolCode);
    recordWait(testInfo, { kind: "totp", label: "next totp step", waitMs: Date.now() - started });
    await page.getByLabel("Authentication code").fill(signInCode);
    await page.getByRole("button", { name: "Verify" }).click();
    await expect(page).toHaveURL(/\/account$/);
  } finally {
    await mailslurp.mfaController.deleteTotpDevice({ id: device.id });
  }
});
//</gen>

//<gen>cookbook_totp_offline_matches
test("the offline generator matches the virtual authenticator", async ({ mailslurp }) => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const secret = [...randomBytes(20)].map((b) => alphabet[b % 32]).join("");
  const device = await mailslurp.mfaController.createTotpDeviceForBase32SecretKey({
    createTotpDeviceBase32SecretKeyOptions: { base32SecretKey: secret },
  });
  try {
    for (const at of [new Date(), new Date(Date.now() + 30_000), new Date("2030-01-01T00:00:00Z")]) {
      const { code } = await mailslurp.mfaController.getTotpDeviceCode({ id: device.id, at });
      expect(totp(secret, at.getTime())).toBe(code);
    }
  } finally {
    await mailslurp.mfaController.deleteTotpDevice({ id: device.id });
  }
});
//</gen>
