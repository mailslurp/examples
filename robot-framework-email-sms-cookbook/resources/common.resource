*** Settings ***
Documentation       The MailSlurp, app and message keywords every suite uses, whichever browser
...                 library drives the page, plus the per-test cleanup.
Library             pabot.PabotLib
Library             MailSlurpLibrary.py
Library             NorthwindApp.py
Library             Messages.py


*** Variables ***
${APP_URL}          %{APP_URL=http://localhost:4350}
${ACCOUNT_PAGE}     /account(\\?.*)?$


*** Keywords ***
# <gen>rf_clean_up
Clean Up Test Inboxes
    [Documentation]    Test teardown: on failure, log what the test's inbox received, then
    ...    delete it whether the test passed or not.
    Run Keyword If Test Failed    Log Received Emails
    Delete Test Inboxes
# </gen>

# <gen>rf_new_password
New Password
    [Documentation]    A random password as a Robot Framework Secret, so log.html and
    ...    output.xml show <secret> wherever it is used.
    ${password}=    Evaluate    robot.api.types.Secret(f"Nw-{uuid.uuid4()}")    modules=robot.api.types,uuid
    RETURN    ${password}
# </gen>
