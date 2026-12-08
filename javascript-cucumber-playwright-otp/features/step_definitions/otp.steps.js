// Reusable steps for one-time code sign-up. The Given/When steps for each channel set up the World;
// the confirm and sign-in steps work for both email and SMS because they only read this.code,
// this.username and this.password.
import { Given, Then, When } from "@cucumber/cucumber";
import { randomUUID } from "node:crypto";
import {
  EMAIL_APP_URL,
  SMS_APP_PASSWORD,
  SMS_APP_URL,
  findTestPhone,
  onlyCode,
  removeLeftoverSmsUser,
  selectors,
  signIn,
} from "../support/playground.js";

// Ask the API for six-digit codes only, using pattern matching with no AI fallback.
const SIX_DIGITS = { method: "PATTERN", allowFallback: false, minLength: 6, maxLength: 6, maxCandidates: 5 };

// ---- Email ----

Given("a new test inbox", async function () {
  this.inbox = await this.mailslurp.createInboxWithOptions({ expiresIn: 600_000 });
  this.username = this.inbox.emailAddress;
  this.password = `Test-${randomUUID()}`;
});

When("I sign up with that email address", async function () {
  await this.page.goto(EMAIL_APP_URL);
  await this.page.click(selectors.createAccountLink);
  await this.page.fill("input[name=email]", this.username);
  await this.page.fill("input[name=password]", this.password);
  this.since = new Date();
  await this.page.click(selectors.createAccountButton);
  await this.page.locator(selectors.codeInput).waitFor();
});

Then("I receive a verification code by email", async function () {
  const email = await this.mailslurp.waitController.waitForMatchingFirstEmail({
    inboxId: this.inbox.id,
    since: this.since,
    timeout: 60_000,
    unreadOnly: true,
    matchOptions: { matches: [{ field: "SUBJECT", should: "CONTAIN", value: "confirm your email" }] },
  });
  const result = await this.mailslurp.emailController.getEmailCodes({
    emailId: email.id,
    extractCodesOptions: SIX_DIGITS,
  });
  this.code = onlyCode(result);
  this.log(`Code from "${email.subject}"`);
});

// ---- SMS ----

Given("a test phone number", async function () {
  this.phone = await findTestPhone(this.mailslurp);
  if (!this.phone) {
    this.log("No US phone number in this MailSlurp account, so the SMS scenario is skipped.");
    return "skipped";
  }
  this.username = this.phone.phoneNumber;
  this.password = SMS_APP_PASSWORD;
  await removeLeftoverSmsUser(this.page, this.username);
});

When("I sign up with that phone number", async function () {
  await this.page.goto(SMS_APP_URL);
  await this.page.click(selectors.createAccountLink);
  // The form takes the number without +1; the country code select supplies it.
  await this.page.fill('[data-test="phone-number-input"]', this.username.replace(/^\+1/, ""));
  await this.page.fill('[data-test="sign-up-non-phone-number-input"]', this.password);
  this.since = new Date();
  await this.page.click(selectors.createAccountButton);
  await this.page.locator(selectors.codeInput).waitFor();
});

Then("I receive a verification code by SMS", async function () {
  const [sms] = await this.mailslurp.waitController.waitForSms({
    waitForSmsConditions: {
      phoneNumberId: this.phone.id,
      since: this.since,
      count: 1,
      timeout: 60_000,
      matches: [{ field: "BODY", should: "CONTAIN", value: "demo-sms verification code" }],
    },
  });
  const result = await this.mailslurp.smsController.getSmsCodes({
    smsId: sms.id,
    extractCodesOptions: SIX_DIGITS,
  });
  this.code = onlyCode(result);
  this.log(`Code from an SMS sent by ${sms.fromNumber}`);
});

// ---- Shared by both channels ----

When("I confirm my account with the code", async function () {
  await this.page.fill(selectors.codeInput, this.code);
  await this.page.click(selectors.confirmButton);
});

Then("I can sign in to my new account", async function () {
  await signIn(this.page, this.username, this.password);
  await this.page.locator(selectors.signedIn).waitFor();
});
