# Follow an emailed sign-in link in a fresh browser

Seed: `tests/seed.spec.ts`. Application: the MailSlurp test application's magic-link page.
Review the existing fixtures in `tests/fixtures.ts` before generating a spec.

## Scenario

A user requests a link in one browser and opens their email in another. This demo allows that behavior. The second browser should show the signed-in dashboard.

1. Open the magic-link form. Fill **Email address** with the current test's `inbox.emailAddress`.
2. Choose **Send magic link** and check the message asking the user to check their email.
3. Use the `signInLink` fixture. It waits for a message delivered to this inbox, checks the recipient and subject, and accepts the login link only on the configured application's origin and validation path.
4. Open the received link in a new browser context with no cookies from the first page.
5. Verify that both the dashboard and the logout control are visible. Close the second browser page.

Treat a timeout, an unexpected destination or a missing dashboard as a failed test. Keep keys and signed URLs out of shared reports. The example spec is `tests/email-in-a-fresh-browser.spec.ts`.
