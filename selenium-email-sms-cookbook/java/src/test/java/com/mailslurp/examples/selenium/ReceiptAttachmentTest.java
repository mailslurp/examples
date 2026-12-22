package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.testId;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mailslurp.apis.EmailControllerApi;
import com.mailslurp.models.AttachmentMetaData;
import com.mailslurp.models.Email;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;

/** Recipe: check a receipt email's HTML, its link and its PDF attachment. */
class ReceiptAttachmentTest extends NorthwindTest {

    // <gen>selenium_java_receipt
    @Test
    void theReceiptShowsTheTotalLinksBackAndAttachesAPdf() throws Exception {
        app.createVerifiedAccount(mail, inbox.getEmailAddress(), "Ada Lovelace");
        String orderNumber = app.text(testId("order-number"));
        String total = app.text(testId("order-total"));

        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Email my receipt");
        app.waitForStatus("We have emailed your receipt.");
        Email email = mail.waitForEmail("(order " + orderNumber + ")", since);
        assertTrue(email.getSubject().matches("Your tickets for .+ \\(order NW-\\d{6}\\)"));

        // Open the email's HTML in the browser and check it with ordinary locators.
        String html = Base64.getEncoder().encodeToString(email.getBody().getBytes(StandardCharsets.UTF_8));
        driver.get("data:text/html;charset=utf-8;base64," + html);
        assertEquals("Your tickets are confirmed", app.text(By.tagName("h1")));
        WebElement totalRow = driver.findElement(By.xpath("//table[@data-order]//tr[contains(., 'Total paid')]"));
        assertTrue(totalRow.getText().contains(total), totalRow.getText());
        String href = driver.findElement(By.linkText("View your tickets")).getDomAttribute("href");
        assertEquals(URI.create(NorthwindApp.URL).getAuthority(), URI.create(href).getAuthority());

        // One PDF, with the right name, that opens and belongs to this order.
        assertEquals(1, email.getAttachments().size());
        String attachmentId = email.getAttachments().get(0);
        EmailControllerApi emails = new EmailControllerApi(mailslurp);
        AttachmentMetaData meta = emails.getAttachmentMetaData(email.getId(), attachmentId).execute();
        assertEquals("northwind-receipt-" + orderNumber + ".pdf", meta.getName());
        assertEquals("application/pdf", meta.getContentType());
        String base64 = emails.downloadAttachmentBase64(email.getId(), attachmentId).execute().getBase64FileContents();
        try (PDDocument pdf = Loader.loadPDF(Base64.getDecoder().decode(base64))) {
            assertEquals("Northwind Tickets receipt " + orderNumber, pdf.getDocumentInformation().getTitle());
            assertEquals(1, pdf.getNumberOfPages());
        }
    }
    // </gen>
}
