package com.mailslurp.examples.otp;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mailslurp.apis.EmailControllerApi;
import com.mailslurp.apis.InboxControllerApi;
import com.mailslurp.apis.WaitForControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.models.Email;
import com.mailslurp.models.ExtractCodesOptions;
import com.mailslurp.models.ExtractCodesResult;
import com.mailslurp.models.InboxDto;
import com.mailslurp.examples.otp.pages.ConfirmSignUpPage;
import com.mailslurp.examples.otp.pages.SignInPage;
import com.mailslurp.examples.otp.pages.WelcomePage;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.WebDriver;

/**
 * Signs up to https://playground.mailslurp.com with a new MailSlurp inbox, reads the one-time code
 * from the confirmation email through the API, confirms the account and signs in.
 */
class EmailOtpSignUpTest {
    private static final String PLAYGROUND_URL = "https://playground.mailslurp.com";

    private final ApiClient mailslurp = MailSlurpClient.fromEnvironment();
    private final InboxControllerApi inboxes = new InboxControllerApi(mailslurp);
    private final WaitForControllerApi waitFor = new WaitForControllerApi(mailslurp);
    private final EmailControllerApi emails = new EmailControllerApi(mailslurp);

    private WebDriver driver;
    private InboxDto inbox;

    @BeforeEach
    void setUp() throws Exception {
        driver = Browser.headlessChrome();
        inbox = inboxes.createInboxWithDefaults().execute();
    }

    @Test
    void signsUpWithTheCodeFromTheConfirmationEmail() throws Exception {
        String password = "Test-" + UUID.randomUUID();

        // 1. Sign up in the browser with the new inbox's address.
        ConfirmSignUpPage confirmPage = new SignInPage(driver)
                .open(PLAYGROUND_URL)
                .goToSignUp()
                .signUpWithEmail(inbox.getEmailAddress(), password)
                .awaitCodeField();

        // 2. Wait on MailSlurp's side for the confirmation email. No sleep, no polling loop.
        Email email = waitFor.waitForLatestEmail()
                .inboxId(inbox.getId())
                .timeout(60_000L)
                .unreadOnly(true)
                .execute();
        assertEquals("Please confirm your email address", email.getSubject());

        // 3. Ask MailSlurp for the one-time code in the email.
        ExtractCodesResult codes = emails.getEmailCodes(email.getId())
                .extractCodesOptions(new ExtractCodesOptions()
                        .method(ExtractCodesOptions.MethodEnum.PATTERN)
                        .minLength(6)
                        .maxLength(6))
                .execute();
        assertTrue(codes.getFound(), "no code found in the email");
        String code = codes.getCode();
        assertTrue(code.matches("\\d{6}"), "expected a six-digit code");
        System.out.printf("Email: \"%s\" / %s%n", email.getSubject(), email.getBody());
        System.out.printf("Code %s found by %s%n", code, codes.getMethodUsed());

        // 4. Type the code, confirm the account, sign in and check the signed-in view.
        confirmPage.enterCode(code);
        Browser.screenshot(driver, "email-otp-code-entered");
        WelcomePage welcome = confirmPage
                .submit()
                .signIn(inbox.getEmailAddress(), password);
        assertTrue(welcome.isSignedIn());
        assertEquals("Welcome", welcome.heading());
        System.out.println("Signed in and saw: " + welcome.heading());
        Browser.screenshot(driver, "email-otp-welcome");
    }

    @AfterEach
    void tearDown() throws Exception {
        if (driver != null) driver.quit();
        if (inbox != null) inboxes.deleteInbox(inbox.getId()).execute();
    }
}
