*** Settings ***
Documentation       Page steps for Northwind Tickets in Browser library. Swap the locators for
...                 your own app's.
Library             Browser    timeout=10s
Resource            common.resource


*** Keywords ***
Open Northwind
    [Arguments]    ${path}=/
    New Page    ${APP_URL}${path}

Press Button
    [Documentation]    Click the button with exactly this label (the header has a
    ...    "Create account" link too).
    [Arguments]    ${label}
    Click    button:text-is("${label}")

# <gen>rf_sign_up_steps
Sign Up
    [Documentation]    Fill in the sign-up form and return the time of the click, so the email
    ...    wait ignores anything that arrived before it.
    [Arguments]    ${name}    ${email}    ${password}
    Open Northwind    /sign-up
    Fill Text    id=name    ${name}
    Fill Text    id=email    ${email}
    Fill Secret    id=password    ${password}
    ${since}=    Note The Time
    Press Button    Create account
    Get Text    h1    ==    Check your email
    RETURN    ${since}

Submit Email Code
    [Arguments]    ${code}
    Fill Text    id=code    ${code}
    Press Button    Verify email
# </gen>

Create Verified Account
    [Documentation]    Sign up and confirm the emailed code; returns the password.
    [Arguments]    ${inbox}    ${name}
    ${password}=    New Password
    ${since}=    Sign Up    ${name}    ${inbox.email_address}    ${password}
    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}
    ${code}=    Get Verification Code    ${email}
    Submit Email Code    ${code}
    Get Url    matches    ${ACCOUNT_PAGE}
    RETURN    ${password}

Sign In
    [Arguments]    ${email}    ${password}
    Open Northwind    /sign-in
    Fill Text    id=email    ${email}
    Fill Secret    id=password    ${password}
    Press Button    Sign in

Sign Out
    Press Button    Sign out
    Get Text    h1    ==    Sign in
