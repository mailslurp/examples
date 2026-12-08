# Test email verification in Cypress

Signs up on the [MailSlurp playground](https://playground.mailslurp.com) with a new MailSlurp inbox, reads the six-digit confirmation code from the delivered email, confirms the account and signs in.

The MailSlurp client runs in Cypress's Node process (`cypress.config.js`) and the spec calls it through `cy.task`, so the API key never reaches browser code.

Explained in [How to test email verification in Cypress](https://www.mailslurp.com/examples/cypress-js/).

## Run

```bash
npm install
MAILSLURP_API_KEY=your-api-key npm test
```

Or `make test` with `API_KEY` in `../.env`.

To test your own app, set `CYPRESS_BASE_URL` and change the selectors and the subject in `cypress/e2e/signup-email.cy.js`.
