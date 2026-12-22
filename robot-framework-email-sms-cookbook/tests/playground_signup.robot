*** Settings ***
Documentation       A real third-party sender. MailSlurp's Playground signs users up with Amazon
...                 Cognito, so the confirmation email comes from AWS, not from code in this
...                 repository. The test confirms the account, signs in and deletes the user.
Resource            ../resources/northwind.resource
Resource            ../resources/playground.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email    third-party


*** Variables ***
${PLAYGROUND}       https://playground.mailslurp.com


*** Test Cases ***
# <gen>rf_playground
Confirm A Cognito Sign-Up With The Emailed Code
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    New Page    ${PLAYGROUND}
    Click    [data-test=sign-in-create-account-link]
    Fill Text    input[name=email]    ${inbox.email_address}
    Fill Secret    input[name=password]    ${password}
    ${since}=    Note The Time
    Click    [data-test=sign-up-create-account-button]

    # The single-page app swaps in the code form; Browser library waits for it, MailSlurp for the email.
    Wait For Elements State    [data-test=confirm-sign-up-confirmation-code-input]    visible
    ${email}=    Wait For Email Matching    ${inbox}    confirm your email    since=${since}    label=cognito code
    ${code}=    Get Verification Code    ${email}
    Fill Text    [data-test=confirm-sign-up-confirmation-code-input]    ${code}
    Click    [data-test=confirm-sign-up-confirm-button]

    Sign In To Playground    ${inbox.email_address}    ${password}
    Wait For Elements State    [data-test=greetings-nav]    visible
    Delete The Signed-In Playground User
# </gen>

