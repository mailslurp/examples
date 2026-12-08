# Verify a Power Automate notification with a real inbox

An approval and an email are separate events. Use an eligible test user for the approval itself. Route a separate application notification to a fresh MailSlurp inbox, then check the recipient, subject and run reference. The two actions in this custom connector also work for flows that send notifications without an approval.

## Import the example

1. Open **Custom connectors** in your Power Automate environment. Choose **New custom connector** and **Import an OpenAPI file**.
2. Name your connector and select `mailslurp-qa-receipts.swagger.json`. Review the HTTPS host and API-key header. Create the connector, then create a connection with a MailSlurp key for your QA environment.
3. In a manually triggered cloud flow, create a run reference with `guid()` and record the start with `utcNow()`. Use **Create an expiring test inbox**. The default lifetime is ten minutes. For a human approval, create the inbox after the approval finishes and before sending the notification.
4. Send the application's notification to the returned **emailAddress**. Include the run reference in the subject. Keep approval assignments in the test tenant.
5. Use **Wait for a notification** with the returned inbox **id**, a timeout of 60000 milliseconds and the recorded start. Compare **to** with the inbox address and **subject** with the expected subject for this run. Use a **Terminate** action with status **Failed** when the checks fail.
6. In a second run, suppress the notification in your test app. The wait should fail. A successful send action alone does not verify receipt.

The connector declares only the fields used by these checks. The underlying API can return additional email content. Enable secure inputs and outputs on actions that handle message contents or links. Keep keys in connection credentials.

[MailSlurp Power Automate documentation](https://www.mailslurp.com/docs/power-automate/) · [Microsoft OpenAPI connector tutorial](https://learn.microsoft.com/en-us/connectors/custom-connectors/define-openapi-definition) · [Upstream MailSlurp connector](https://github.com/microsoft/PowerPlatformConnectors/tree/dev/certified-connectors/MailSlurp)

![Power Automate Definition tab after importing the two receipt actions](connector-actions.jpg)

## Check the API contract before wiring up the flow

Run `make test` to check the operation parameters, response fields and authentication definition offline. For a real delivery check, set `MAILSLURP_API_KEY` in the environment and run `node verify-receipt.mjs` with Node.js 22. The script creates three ten-minute QA inboxes, sends one notification from one to another and checks its recipient, unique subject and delivery time. It also waits on the untouched third inbox and expects HTTP 408. It prints only the outcomes. This check runs over HTTPS. Use Power Automate run history separately to verify your connection, your sending action and your approval decision.
