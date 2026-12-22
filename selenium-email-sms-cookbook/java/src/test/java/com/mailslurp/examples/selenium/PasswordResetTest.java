package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.ALERT;
import static com.mailslurp.examples.selenium.Northwind.HEADING;
import static com.mailslurp.examples.selenium.Northwind.STATUS;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBe;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBePresentInElementLocated;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlMatches;

import com.mailslurp.apis.EmailControllerApi;
import com.mailslurp.models.Email;
import java.net.URI;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;

/**
 * Recipe: request a password reset, follow the emailed link, set a new password, then prove the old
 * password stops working and the link can't be reused.
 */
class PasswordResetTest extends NorthwindTest {

    // <gen>selenium_java_password_reset
    @Test
    void resetThePasswordFromTheEmailedLink() throws Exception {
        String oldPassword = app.createVerifiedAccount(mail, inbox.getEmailAddress(), "Ada Lovelace");
        app.signOut();

        app.open("/forgot-password");
        driver.findElement(By.id("email")).sendKeys(inbox.getEmailAddress());
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Send reset link");
        app.waitForStatus("we've emailed a link");

        Email email = mail.waitForEmail("Reset your Northwind Tickets password", since);
        List<String> links = new EmailControllerApi(mailslurp).getEmailLinks(email.getId()).execute().getLinks();
        URI link = Messages.pickLink(links, NorthwindApp.URL, Pattern.compile("/api/auth/reset-password/[\\w-]+"));

        String newPassword = Northwind.newPassword();
        driver.get(link.toString());
        wait.until(textToBe(HEADING, "Choose a new password"));
        driver.findElement(By.id("password")).sendKeys(newPassword);
        driver.findElement(By.id("confirm")).sendKeys(newPassword);
        app.submit("Save new password");
        wait.until(textToBe(STATUS, "Your password has been changed. Sign in with your new password."));

        app.signIn(inbox.getEmailAddress(), oldPassword);
        wait.until(textToBePresentInElementLocated(ALERT, "That email and password do not match an account."));

        app.signIn(inbox.getEmailAddress(), newPassword);
        wait.until(urlMatches(Northwind.ACCOUNT));

        // A reset link works once.
        driver.get(link.toString());
        wait.until(textToBe(HEADING, "This reset link has expired"));
        assertEquals("The link is invalid or has already been used.", app.text(ALERT));
    }
    // </gen>
}
