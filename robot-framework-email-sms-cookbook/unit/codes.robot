*** Settings ***
Documentation       Offline, data-driven tests for Extract Code (resources/Messages.py). They need no
...                 browser, no app and no API key: robot unit/
Library             ../resources/Messages.py
Test Template       Code Should Be Extracted
Test Tags           unit


# <gen>rf_unit_codes
*** Test Cases ***    MESSAGE    LABEL    EXPECTED
The code after the label wins over other numbers
    ...    Your verification code is 482913. It expires in 5 minutes. Order 123456.
    ...    verification code is    482913
A code in its own HTML paragraph doesn't join the next word
    ...    <p>Your code is</p><p>482913</p><p>Expires in 10 minutes</p>    code is    482913
One standalone six-digit number is accepted without a label
    ...    Use 739201 to finish signing in.    code is    739201
Prices, dates and postcodes are not codes
    ...    Total $1,250.50 on 2026-12-22. Wellington 6011. Your code: 550123    code:    550123
Entities are decoded before matching
    ...    Your code&nbsp;is&nbsp;<b>204918</b>&nbsp;&mdash; thanks    code is    204918
Two different labelled codes are refused
    [Template]    Extraction Should Fail
    Your code is 111111. Your code is 222222.    code is    Found 2 different labelled codes*
Two unlabelled numbers are refused
    [Template]    Extraction Should Fail
    Order 123456 shipped from 654321.    code is    Expected one 6-digit code, found 2*
# </gen>
No code at all is refused
    [Template]    Extraction Should Fail
    Thanks for signing up.    code is    Expected one 6-digit code, found 0*


*** Keywords ***
Code Should Be Extracted
    [Arguments]    ${message}    ${label}    ${expected}
    ${code}=    Extract Code    ${message}    label=${label}
    Should Be Equal    ${code}    ${expected}

Extraction Should Fail
    [Arguments]    ${message}    ${label}    ${error}
    Run Keyword And Expect Error    ${error}    Extract Code    ${message}    label=${label}
