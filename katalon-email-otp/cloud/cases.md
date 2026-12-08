# Katalon True named-inbox cases

Use two project-level **MailSlurp Inbox** secrets named `reviewer alpha` and `reviewer beta`. Register a fresh, unused MailSlurp address for each case and keep both inboxes active through the run. Enter the matching UUID, address and a QA workspace key in Katalon's secret form. Give each case its own test password using Katalon's project secrets. The playground uses email confirmation at signup and password login after confirmation.

Create the two manual test cases below in one cloud repository. Replace the address and password references with the corresponding project values. Use a fresh browser profile for each case. In the case editor, keep the request and code entry together so delivery can occur after the named-inbox step begins.

| Step | reviewer-alpha-signup | reviewer-beta-signup |
|---|---|---|
| Open signup | Open https://playground.mailslurp.com and choose Create account. | Open https://playground.mailslurp.com and choose Create account. |
| Prepare the account | Fill the email field with the alpha address and the password field with the alpha test password. | Fill the email field with the beta address and the password field with the beta test password. |
| Request and enter the code | Submit the signup form. In the confirmation form, enter the OTP from reviewer alpha inbox in the confirmation code field, then confirm. | Submit the signup form. In the confirmation form, enter the OTP from reviewer beta inbox in the confirmation code field, then confirm. |
| Prove the result | Sign in with the alpha email and alpha password. Verify that the Welcome heading and Sign Out button appear. | Sign in with the beta email and beta password. Verify that the Welcome heading and Sign Out button appear. |

Run the cases separately first, then select both in a cloud Agentic Test Run with parallelism two and fresh signup addresses. Replace each named inbox's details when re-running signup with a new address. A repeated signup for an existing user exercises a different application path. Check both final signed-in screens. The OTP entry in Katalon's report is normally redacted.

The two worker cases still need a native cloud verdict. If the runner resolves the OTP before it submits the form, inspect the step order and the delivery window in that tenant. An OTP-field step passing by itself cannot prove the account was confirmed.

[Katalon email OTP configuration](https://docs.katalon.com/katalon-platform/resolve-email-otp-in-ai-runs) · [Agentic Test Run](https://docs.katalon.com/katalon-platform/execute/agentic-executions/create-an-agentic-test-run)
