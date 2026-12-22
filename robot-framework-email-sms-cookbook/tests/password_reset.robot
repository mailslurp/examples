*** Settings ***
Documentation       Reset a password from the emailed link, then prove the old password and the
...                 link stop working.
Resource            ../resources/northwind.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email


*** Test Cases ***
# <gen>rf_password_reset
Reset The Password From The Emailed Link
    ${inbox}=    Create Test Inbox
    ${old_password}=    Create Verified Account    ${inbox}    Grace Hopper
    Sign Out

    Open Northwind    /forgot-password
    Fill Text    id=email    ${inbox.email_address}
    ${since}=    Note The Time
    Press Button    Send reset link
    Get Text    [role=status]    *=    we've emailed a link
    ${email}=    Wait For Email Matching    ${inbox}    Reset your Northwind Tickets password    since=${since}
    ${links}=    Get Email Links    ${email}
    ${link}=    Pick Link    ${links}    origin=${APP_URL}    path=^/api/auth/reset-password/[\\w-]+$

    ${new_password}=    New Password
    Go To    ${link}
    Get Text    h1    ==    Choose a new password
    Fill Secret    id=password    ${new_password}
    Fill Secret    id=confirm    ${new_password}
    Press Button    Save new password
    Get Text    [role=status]    *=    Your password has been changed.

    Sign In    ${inbox.email_address}    ${old_password}
    Get Text    [role=alert]    *=    That email and password do not match an account.
    Sign In    ${inbox.email_address}    ${new_password}
    Get Url    matches    ${ACCOUNT_PAGE}

    Go To    ${link}    # a reset link works once
    Get Text    h1    ==    This reset link has expired
# </gen>
