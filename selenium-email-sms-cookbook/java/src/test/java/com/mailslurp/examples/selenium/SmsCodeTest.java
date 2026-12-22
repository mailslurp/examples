package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.ALERT;
import static com.mailslurp.examples.selenium.Northwind.HEADING;
import static com.mailslurp.examples.selenium.Northwind.testId;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBe;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBePresentInElementLocated;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlMatches;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;

/**
 * Recipe: sign in with a texted code, ask for a new one, and use the latest. The demo app's memory
 * SMS transport stands in for an SMS provider, so this runs anywhere without a phone.
 * SmsRealNumberTest does the same with a real text to a real number.
 */
class SmsCodeTest extends NorthwindTest {

    // <gen>selenium_java_sms_code
    @Test
    void signInWithTheLatestTextedCodeAfterAResend() {
        TestPhone phone = new TestPhone(timings);
        app.open("/sign-in/phone");
        driver.findElement(By.id("phone")).sendKeys(phone.number);
        OffsetDateTime firstSince = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Text me a code");
        wait.until(textToBe(HEADING, "Enter the code we texted you"));
        String firstText = (String) phone.waitForSms(firstSince, "sms code").get("body");

        OffsetDateTime resendSince = OffsetDateTime.now(ZoneOffset.UTC);
        app.submit("Send a new code");
        app.waitForStatus("We texted you a new code.");
        String latestText = (String) phone.waitForSms(resendSince, "resent sms code").get("body");

        String oldCode = Messages.extractCode(firstText, "code is");
        String newCode = Messages.extractCode(latestText, "code is");
        assertNotEquals(oldCode, newCode);

        driver.findElement(By.id("code")).sendKeys(oldCode);
        app.submit("Verify and sign in");
        wait.until(textToBePresentInElementLocated(ALERT, "That code is incorrect"));

        driver.findElement(By.id("code")).clear();
        driver.findElement(By.id("code")).sendKeys(newCode);
        app.submit("Verify and sign in");
        wait.until(urlMatches(Northwind.ACCOUNT));
        assertEquals(phone.number, app.text(testId("account-phone")));
    }
    // </gen>
}
