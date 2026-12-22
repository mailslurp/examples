*** Settings ***
Documentation       Steps for MailSlurp's Playground apps, which sign users up with Amazon Cognito.
Library             Browser    timeout=10s


*** Keywords ***
Sign In To Playground
    [Arguments]    ${username}    ${password}
    Fill Text    [data-test=username-input]    ${username}
    Fill Secret    [data-test=sign-in-password-input]    ${password}
    Click    [data-test=sign-in-sign-in-button]

# <gen>rf_playground_delete
Delete The Signed-In Playground User
    [Documentation]    Cognito's DeleteUser call with the access token the Playground stored at
    ...    sign-in. It runs inside the page, so the token never becomes a Robot Framework
    ...    variable and can't end up in log.html.
    ${status}=    Evaluate JavaScript    ${None}
    ...    async () => {
    ...      const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    ...      const token = localStorage.getItem(key);
    ...      const { iss } = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    ...      const response = await fetch(new URL(iss).origin + "/", {
    ...        method: "POST",
    ...        headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser" },
    ...        body: JSON.stringify({ AccessToken: token }),
    ...      });
    ...      return response.status;
    ...    }
    Should Be Equal As Integers    ${status}    200
# </gen>
