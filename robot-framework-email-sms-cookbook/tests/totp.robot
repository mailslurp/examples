*** Settings ***
Documentation       Enrol an authenticator app, then sign in with a TOTP code from a MailSlurp
...                 virtual authenticator.
Resource            ../resources/northwind.resource
Test Tags           email    totp    slow


*** Test Cases ***
# <gen>rf_totp_test
Enrol An Authenticator And Sign In With A TOTP Code
    [Teardown]    Run Keywords    Delete Virtual Authenticators    AND    Clean Up Test Inboxes
    ${inbox}=    Create Test Inbox
    ${password}=    Create Verified Account    ${inbox}    Katherine Johnson

    Open Northwind    /account/two-factor
    Fill Secret    id=password    ${password}
    Press Button    Continue
    # The enrolment page shows a QR code and the same otpauth:// link as text.
    ${otpauth_url}=    Get Property    id=totp-uri    value
    Should Start With    ${otpauth_url}    otpauth://totp/
    ${device}=    Create Virtual Authenticator    ${otpauth_url}

    ${enrol_code}=    Get TOTP Code    ${device}
    Fill Text    id=code    ${enrol_code}
    Press Button    Turn on two-factor
    Get Text    [data-testid=two-factor-status]    ==    On

    Sign Out
    Sign In    ${inbox.email_address}    ${password}
    Get Text    h1    ==    Two-factor authentication
    # The enrolment code may still be current, and it was used once already.
    ${code}=    Get TOTP Code    ${device}    previous=${enrol_code}
    Fill Text    id=code    ${code}
    Press Button    Verify
    Get Url    matches    ${ACCOUNT_PAGE}
# </gen>
