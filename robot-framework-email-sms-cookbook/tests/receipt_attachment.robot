*** Settings ***
Documentation       Check a receipt email's HTML, its link and its PDF attachment.
Resource            ../resources/northwind.resource
Test Teardown       Clean Up Test Inboxes
Test Tags           email    attachment


*** Test Cases ***
# <gen>rf_receipt
The Receipt Shows The Total, Links Back And Attaches A PDF
    ${inbox}=    Create Test Inbox
    Create Verified Account    ${inbox}    Mae Jemison
    ${order}=    Get Text    [data-testid=order-number]
    ${total}=    Get Text    [data-testid=order-total]

    ${since}=    Note The Time
    Press Button    Email my receipt
    Get Text    [role=status]    *=    We have emailed your receipt.
    ${email}=    Wait For Email Matching    ${inbox}    (order ${order})    since=${since}    label=receipt
    Should Match Regexp    ${email.subject}    ^Your tickets for .+ \\(order NW-\\d{6}\\)$

    # Load the email's HTML into the page and assert on it like any other page.
    Evaluate JavaScript    ${None}
    ...    (html) => { document.open(); document.write(html); document.close(); }
    ...    arg=${email.body}
    Get Text    h1    ==    Your tickets are confirmed
    Get Text    [data-order] tr:has-text("Total paid")    *=    ${total}
    Get Attribute    "View your tickets"    href    ^=    ${APP_URL}/

    # One PDF, with the right name, that opens and belongs to this order.
    Length Should Be    ${email.attachments}    1
    ${pdf}=    Read PDF Attachment    ${email}
    Should Be Equal    ${pdf}[name]    northwind-receipt-${order}.pdf
    Should Be Equal    ${pdf}[content_type]    application/pdf
    Should Be Equal    ${pdf}[title]    Northwind Tickets receipt ${order}
    Should Be Equal As Integers    ${pdf}[pages]    1
    Should Contain    ${pdf}[text]    ${order}
# </gen>
