*** Settings ***
Documentation       Takes the guide's screenshots at a device scale factor of 2, with email
...                 addresses and IDs covered by grey bars before each capture.
...
...                 Logs: run one recipe into capture/results first, then this suite:
...                 robot --outputdir capture/results --test "Sign Up And Confirm The Emailed Code" tests
...                 robot --outputdir capture/output capture
Resource            ../resources/northwind.resource
Library             OperatingSystem
Suite Setup         Prepare Capture
Test Setup          New Context    viewport={'width': 640, 'height': 900}    deviceScaleFactor=2
Test Teardown       Clean Up Test Inboxes


*** Variables ***
${SHOTS}            ${CURDIR}/screenshots
${RESULTS}          ${CURDIR}/results
${REPORT_DIR}       ${RESULTS}    # a full run's results, for the report screenshot


*** Test Cases ***
Verification Screen With The Code Entered
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Ada Lovelace    ${inbox.email_address}    ${password}
    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}
    ${code}=    Get Verification Code    ${email}
    Fill Text    id=code    ${code}
    Evaluate JavaScript    ${None}    ${MASK}
    Take Screenshot    ${SHOTS}/app-verify-email-code-entered    selector=main    fileType=png

Verification Email
    ${inbox}=    Create Test Inbox
    ${password}=    New Password
    ${since}=    Sign Up    Ada Lovelace    ${inbox.email_address}    ${password}
    ${email}=    Wait For Email Matching    ${inbox}    Verify your email    since=${since}
    Evaluate JavaScript    ${None}
    ...    (html) => { document.open(); document.write(html); document.close(); }
    ...    arg=${email.body}
    Evaluate JavaScript    ${None}    ${MASK}
    Take Screenshot    ${SHOTS}/email-verification-code    fileType=png
    ...    crop={'x': 0, 'y': 0, 'width': 640, 'height': 548}

Keyword Tree In The Log
    [Setup]    New Context    viewport={'width': 1100, 'height': 1000}    deviceScaleFactor=2
    New Page    file://${RESULTS}/log.html
    Evaluate JavaScript    ${None}
    ...    () => { makeElementVisible("s1-s1-t1"); }
    Sleep    1s
    Evaluate JavaScript    ${None}
    ...    () => { for (const id of ["s1-s1-t1-k4", "s1-s1-t1-k5"]) expandElementWithId(id); }
    Sleep    1s
    Evaluate JavaScript    ${None}    ${MASK}
    Hide Run Times
    Take Screenshot    ${SHOTS}/log-keyword-tree    selector=id=s1-s1-t1    fileType=png

Report Summary
    [Setup]    New Context    viewport={'width': 1100, 'height': 900}    deviceScaleFactor=2
    New Page    file://${REPORT_DIR}/report.html
    Evaluate JavaScript    ${None}    ${MASK}
    Hide Run Times
    Take Screenshot    ${SHOTS}/report-summary    fileType=png
    ...    crop={'x': 0, 'y': 0, 'width': 864, 'height': 828}


*** Keywords ***
Hide Run Times
    [Documentation]    The run's dates and clock times are not part of what the screenshots show.
    Evaluate JavaScript    ${None}
    ...    () => {
    ...      for (const th of document.querySelectorAll("th")) {
    ...        if (/^(Start|End|Generated)/.test(th.textContent.trim())) th.parentElement.style.display = "none";
    ...      }
    ...      for (const cell of document.querySelectorAll("td.time")) cell.style.visibility = "hidden";
    ...      const generated = document.querySelector("#generated");
    ...      if (generated) generated.style.visibility = "hidden";
    ...    }

Prepare Capture
    New Browser    chromium    headless=True
    ${mask}=    Get File    ${CURDIR}/mask.js
    Set Suite Variable    ${MASK}    ${mask}
