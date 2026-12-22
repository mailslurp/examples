*** Settings ***
Documentation       A real text to a real number. MailSlurp's SMS Playground signs up with a phone
...                 number and texts a verification code through AWS; the test reads it from a
...                 MailSlurp phone number, so no physical phone or SMS provider account is needed.
...
...                 Needs MAILSLURP_SMS_API_KEY, an API key for an account with a US phone number
...                 (MAILSLURP_PHONE_ID picks one). Without it the test is skipped and says why.
Resource            ../resources/northwind.resource
Resource            ../resources/playground.resource
# A second MailSlurp account, for the one that owns the number. The key is a Secret, so the
# import shows <secret> in the log.
Library             ../resources/MailSlurpLibrary.py    api_key=${SMS_API_KEY}    AS    SmsAccount
Test Tags           sms    real-sms    third-party


*** Variables ***
${SMS_API_KEY: Secret}      %{MAILSLURP_SMS_API_KEY=}
${SMS_PLAYGROUND}           https://playground-sms.mailslurp.com


*** Test Cases ***
# <gen>rf_sms_real_number
Sign Up With The Code Texted To A MailSlurp Number
    Skip If    not os.environ.get("MAILSLURP_SMS_API_KEY")
    ...    Set MAILSLURP_SMS_API_KEY to an API key for an account with a US phone number to run this test.
    ${phone}=    SmsAccount.Get Test Phone Number    US    phone_id=%{MAILSLURP_PHONE_ID=}
    # Fixed, so a later run can sign in and remove an account a failed run left behind.
    VAR    ${password: Secret}    %{MAILSLURP_SMS_PLAYGROUND_PASSWORD=test-password-123}
    Remove Leftover Playground User    ${phone.phone_number}    ${password}

    New Page    ${SMS_PLAYGROUND}
    Click    [data-test=sign-in-create-account-link]
    # The form takes the national number; the dial-code picker supplies +1.
    Fill Text    [data-test=phone-number-input]    ${phone.phone_number.removeprefix("+1")}
    Fill Secret    [data-test=sign-up-non-phone-number-input]    ${password}
    ${since}=    SmsAccount.Note The Time
    Click    [data-test=sign-up-create-account-button]
    Wait For Elements State    [data-test=confirm-sign-up-confirmation-code-input]    visible

    ${text}=    SmsAccount.Wait For SMS Matching    ${phone}    verification code    since=${since}
    ${code}=    Extract Code    ${text.body}    label=code is
    Fill Text    [data-test=confirm-sign-up-confirmation-code-input]    ${code}
    Click    [data-test=confirm-sign-up-confirm-button]

    Sign In To Playground    ${phone.phone_number}    ${password}
    Wait For Elements State    [data-test=greetings-nav]    visible
    Delete The Signed-In Playground User    # frees the number for the next run
# </gen>



*** Keywords ***
Remove Leftover Playground User
    [Documentation]    The Playground's username is the phone number, so delete any account an
    ...    earlier run left behind.
    [Arguments]    ${phone_number}    ${password}
    New Page    ${SMS_PLAYGROUND}
    Sign In To Playground    ${phone_number}    ${password}
    ${outcome}=    Wait Until Keyword Succeeds    15s    250ms    Sign-In Outcome
    IF    $outcome == "signed in"
        Delete The Signed-In Playground User
    ELSE IF    "not confirmed" in $outcome
        Fail    The number has an unconfirmed Playground account. Use another number.
    END

Sign-In Outcome
    ${signed_in}=    Get Element Count    [data-test=greetings-nav]
    IF    ${signed_in}    RETURN    signed in
    ${body}=    Get Text    body
    ${refusal}=    Evaluate
    ...    re.search(r"User does not exist|Incorrect username or password|not confirmed", $body, re.I)
    Should Be True    $refusal    The Playground has neither signed in nor refused the sign-in yet
    RETURN    ${refusal.group(0)}
