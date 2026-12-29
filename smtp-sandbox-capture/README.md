# Test email with a MailSlurp SMTP sandbox

Use Node.js 22.12 or later. Run `npm ci`, then `npm test` for offline checks.
Provide `MAILSLURP_API_KEY` through your shell or CI secret store. Keep it out of source control and logs.

## Capture an outgoing message

Run `npm run capture`. Each run creates a virtual inbox that expires after ten minutes, obtains its capture-only TLS login, submits a synthetic password reset and waits for the exact recipient and subject. It checks the body and prints only the outcome. This consumes one inbox creation and one capture.

The example uses the SDK when it exposes the setup and wait methods. With the pinned client it calls those two API endpoints directly. A timeout or quota error stops the run. Never retry with ordinary SMTP credentials.

See the [dashboard walkthrough](https://www.mailslurp.com/guides/smtp-sandbox-captured-emails/) and the [parallel CI example](https://www.mailslurp.com/product/email-sandbox/#smtp-code).

## Check a provider template

SMTP capture exercises the mailer in your application. To test how a provider resolves template variables or rewrites links, use a separate, fresh MailSlurp inbox that you control. Copy its ID and email address. Set a unique marker in the test subject and use synthetic data.

```sh
INBOX_ID="your-inbox-id" SUBJECT_MARKER=QA-42 EXPECTED_TEXT=Receipt \
  EXPECTED_HOST=shop.example npm run provider
```

Replace the example values with your test data. When the script prints **Ready**, direct one approved provider proof to that inbox address within 60 seconds. The script only reads mail. It checks the subject, a literal body string and at least one HTTPS link on the exact expected host. It never opens a link. With click tracking enabled, the host can be a tracking domain. Check the final destination separately.

- [Mailchimp](https://www.mailslurp.com/docs/mailchimp-email-testing/) campaign proofs can leave contact fields unresolved.
- [SendGrid](https://www.mailslurp.com/docs/sendgrid-email-testing/) sandbox mode validates a request without delivering a proof.
- [Resend](https://www.mailslurp.com/docs/resend-email-testing/) API calls bypass your application's SMTP settings.

Use a dedicated test address as the only recipient. Keep a real audience out of the test.
