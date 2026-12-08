package com.mailslurp.examples.otp;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mailslurp.apis.PhoneControllerApi;
import com.mailslurp.apis.SmsControllerApi;
import com.mailslurp.apis.WaitForControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.models.ExtractCodesOptions;
import com.mailslurp.models.ExtractCodesResult;
import com.mailslurp.models.PhoneNumberProjection;
import com.mailslurp.models.SmsDto;
import com.mailslurp.models.WaitForSingleSmsOptions;
import com.mailslurp.examples.otp.pages.ConfirmSignUpPage;
import com.mailslurp.examples.otp.pages.SignInPage;
import com.mailslurp.examples.otp.pages.WelcomePage;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.support.ui.WebDriverWait;

/**
 * The same flow with a texted code: sign up to https://playground-sms.mailslurp.com with a MailSlurp
 * phone number, read the code from the SMS through the API, confirm, sign in, then delete the
 * playground user so the number can sign up again. Sends one real SMS, so it only runs when
 * RUN_SMS_TEST=true (make test-sms).
 */
@EnabledIfEnvironmentVariable(named = "RUN_SMS_TEST", matches = "true")
class SmsOtpSignUpTest {
    private static final String PLAYGROUND_URL = "https://playground-sms.mailslurp.com";
    // A fixed password lets a later run sign in and remove a user an interrupted run left behind.
    private static final String PASSWORD = "test-password-123";

    private final ApiClient mailslurp = MailSlurpClient.fromEnvironment();
    private final PhoneControllerApi phones = new PhoneControllerApi(mailslurp);
    private final WaitForControllerApi waitFor = new WaitForControllerApi(mailslurp);
    private final SmsControllerApi sms = new SmsControllerApi(mailslurp);

    private WebDriver driver;

    @BeforeEach
    void setUp() {
        driver = Browser.headlessChrome();
    }

    @Test
    void signsUpWithTheCodeFromTheText() throws Exception {
        PhoneNumberProjection phone = testPhone();
        removeLeftoverUser(phone.getPhoneNumber());

        // Only count texts that arrive after this test asks for a code.
        OffsetDateTime since = OffsetDateTime.now();
        ConfirmSignUpPage confirmPage = new SignInPage(driver)
                .open(PLAYGROUND_URL)
                .goToSignUp()
                .signUpWithPhone(phone.getPhoneNumber().replaceFirst("^\\+1", ""), PASSWORD)
                .awaitCodeField();

        SmsDto text = waitFor.waitForLatestSms(new WaitForSingleSmsOptions()
                        .phoneNumberId(phone.getId())
                        .since(since)
                        .unreadOnly(true)
                        .timeout(60_000L))
                .execute();
        assertTrue(text.getBody().contains("demo-sms verification code"), "not the playground's text");

        ExtractCodesResult codes = sms.getSmsCodes(text.getId())
                .extractCodesOptions(new ExtractCodesOptions()
                        .method(ExtractCodesOptions.MethodEnum.PATTERN)
                        .minLength(6)
                        .maxLength(6))
                .execute();
        assertTrue(codes.getFound(), "no code found in the SMS");
        System.out.printf("SMS: %s%nCode %s found by %s%n", text.getBody(), codes.getCode(), codes.getMethodUsed());

        WelcomePage welcome = confirmPage
                .enterCode(codes.getCode())
                .submit()
                .signIn(phone.getPhoneNumber(), PASSWORD);
        assertTrue(welcome.isSignedIn());
        assertEquals("Welcome", welcome.heading());
        Browser.screenshot(driver, "sms-otp-welcome");

        assertEquals("deleted", deleteSignedInUser());
    }

    /** MAILSLURP_PHONE_ID if set, otherwise the first US number in the account. */
    private PhoneNumberProjection testPhone() throws Exception {
        String pinned = System.getenv("MAILSLURP_PHONE_ID");
        List<PhoneNumberProjection> found = phones.getPhoneNumbers().phoneCountry("US").size(100).execute().getContent();
        return found.stream()
                .filter(p -> pinned == null || pinned.isBlank() || p.getId().toString().equals(pinned.trim()))
                .findFirst()
                .orElseThrow(() -> new IllegalStateException("This test needs a US phone number in your MailSlurp account."));
    }

    /**
     * The playground's username is the phone number, so each number can hold one account. If an earlier
     * run stopped before cleaning up, sign in as that user and delete it.
     */
    private void removeLeftoverUser(String phoneNumber) {
        new SignInPage(driver).open(PLAYGROUND_URL).signIn(phoneNumber, PASSWORD);
        By greeting = By.cssSelector("[data-test='greetings-nav']");
        By refused = By.xpath("//*[contains(text(),'User does not exist') or contains(text(),'Incorrect username or password') or contains(text(),'not confirmed')]");
        new WebDriverWait(driver, Duration.ofSeconds(15)).until(d ->
                !d.findElements(greeting).isEmpty() || !d.findElements(refused).isEmpty());
        if (!driver.findElements(greeting).isEmpty()) {
            assertEquals("deleted", deleteSignedInUser());
            System.out.println("Removed a playground user left by an earlier run");
        } else if (driver.getPageSource().contains("not confirmed")) {
            throw new IllegalStateException(phoneNumber + " has an unconfirmed playground account. Use another number.");
        }
    }

    /** Deletes the signed-in Cognito user with its own access token, from inside the page. */
    private String deleteSignedInUser() {
        return (String) ((JavascriptExecutor) driver).executeAsyncScript("""
                const done = arguments[arguments.length - 1];
                const key = Object.keys(localStorage).find(k =>
                    k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));
                if (!key) { done('no session'); return; }
                const token = localStorage.getItem(key);
                const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
                fetch(new URL(payload.iss).origin + '/', {
                  method: 'POST',
                  headers: {
                    'content-type': 'application/x-amz-json-1.1',
                    'x-amz-target': 'AWSCognitoIdentityProviderService.DeleteUser'
                  },
                  body: JSON.stringify({ AccessToken: token })
                }).then(r => {
                  if (r.ok) { localStorage.clear(); done('deleted'); }
                  else { r.text().then(t => done('failed: ' + t)); }
                })
                  .catch(e => done('failed: ' + e));
                """);
    }

    @AfterEach
    void tearDown() {
        if (driver != null) driver.quit();
    }
}
