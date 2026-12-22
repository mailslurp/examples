*** Settings ***
Documentation       Offline tests for Pick Link (resources/Messages.py).
Library             ../resources/Messages.py
Test Tags           unit


*** Variables ***
${APP}              http://localhost:4350
${VERIFY}           ^/api/auth/magic-link/verify$


*** Test Cases ***
The sign-in link is chosen and its duplicate counts once
    ${links}=    Create List
    ...    ${APP}/
    ...    ${APP}/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount
    ...    ${APP}/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount
    ...    ${APP}/help
    ${link}=    Pick Link    ${links}    origin=${APP}    path=${VERIFY}
    Should Be Equal    ${link}    ${APP}/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount

A link to another host is refused
    ${links}=    Create List    https://staging.example.com/api/auth/magic-link/verify?token=abc
    Run Keyword And Expect Error    Link points at https://staging.example.com, expected ${APP}
    ...    Pick Link    ${links}    origin=${APP}    path=${VERIFY}

Two different sign-in links are refused
    ${links}=    Create List
    ...    ${APP}/api/auth/magic-link/verify?token=abc
    ...    ${APP}/api/auth/magic-link/verify?token=def
    Run Keyword And Expect Error    Expected one link matching *, found 2
    ...    Pick Link    ${links}    origin=${APP}    path=${VERIFY}
