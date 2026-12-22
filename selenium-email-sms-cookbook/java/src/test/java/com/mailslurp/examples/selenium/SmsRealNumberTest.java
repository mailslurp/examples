package com.mailslurp.examples.selenium;

import static org.openqa.selenium.support.ui.ExpectedConditions.elementToBeClickable;
import static org.openqa.selenium.support.ui.ExpectedConditions.or;
import static org.openqa.selenium.support.ui.ExpectedConditions.visibilityOfElementLocated;

import com.mailslurp.apis.PhoneControllerApi;
import com.mailslurp.apis.WaitForControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.models.PhoneNumberDto;
import com.mailslurp.models.PhoneNumberProjection;
import com.mailslurp.models.SmsMatchOption;
import com.mailslurp.models.SmsPreview;
import com.mailslurp.models.WaitForSmsConditions;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.openqa.selenium.By;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.support.ui.WebDriverWait;

/**
 * Recipe: a real SMS to a real number. MailSlurp's SMS Playground signs up with a phone number and texts
 * a verification code through AWS. The test reads that text from a MailSlurp phone number, so no
 * physical phone or SMS provider account is needed.
 *
 * <p>Needs MAILSLURP_SMS_API_KEY: an API key for an account that has a US phone number (optionally pin
 * one with MAILSLURP_PHONE_ID). Without it JUnit skips the test.
 */
@EnabledIfEnvironmentVariable(named = "MAILSLURP_SMS_API_KEY", matches = ".+")
class SmsRealNumberTest {
    static final String PLAYGROUND = "https://playground-sms.mailslurp.com";
    static final String PASSWORD = "test-password-123";

    WebDriver driver;
    WebDriverWait wait;

    @BeforeEach
    void browser() throws Exception {
        driver = Browsers.chrome();
        wait = new WebDriverWait(driver, Duration.ofSeconds(15));
    }

    @AfterEach
    void close() {
        if (driver != null) driver.quit();
    }

    // <gen>selenium_java_sms_real_number
    @Test
    void signUpWithTheSmsCodeSentToARealNumber() throws Exception {
        ApiClient mailslurp = MailSlurpClient.create(System.getenv("MAILSLURP_SMS_API_KEY"));
        Phone phone = findTestPhone(mailslurp);
        String phoneNumber = phone.number();
        removeLeftoverUser(phoneNumber);

        driver.get(PLAYGROUND);
        wait.until(elementToBeClickable(PlaygroundSignUpTest.dataTest("sign-in-create-account-link"))).click();
        // The form takes the national number; the dial-code picker supplies +1.
        wait.until(visibilityOfElementLocated(PlaygroundSignUpTest.dataTest("phone-number-input")))
                .sendKeys(phoneNumber.replaceFirst("^\\+1", ""));
        driver.findElement(PlaygroundSignUpTest.dataTest("sign-up-non-phone-number-input")).sendKeys(PASSWORD);
        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
        driver.findElement(PlaygroundSignUpTest.dataTest("sign-up-create-account-button")).click();
        By codeField = PlaygroundSignUpTest.dataTest("confirm-sign-up-confirmation-code-input");
        wait.until(visibilityOfElementLocated(codeField));

        long started = System.currentTimeMillis();
        List<SmsPreview> texts = new WaitForControllerApi(mailslurp).waitForSms(new WaitForSmsConditions()
                        .phoneNumberId(phone.id())
                        .since(since)
                        .count(1L)
                        .timeout(60_000L)
                        .addMatchesItem(new SmsMatchOption()
                                .field(SmsMatchOption.FieldEnum.BODY)
                                .should(SmsMatchOption.ShouldEnum.CONTAIN)
                                .value("verification code")))
                .execute();
        SmsPreview sms = texts.get(0);
        System.out.printf("real sms code: waited %d ms, delivered %d ms after the action%n",
                System.currentTimeMillis() - started, Duration.between(since, sms.getCreatedAt()).toMillis());

        driver.findElement(codeField).sendKeys(Messages.extractCode(sms.getBody(), "code is"));
        driver.findElement(PlaygroundSignUpTest.dataTest("confirm-sign-up-confirm-button")).click();
        signIn(phoneNumber);
        wait.until(visibilityOfElementLocated(PlaygroundSignUpTest.dataTest("greetings-nav")));
        PlaygroundSignUpTest.deleteSignedInUser(driver); // free the number for the next run
    }
    // </gen>

    record Phone(UUID id, String number) {}

    static Phone findTestPhone(ApiClient mailslurp) throws Exception {
        PhoneControllerApi phones = new PhoneControllerApi(mailslurp);
        String pinned = System.getenv("MAILSLURP_PHONE_ID");
        if (pinned != null && !pinned.isBlank()) {
            PhoneNumberDto phone = phones.getPhoneNumber(UUID.fromString(pinned.trim())).execute();
            return new Phone(phone.getId(), phone.getPhoneNumber());
        }
        List<PhoneNumberProjection> content = phones.getPhoneNumbers().phoneCountry("US").execute().getContent();
        if (content == null || content.isEmpty()) throw new IllegalStateException("This test needs a US phone number in the MailSlurp account.");
        return new Phone(content.get(0).getId(), content.get(0).getPhoneNumber());
    }

    void signIn(String phoneNumber) {
        wait.until(visibilityOfElementLocated(PlaygroundSignUpTest.dataTest("username-input"))).sendKeys(phoneNumber);
        driver.findElement(PlaygroundSignUpTest.dataTest("sign-in-password-input")).sendKeys(PASSWORD);
        driver.findElement(PlaygroundSignUpTest.dataTest("sign-in-sign-in-button")).click();
    }

    /** The playground's username is the phone number, so delete any user an earlier run left behind. */
    void removeLeftoverUser(String phoneNumber) throws Exception {
        driver.get(PLAYGROUND);
        signIn(phoneNumber);
        By greeting = PlaygroundSignUpTest.dataTest("greetings-nav");
        By failed = By.xpath("//*[contains(text(), 'User does not exist') or contains(text(), 'Incorrect username or password') or contains(text(), 'not confirmed')]");
        wait.until(or(visibilityOfElementLocated(greeting), visibilityOfElementLocated(failed)));
        if (!driver.findElements(greeting).isEmpty()) {
            PlaygroundSignUpTest.deleteSignedInUser(driver);
            driver.manage().deleteAllCookies();
            ((org.openqa.selenium.JavascriptExecutor) driver).executeScript("localStorage.clear()");
        } else if (driver.getPageSource().contains("not confirmed")) {
            throw new IllegalStateException("The number has an unconfirmed playground account. Use another number.");
        }
    }
}
