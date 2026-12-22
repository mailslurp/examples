*** Settings ***
Documentation       Measures two ways to wait for an email side by side: MailSlurp's wait endpoint
...                 (one held request) and Wait Until Keyword Succeeds listing the inbox every
...                 250 ms. Each round asks the app for a new code and waits for it one way or the
...                 other. The waits go into the timings CSV when TIMINGS_FILE is set.
Resource            ../resources/northwind.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email    slow    measure


*** Variables ***
${ROUNDS}           4


*** Test Cases ***
Wait For Resent Codes Both Ways
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Katherine Johnson    ${inbox.email_address}    ${password}
    Wait For Email Matching    ${inbox}    Verify your email    since=${since}

    FOR    ${round}    IN RANGE    ${{ int($ROUNDS) * 2 }}
        ${resent_since}=    Note The Time
        Press Button    Send a new code
        Get Text    [role=status]    *=    We sent you a new code.
        # Alternate, so both ways see the same conditions over the run.
        IF    ${round} % 2 == 0
            Wait For Email Matching    ${inbox}    Verify your email    since=${resent_since}
            ...    label=resent code (strategy)
        ELSE
            ${started}=    Note The Time
            # <gen>rf_wuks
            ${email}=    Wait Until Keyword Succeeds    60s    250ms
            ...    Find Unread Email    ${inbox}    Verify your email    ${resent_since}
            # </gen>
            Record Email Wait    ${email}    since=${resent_since}    started=${started}
            ...    strategy=wuks    label=resent code (strategy)
        END
    END
