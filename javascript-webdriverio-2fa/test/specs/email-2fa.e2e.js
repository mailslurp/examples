// Email code: sign up to MailSlurp's demo app with a new inbox, read the emailed code and enter it.
import { mailslurp } from "../support/mailslurp.js";

//<gen>wdio_2fa_email
describe("Email code", () => {
  it("signs up with the code emailed to a new inbox", async () => {
    const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 600_000 });
    const password = "Test-password-42!";
    try {
      await browser.url("https://playground.mailslurp.com");
      await $('[data-test="sign-in-create-account-link"]').click();
      await $('input[name="email"]').setValue(inbox.emailAddress);
      await $('input[name="password"]').setValue(password);
      await $('[data-test="sign-up-create-account-button"]').click();

      // Wait on MailSlurp's side for the email, then pull the code out of it.
      const email = await mailslurp.waitController.waitForLatestEmail({
        inboxId: inbox.id,
        timeout: 60_000,
        unreadOnly: true,
      });
      const { found, code } = await mailslurp.emailController.getEmailCodes({
        emailId: email.id,
        extractCodesOptions: { method: "PATTERN", minLength: 6, maxLength: 6 },
      });
      expect(found).toBe(true);

      await $('[data-test="confirm-sign-up-confirmation-code-input"]').setValue(code);
      await $('[data-test="confirm-sign-up-confirm-button"]').click();
      await $('[data-test="username-input"]').setValue(inbox.emailAddress);
      await $('[data-test="sign-in-password-input"]').setValue(password);
      await $('[data-test="sign-in-sign-in-button"]').click();
      await expect($('[data-test="greetings-nav"]')).toBeDisplayed();
    } finally {
      await mailslurp.deleteInbox(inbox.id);
    }
  });
});
//</gen>
