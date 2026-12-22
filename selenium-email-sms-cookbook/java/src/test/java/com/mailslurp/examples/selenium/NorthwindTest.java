package com.mailslurp.examples.selenium;

import com.mailslurp.apis.InboxControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.clients.ApiException;
import com.mailslurp.models.CreateInboxDto;
import com.mailslurp.models.EmailPreview;
import com.mailslurp.models.InboxDto;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.TestInfo;
import org.junit.jupiter.api.extension.AfterTestExecutionCallback;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.extension.RegisterExtension;
import org.openqa.selenium.OutputType;
import org.openqa.selenium.TakesScreenshot;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.support.ui.WebDriverWait;

/**
 * Every recipe gets a fresh MailSlurp inbox and its own browser, so JUnit can run the tests in
 * parallel (see junit-platform.properties) without one test reading another's email.
 */
@ExtendWith(NorthwindApp.class)
abstract class NorthwindTest {
    static final ApiClient mailslurp = MailSlurpClient.SHARED;

    WebDriver driver;
    /** The browser wait: elements, text and URLs. Message waits happen in MailSlurp, not here. */
    WebDriverWait wait;
    InboxDto inbox;
    Mail mail;
    Northwind app;
    Timings timings;

    // <gen>selenium_java_inbox_per_test
    @BeforeEach
    void newInboxAndBrowser(TestInfo info) throws Exception {
        timings = new Timings(getClass().getSimpleName() + ".java", info.getDisplayName());
        inbox = new InboxControllerApi(mailslurp)
                .createInboxWithOptions(new CreateInboxDto().expiresIn(15 * 60_000L)) // a safety net if cleanup never runs
                .execute();
        driver = Browsers.chrome();
        wait = new WebDriverWait(driver, Duration.ofSeconds(10));
        mail = new Mail(mailslurp, inbox, timings);
        app = new Northwind(driver, wait);
    }

    // Runs after the test body and before @AfterEach, while the browser is still open.
    @RegisterExtension
    final AfterTestExecutionCallback keepEvidence = context -> {
        boolean failed = context.getExecutionException().isPresent();
        if (timings != null) timings.finish(failed ? "failed" : "passed");
        if (failed && driver != null) saveFailureEvidence(context.getRequiredTestMethod().getName());
    };

    @AfterEach
    void closeBrowserAndDeleteInbox() throws ApiException {
        if (driver != null) driver.quit();
        if (inbox != null) new InboxControllerApi(mailslurp).deleteInbox(inbox.getId()).execute();
    }
    // </gen>

    // <gen>selenium_java_failure_evidence
    /** A screenshot, the page source and what the inbox actually received, in target/failures/. */
    void saveFailureEvidence(String name) throws IOException, ApiException {
        Path dir = Path.of("target", "failures", getClass().getSimpleName() + "-" + name + "-" + System.nanoTime());
        Files.createDirectories(dir);
        Files.write(dir.resolve("page.png"), ((TakesScreenshot) driver).getScreenshotAs(OutputType.BYTES));
        Files.writeString(dir.resolve("page.html"), driver.getPageSource());
        List<EmailPreview> received = new InboxControllerApi(mailslurp).getEmails(inbox.getId()).execute();
        StringBuilder summary = new StringBuilder();
        for (EmailPreview email : received) summary.append(email.getCreatedAt()).append("  ").append(email.getSubject()).append('\n');
        Files.writeString(dir.resolve("received-emails.txt"), summary.toString());
        // Only a count in the console: CI logs can be public. Subjects and the page stay in the artifact.
        System.err.printf("%s failed; the inbox had %d email(s). Evidence in %s%n", name, received.size(), dir);
    }
    // </gen>
}
