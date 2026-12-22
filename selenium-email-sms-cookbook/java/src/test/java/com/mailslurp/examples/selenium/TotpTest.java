package com.mailslurp.examples.selenium;

import static com.mailslurp.examples.selenium.Northwind.HEADING;
import static com.mailslurp.examples.selenium.Northwind.testId;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.openqa.selenium.support.ui.ExpectedConditions.textToBe;
import static org.openqa.selenium.support.ui.ExpectedConditions.urlMatches;

import com.mailslurp.apis.MfaControllerApi;
import com.mailslurp.models.CreateTotpDeviceOtpAuthUrlOptions;
import com.mailslurp.models.TotpDeviceDto;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;

/** Recipe: enrol an authenticator app, then sign in with a TOTP code from a MailSlurp virtual device. */
class TotpTest extends NorthwindTest {

    // <gen>selenium_java_totp
    @Test
    void enrolAnAuthenticatorAndSignInWithTotp() throws Exception {
        String password = app.createVerifiedAccount(mail, inbox.getEmailAddress(), "Katherine Johnson");

        app.open("/account/two-factor");
        driver.findElement(By.id("password")).sendKeys(password);
        app.submit("Continue");
        // The enrolment page shows a QR code and the same otpauth:// link as text.
        String otpAuthUrl = wait.until(d -> d.findElement(By.id("totp-uri")).getDomProperty("value"));
        assertTrue(otpAuthUrl.startsWith("otpauth://totp/"));

        MfaControllerApi mfa = new MfaControllerApi(mailslurp);
        TotpDeviceDto device = mfa.createTotpDeviceForOtpAuthUrl(
                new CreateTotpDeviceOtpAuthUrlOptions().otpAuthUrl(otpAuthUrl)).execute();
        try {
            String enrolCode = Totp.freshCode(mfa, device.getId(), null);
            driver.findElement(By.id("code")).sendKeys(enrolCode);
            app.submit("Turn on two-factor");
            wait.until(textToBe(testId("two-factor-status"), "On"));

            app.signOut();
            app.signIn(inbox.getEmailAddress(), password);
            wait.until(textToBe(HEADING, "Two-factor authentication"));

            long started = System.currentTimeMillis();
            String signInCode = Totp.freshCode(mfa, device.getId(), enrolCode);
            timings.recordWait("totp", "next totp step", System.currentTimeMillis() - started, null);
            driver.findElement(By.id("code")).sendKeys(signInCode);
            app.submit("Verify");
            wait.until(urlMatches(Northwind.ACCOUNT));
        } finally {
            mfa.deleteTotpDevice(device.getId()).execute();
        }
    }
    // </gen>
}
