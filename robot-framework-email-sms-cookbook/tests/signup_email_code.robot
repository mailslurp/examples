*** Settings ***
Documentation       Sign up, read the emailed verification code and enter it; read the same code
...                 with MailSlurp's extractor; then make sure only a resent code works.
Resource            ../resources/northwind.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email


*** Test Cases ***
# <gen>rf_signup_code
Sign Up And Confirm The Emailed Code
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Ada Lovelace    ${inbox.email_address}    ${password}

    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}
    ${code}=    Get Verification Code    ${email}

    Submit Email Code    ${code}
    Get Url    matches    ${ACCOUNT_PAGE}
    Get Text    [data-testid=account-email]    ==    ${inbox.email_address}
    Get Text    .status-on    ==    Verified
# </gen>

# <gen>rf_both_extractors
MailSlurp And The Test Read The Same Code
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Mary Jackson    ${inbox.email_address}    ${password}
    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}

    # Server-side, told the length to expect, and client-side, anchored on the label.
    ${from_api}=    Get Verification Code    ${email}    length=6
    ${from_text}=    Extract Code    ${email.body}    label=verification code is
    Should Be Equal    ${from_api}    ${from_text}
# </gen>

# <gen>rf_resend_code
Only The Latest Code Works After A Resend
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Dorothy Vaughan    ${inbox.email_address}    ${password}
    ${first}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}

    # A new `since`, taken just before the resend click, skips the first email.
    ${resent_since}=    Note The Time
    Press Button    Send a new code
    Get Text    [role=status]    *=    We sent you a new code.
    ${second}=    Wait For Email Matching    ${inbox}    Verify your email    since=${resent_since}    label=resent code
    Should Not Be Equal    ${second.id}    ${first.id}

    ${old_code}=    Get Verification Code    ${first}
    ${new_code}=    Get Verification Code    ${second}
    Should Not Be Equal    ${old_code}    ${new_code}
    Submit Email Code    ${old_code}
    Get Text    [role=alert]    *=    That code is incorrect
    Submit Email Code    ${new_code}
    Get Url    matches    ${ACCOUNT_PAGE}
# </gen>
