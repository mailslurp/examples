*** Settings ***
Documentation       Sign in with a texted code, ask for a new one and use the latest. The demo app's
...                 memory SMS transport stands in for an SMS provider, so this runs anywhere.
...                 sms_real_number.robot does the same with a real text to a real number.
Resource            ../resources/northwind.resource
Test Tags           sms


*** Test Cases ***
# <gen>rf_sms_code
Sign In With The Latest Texted Code After A Resend
    ${phone}=    Fictional Phone Number
    Open Northwind    /sign-in/phone
    Fill Text    id=phone    ${phone}
    ${since}=    Note The Time
    Press Button    Text me a code
    Get Text    h1    ==    Enter the code we texted you
    ${first}=    Wait For Text In Test Outbox    ${phone}    since=${since}

    ${resent_since}=    Note The Time
    Press Button    Send a new code
    Get Text    [role=status]    *=    We texted you a new code.
    ${latest}=    Wait For Text In Test Outbox    ${phone}    since=${resent_since}    label=resent sms code

    ${old_code}=    Extract Code    ${first}[body]    label=code is
    ${new_code}=    Extract Code    ${latest}[body]    label=code is
    Should Not Be Equal    ${old_code}    ${new_code}
    Fill Text    id=code    ${old_code}
    Press Button    Verify and sign in
    Get Text    [role=alert]    *=    That code is incorrect
    Fill Text    id=code    ${new_code}
    Press Button    Verify and sign in
    Get Url    matches    ${ACCOUNT_PAGE}
    Get Text    [data-testid=account-phone]    ==    ${phone}
# </gen>


*** Keywords ***
Fictional Phone Number
    [Documentation]    A different US number for every test. 555-0100 to 555-0199 are reserved for fiction.
    ${number}=    Evaluate    f"+1{random.randint(201, 900)}55501{random.randint(0, 99):02d}"
    RETURN    ${number}
