package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.ALERT;
import static com.mailslurp.examples.selenium.Northwind.testId;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBePresentInElementLocated;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlMatches;

import com.mailslurp.apis.EmailControllerApi;
import com.mailslurp.models.Email;
import com.mailslurp.models.ExtractCodesOptions;
import com.mailslurp.models.ExtractCodesResult;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.openqa.selenium.By;

/** Recipe: sign up, read the 6-digit code from the verification email and confirm the account. */
class SignUpEmailCodeTest extends NorthwindTest {

    // <gen>selenium_java_signup_code
    // Three shoppers sign up at once, each with their own inbox and browser.
    @ParameterizedTest(name = "{0} signs up and confirms the emailed code")
    @ValueSource(strings = {"Ada Lovelace", "Grace Hopper", "Katherine Johnson"})
    void signUpAndConfirmTheEmailedCode(String name) throws Exception {
        OffsetDateTime since = app.signUp(name, inbox.getEmailAddress(), Northwind.newPassword());

        Email email = mail.waitForEmail("Verify your email", since);
        String code = Messages.extractCode(email.getBody(), "verification code is");

        app.submitEmailCode(code);
        wait.until(urlMatches(Northwind.ACCOUNT));
        assertEquals(inbox.getEmailAddress(), app.text(testId("account-email")));
        assertEquals("Verified", app.text(By.cssSelector("dd .status-on")));
    }
    // </gen>

    // <gen>selenium_java_server_side_code
    @Test
    void mailslurpExtractsTheSameCodeWhenToldItsLength() throws Exception {
        OffsetDateTime since = app.signUp("Mary Jackson", inbox.getEmailAddress(), Northwind.newPassword());
        Email email = mail.waitForEmail("Verify your email", since);

        // Server-side extraction: no HTML parsing in the test. Give it the length you expect,
        // so "5 minutes" in the preview text can't compete with the code.
        ExtractCodesResult result = new EmailControllerApi(mailslurp)
                .getEmailCodes(email.getId())
                .extractCodesOptions(new ExtractCodesOptions().minLength(6).maxLength(6))
                .execute();
        assertTrue(result.getFound());
        assertEquals(Messages.extractCode(email.getBody(), "verification code is"), result.getCode());
    }
    // </gen>

    // <gen>selenium_java_resend_code
    @Test
    void aResentCodeReplacesTheFirst() throws Exception {
        OffsetDateTime firstSince = app.signUp("Dorothy Vaughan", inbox.getEmailAddress(), Northwind.newPassword());
        Email first = mail.waitForEmail("Verify your email", firstSince);

        OffsetDateTime resendSince = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Send a new code");
        app.waitForStatus("We sent you a new code.");
        // A new `since` and unreadOnly skip the first email, so this is the resent one.
        Email second = mail.waitForEmail("Verify your email", resendSince);
        assertNotEquals(first.getId(), second.getId());

        String oldCode = Messages.extractCode(first.getBody(), "verification code is");
        String newCode = Messages.extractCode(second.getBody(), "verification code is");
        assertNotEquals(oldCode, newCode);

        app.submitEmailCode(oldCode);
        wait.until(textToBePresentInElementLocated(ALERT, "That code is incorrect"));
        driver.findElement(By.id("code")).clear();
        app.submitEmailCode(newCode);
        wait.until(urlMatches(Northwind.ACCOUNT));
    }
    // </gen>
}
