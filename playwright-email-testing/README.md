# Test email verification in Playwright

Use Node.js 22 or later. Run `npm ci` and `npm test` to check twelve sample messages locally. No account is needed. The code matcher is specific to the sample templates. Change the label and add a failing and a passing case when your template changes.

For a real signup, install Chromium with `npx playwright install chromium`. Set `MAILSLURP_API_KEY` in the environment using your secret manager, then run `npm run signup`. This creates a MailSlurp Playground test account, receives a real email and checks for the welcome screen. It deletes the inbox, which also has a ten-minute expiry. Deleting the inbox does not delete the Playground account. Run only against test services you control or have permission to use. Keep console output and browser artifacts private.

The real and offline cases are in tests/example.spec.ts. The signup needs a MailSlurp account with inbox creation and read access. Set retries to zero if a failing run must not create another test user.
