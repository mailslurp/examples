package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.ALERT;
import static com.mailslurp.examples.selenium.Northwind.testId;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlContains;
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
 * Recipe: request a magic link, pick the right link from the email, check where it points before
 * the browser opens it, and confirm it signs in exactly once.
 */
class MagicLinkTest extends NorthwindTest {

    // <gen>selenium_java_magic_link
    @Test
    void aMagicLinkSignsInOnce() throws Exception {
        app.open("/magic-link");
        driver.findElement(By.id("email")).sendKeys(inbox.getEmailAddress());
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Email me a link");
        app.waitForStatus("We sent a sign-in link");

        Email email = mail.waitForEmail("Sign in to Northwind Tickets", since);
        List<String> links = new EmailControllerApi(mailslurp).getEmailLinks(email.getId()).execute().getLinks();
        // The email also links to the home page and the help centre. Take only the verify link,
        // and refuse it if it points at another host before driver.get() opens it.
        URI link = Messages.pickLink(links, NorthwindApp.URL, Pattern.compile("/api/auth/magic-link/verify"));
        assertTrue(link.getQuery().contains("callbackURL=%2Faccount") || link.getQuery().contains("callbackURL=/account"));

        driver.get(link.toString());
        wait.until(urlMatches(Northwind.ACCOUNT));
        assertEquals(inbox.getEmailAddress(), app.text(testId("account-email")));

        // The same link must not sign in again: drop the session and open it a second time.
        driver.manage().deleteAllCookies();
        driver.get(link.toString());
        wait.until(urlContains("/sign-in?error=INVALID_TOKEN"));
        assertEquals("That sign-in link is invalid or has expired.", app.text(ALERT));
    }
    // </gen>
}
