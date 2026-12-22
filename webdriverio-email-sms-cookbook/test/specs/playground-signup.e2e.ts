// Recipe: a real third-party sender. MailSlurp's Playground is a demo app whose sign-up is handled
// by Amazon Cognito, so the confirmation email comes from AWS, not from code in this repository.
// The test confirms the account with that code, signs in, then deletes the user.
import { $, browser, expect } from "@wdio/globals";
import { newInbox, waitForEmail } from "../support/mailslurp.ts";
import { extractCode } from "../support/messages.ts";

const PLAYGROUND = "https://playground.mailslurp.com";

//<gen>wdio_cookbook_playground_signup
describe("sign-up on a third-party app (Amazon Cognito)", () => {
  it("confirms the sign-up with the emailed code", async () => {
    const inbox = await newInbox();
    const password = `Pg-${crypto.randomUUID()}`;

    // browser.url takes any origin: no special handling for a page outside baseUrl.
    await browser.url(PLAYGROUND);
    await $("[data-test=sign-in-create-account-link]").click();
    await $("input[name=email]").setValue(inbox.emailAddress);
    await $("input[name=password]").setValue(password, { mask: true });
    const createAccount = await $("[data-test=sign-up-create-account-button]");
    const since = new Date();
    await createAccount.click();
    await expect($("[data-test=confirm-sign-up-confirmation-code-input]")).toBeDisplayed();

    const email = await waitForEmail({ inbox, subject: "confirm your email", since, label: "cognito code" });
    await $("[data-test=confirm-sign-up-confirmation-code-input]").setValue(extractCode(email.body ?? "", { label: /code is/ }));
    await $("[data-test=confirm-sign-up-confirm-button]").click();

    await $("[data-test=username-input]").setValue(inbox.emailAddress);
    await $("[data-test=sign-in-password-input]").setValue(password, { mask: true });
    await $("[data-test=sign-in-sign-in-button]").click();
    await expect($("[data-test=greetings-nav]")).toBeDisplayed();

    await deleteCognitoUser(); // leave nothing behind
  });
});
//</gen>

//<gen>wdio_cookbook_cognito_delete
// Cognito's DeleteUser call, with the access token the Playground stored at sign-in. The token is
// read from the page with browser.execute; the request is made from Node.
async function deleteCognitoUser() {
  const accessToken = await browser.execute(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error("No signed-in Playground session to delete.");
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  const response = await fetch(`${new URL(iss).origin}/`, {
    method: "POST",
    headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
    body: JSON.stringify({ AccessToken: accessToken }),
  });
  expect(response.status).toBe(200);
}
//</gen>
