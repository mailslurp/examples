// SMS code: sign up to MailSlurp's SMS demo app with a real MailSlurp phone number, read the texted
// code through the API and enter it. Each run sends one real SMS. The spec is skipped when the
// account has no US phone number and MAILSLURP_PHONE_ID is not set.
import { SmsMatchOptionFieldEnum, SmsMatchOptionShouldEnum } from "mailslurp-client";
import { mailslurp } from "../support/mailslurp.js";
import { deleteSignedInUser, findTestPhone, removeLeftoverUser, signIn, signUp } from "../support/playground-sms.js";

//<gen>wdio_2fa_sms
describe("SMS code", () => {
  let phone;

  before(async function () {
    phone = await findTestPhone();
    if (!phone) this.skip(); // no US number in the account: nothing to text
  });

  it("signs up with the code texted to a real phone number", async () => {
    await removeLeftoverUser(phone.phoneNumber);

    // Only count texts that arrive after this sign-up asks for a code.
    const since = new Date();
    await signUp(phone.phoneNumber);

    const [sms] = await mailslurp.waitController.waitForSms({
      waitForSmsConditions: {
        phoneNumberId: phone.id,
        since,
        count: 1,
        timeout: 60_000,
        matches: [
          {
            field: SmsMatchOptionFieldEnum.BODY,
            should: SmsMatchOptionShouldEnum.CONTAIN,
            value: "demo-sms verification code",
          },
        ],
      },
    });
    const { found, code } = await mailslurp.smsController.getSmsCodes({
      smsId: sms.id,
      extractCodesOptions: { method: "PATTERN", minLength: 6, maxLength: 6 },
    });
    expect(found).toBe(true);

    await $('[data-test="confirm-sign-up-confirmation-code-input"]').setValue(code);
    await $('[data-test="confirm-sign-up-confirm-button"]').click();
    await signIn(phone.phoneNumber);
    await expect($('[data-test="greetings-nav"]')).toBeDisplayed();

    // Free the number for the next run.
    await deleteSignedInUser();
  });
});
//</gen>
