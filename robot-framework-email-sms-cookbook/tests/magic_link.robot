*** Settings ***
Documentation       Request a magic link, check where it points, then open it once.
Resource            ../resources/northwind.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email


*** Test Cases ***
# <gen>rf_magic_link
A Magic Link Signs In Once
    ${inbox}=    Create Test Inbox
    Open Northwind    /magic-link
    Fill Text    id=email    ${inbox.email_address}
    ${since}=    Note The Time
    Press Button    Email me a link
    Get Text    [role=status]    *=    We sent a sign-in link
    ${email}=    Wait For Email Matching    ${inbox}    Sign in to Northwind Tickets    since=${since}

    # The email also links to the home page and the help centre, and repeats the button's URL as
    # text. Take only the verify link, and refuse it if it points anywhere but this app.
    ${links}=    Get Email Links    ${email}
    ${link}=    Pick Link    ${links}    origin=${APP_URL}    path=^/api/auth/magic-link/verify$
    Should Contain    ${link}    callbackURL=%2Faccount

    Go To    ${link}
    Get Url    matches    ${ACCOUNT_PAGE}
    Get Text    [data-testid=account-email]    ==    ${inbox.email_address}

    # The same link must not sign anyone in again: drop the session and open it a second time.
    Delete All Cookies
    Go To    ${link}
    Get Url    *=    error=INVALID_TOKEN
    Get Text    [role=alert]    ==    That sign-in link is invalid or has expired.
# </gen>
