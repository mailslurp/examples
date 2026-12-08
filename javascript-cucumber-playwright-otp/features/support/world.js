// The custom World: Cucumber creates a new one for every scenario, so each scenario gets its own
// browser page, inbox or phone, and code. Steps share state through `this`.
import { setDefaultTimeout, setWorldConstructor, World } from "@cucumber/cucumber";
import { MailSlurp } from "mailslurp-client";

// Waiting for a real email or SMS takes longer than Cucumber's 5-second default.
setDefaultTimeout(90_000);

export class OtpWorld extends World {
  constructor(options) {
    super(options);
    const apiKey = process.env.MAILSLURP_API_KEY;
    if (!apiKey) throw new Error("Set MAILSLURP_API_KEY");
    this.mailslurp = new MailSlurp({ apiKey });
    this.context = undefined; // Playwright browser context, opened in the Before hook
    this.page = undefined;
    this.inbox = undefined; // MailSlurp inbox for email scenarios
    this.phone = undefined; // MailSlurp phone number for SMS scenarios
    this.username = undefined; // what the app signs in with: email address or phone number
    this.password = undefined;
    this.since = undefined; // when sign-up was submitted; older messages are ignored
    this.code = undefined; // the one-time code read from the email or SMS
  }
}

setWorldConstructor(OtpWorld);
