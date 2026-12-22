*** Settings ***
Documentation       The sign-up recipe again, with SeleniumLibrary driving Chrome instead of Browser
...                 library. Only the page steps change: the MailSlurp keywords are the same.
Library             SeleniumLibrary    timeout=10s
Resource            ../resources/common.resource
Test Setup          Open Browser    ${APP_URL}/sign-up    headlesschrome
...                 options=add_argument("--window-size=1280,900")
Test Teardown       Run Keywords    Close Browser    AND    Clean Up Test Inboxes
Test Tags           email    seleniumlibrary


*** Test Cases ***
# <gen>rf_selenium_signup
Sign Up And Confirm The Emailed Code With SeleniumLibrary
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    Input Text    id:name    Ada Lovelace
    Input Text    id:email    ${inbox.email_address}
    Input Password    id:password    ${password}
    ${since}=    Note The Time
    Click Button    xpath://button[normalize-space()="Create account"]
    Wait Until Element Contains    css:h1    Check your email

    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}
    ${code}=    Get Verification Code    ${email}
    Input Text    id:code    ${code}
    Click Button    xpath://button[normalize-space()="Verify email"]
    Wait Until Location Contains    /account
    Element Text Should Be    css:[data-testid=account-email]    ${inbox.email_address}
    Element Text Should Be    css:.status-on    Verified
# </gen>
