package com.mailslurp.examples.northwind;

import static com.microsoft.playwright.assertions.PlaywrightAssertions.assertThat;

import com.mailslurp.apis.InboxControllerApi;
import com.mailslurp.apis.MfaControllerApi;
import com.mailslurp.apis.WaitForControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.clients.Configuration;
import com.mailslurp.models.CreateInboxDto;
import com.mailslurp.models.CreateTotpDeviceOtpAuthUrlOptions;
import com.mailslurp.models.Email;
import com.mailslurp.models.InboxDto;
import com.mailslurp.models.MatchOption;
import com.mailslurp.models.MatchOptions;
import com.mailslurp.models.TotpDeviceDto;
import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.options.AriaRole;
import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Sign-up with an emailed code, then TOTP two-factor, against the Northwind Tickets demo app. */
class NorthwindSignUpTest {
    static final String APP_URL = "http://localhost:4318";
    static Process app;
    static Playwright playwright;
    static Browser browser;
    static ApiClient mailslurp;

    BrowserContext context;
    Page page;
    InboxDto inbox;

    @BeforeAll
    static void start() throws Exception {
        String apiKey = System.getenv("MAILSLURP_API_KEY");
        if (apiKey == null || apiKey.isBlank()) throw new IllegalStateException("Set MAILSLURP_API_KEY");
        ProcessBuilder server = new ProcessBuilder("node", "server.js")
                .directory(new File("../../auth-test-app"))
                .inheritIO();
        server.environment().putAll(java.util.Map.of(
                "PORT", "4318", "APP_URL", APP_URL, "MAIL_TRANSPORT", "mailslurp", "SMS_TRANSPORT", "memory"));
        app = server.start();
        waitForHealth();

        mailslurp = Configuration.getDefaultApiClient();
        mailslurp.setApiKey(apiKey);
        mailslurp.setReadTimeout(90_000); // longer than the email wait below

        playwright = Playwright.create();
        browser = playwright.chromium().launch();
    }

    @AfterAll
    static void stop() {
        if (browser != null) browser.close();
        if (playwright != null) playwright.close();
        if (app != null) app.destroy();
    }

    // <gen>cookbook_java_inbox
    @BeforeEach
    void newInboxAndBrowser() throws Exception {
        inbox = new InboxControllerApi(mailslurp)
                .createInboxWithOptions(new CreateInboxDto().expiresIn(15 * 60_000L))
                .execute();
        context = browser.newContext(new Browser.NewContextOptions().setBaseURL(APP_URL));
        page = context.newPage();
    }

    @AfterEach
    void cleanUp() throws Exception {
        context.close();
        new InboxControllerApi(mailslurp).deleteInbox(inbox.getId()).execute();
    }
    // </gen>

    // <gen>cookbook_java_signup_code
    @Test
    void signUpAndConfirmTheEmailedCode() throws Exception {
        signUp("Grace Hopper");
        assertThat(page.getByTestId("account-email")).hasText(inbox.getEmailAddress());
        assertThat(page.getByText("Verified", new Page.GetByTextOptions().setExact(true))).isVisible();
    }

    String signUp(String name) throws Exception {
        String password = "Nw-" + UUID.randomUUID();
        page.navigate("/sign-up");
        page.getByLabel("Full name").fill(name);
        page.getByLabel("Email").fill(inbox.getEmailAddress());
        page.getByLabel("Password").fill(password);
        OffsetDateTime since = OffsetDateTime.now();
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Create account")).click();

        Email email = new WaitForControllerApi(mailslurp)
                .waitForMatchingFirstEmail(inbox.getId(), new MatchOptions().matches(List.of(new MatchOption()
                        .field(MatchOption.FieldEnum.SUBJECT)
                        .should(MatchOption.ShouldEnum.CONTAIN)
                        .value("Verify your email"))))
                .since(since)
                .unreadOnly(true)
                .timeout(60_000L)
                .execute();

        page.getByLabel("Verification code").fill(extractCode(email.getBody()));
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Verify email")).click();
        assertThat(page).hasURL(Pattern.compile("/account"));
        return password;
    }

    /** The 6-digit number after "code is", with tags turned into spaces first. */
    static String extractCode(String html) {
        String text = html.replaceAll("(?is)<(style|head)\\b.*?</\\1>", " ").replaceAll("<[^>]+>", " ");
        Matcher m = Pattern.compile("(?i)code is\\s*(\\d{6})(?!\\d)").matcher(text.replaceAll("\\s+", " "));
        if (!m.find()) throw new AssertionError("No labelled 6-digit code in the email");
        return m.group(1);
    }
    // </gen>

    // <gen>cookbook_java_totp
    @Test
    void enrolAnAuthenticatorAndSignInWithTotp() throws Exception {
        String password = signUp("Katherine Johnson");
        page.navigate("/account/two-factor");
        page.getByLabel("Confirm your password").fill(password);
        page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Continue")).click();
        String otpAuthUrl = page.getByTestId("totp-uri").inputValue();

        MfaControllerApi mfa = new MfaControllerApi(mailslurp);
        TotpDeviceDto device = mfa.createTotpDeviceForOtpAuthUrl(
                new CreateTotpDeviceOtpAuthUrlOptions().otpAuthUrl(otpAuthUrl)).execute();
        try {
            String enrolCode = mfa.getTotpDeviceCode(device.getId()).minSecondsUntilExpire(10).execute().getCode();
            page.getByLabel("Code from your app").fill(enrolCode);
            page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Turn on two-factor")).click();
            assertThat(page.getByTestId("two-factor-status")).hasText("On");

            page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Sign out")).click();
            page.navigate("/sign-in");
            page.getByLabel("Email").fill(inbox.getEmailAddress());
            page.getByLabel("Password").fill(password);
            page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Sign in")).click();

            // A TOTP code is accepted once: wait for the next 30-second step if it has not moved on.
            var next = mfa.getTotpDeviceCode(device.getId()).minSecondsUntilExpire(10).execute();
            if (next.getCode().equals(enrolCode)) {
                Thread.sleep(Math.max(0, next.getExpiresAt().toInstant().toEpochMilli() - System.currentTimeMillis()) + 500);
                next = mfa.getTotpDeviceCode(device.getId()).minSecondsUntilExpire(10).execute();
            }
            page.getByLabel("Authentication code").fill(next.getCode());
            page.getByRole(AriaRole.BUTTON, new Page.GetByRoleOptions().setName("Verify")).click();
            assertThat(page).hasURL(Pattern.compile("/account$"));
        } finally {
            mfa.deleteTotpDevice(device.getId()).execute();
        }
    }
    // </gen>

    static void waitForHealth() throws Exception {
        HttpClient http = HttpClient.newHttpClient();
        for (int i = 0; i < 100; i++) {
            try {
                HttpResponse<String> r = http.send(HttpRequest.newBuilder(URI.create(APP_URL + "/healthz")).build(),
                        HttpResponse.BodyHandlers.ofString());
                if (r.statusCode() == 200) return;
            } catch (java.io.IOException ignored) {
                // not listening yet
            }
            Thread.sleep(200);
        }
        throw new IllegalStateException("Northwind Tickets did not start");
    }
}
