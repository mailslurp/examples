package com.mailslurp.examples.selenium;

import static org.junit.jupiter.api.Assertions.assertTrue;

import com.mailslurp.apis.EmailControllerApi;
import com.mailslurp.apis.InboxControllerApi;
import com.mailslurp.apis.WaitForControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.clients.ApiException;
import com.mailslurp.models.Email;
import com.mailslurp.models.EmailPreview;
import com.mailslurp.models.InboxDto;
import com.mailslurp.models.MatchOption;
import com.mailslurp.models.MatchOptions;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.openqa.selenium.support.ui.FluentWait;

/** Email waits for one test's inbox. */
final class Mail {
    /** Match the timeout to your app: a code that arrives after it has expired is a failure, not a slow pass. */
    static final long EMAIL_TIMEOUT_MS = Long.parseLong(NorthwindApp.env("EMAIL_TIMEOUT_MS", "60000"));

    private final ApiClient mailslurp;
    private final InboxDto inbox;
    private final Timings timings;

    Mail(ApiClient mailslurp, InboxDto inbox, Timings timings) {
        this.mailslurp = mailslurp;
        this.inbox = inbox;
        this.timings = timings;
    }

    // <gen>selenium_java_wait_for_email
    /**
     * The first unread email to this test's inbox, received after {@code since}, whose subject
     * contains {@code subject}. MailSlurp holds the request open until it arrives, so the test needs
     * no sleep and no polling loop.
     */
    Email waitForEmail(String subject, OffsetDateTime since) throws ApiException {
        long started = System.currentTimeMillis();
        Email email;
        try {
            email = new WaitForControllerApi(mailslurp)
                    .waitForMatchingFirstEmail(inbox.getId(), new MatchOptions().addMatchesItem(new MatchOption()
                            .field(MatchOption.FieldEnum.SUBJECT)
                            .should(MatchOption.ShouldEnum.CONTAIN)
                            .value(subject)))
                    .since(since)
                    .unreadOnly(true)
                    .timeout(EMAIL_TIMEOUT_MS)
                    .execute();
        } catch (ApiException e) {
            if (e.getCode() != 408) throw e; // 408: nothing matching arrived in time
            throw new AssertionError("No email with \"" + subject + "\" in the subject reached the test inbox within "
                    + EMAIL_TIMEOUT_MS + " ms");
        }
        assertTrue(email.getTo().contains(inbox.getEmailAddress()), "sent to this test's address");
        record(subject, started, since, email.getCreatedAt());
        return email;
    }
    // </gen>

    // <gen>selenium_java_poll_for_email
    /**
     * The same wait run by the test instead: Selenium's FluentWait lists the inbox every 250 ms.
     * More requests, but the test sees the email as soon as it lands.
     */
    Email pollForEmail(String subject, OffsetDateTime since) throws ApiException {
        long started = System.currentTimeMillis();
        InboxControllerApi inboxes = new InboxControllerApi(mailslurp);
        EmailPreview preview = new FluentWait<>(inbox.getId())
                .withTimeout(Duration.ofMillis(EMAIL_TIMEOUT_MS))
                .pollingEvery(Duration.ofMillis(250))
                .withMessage("no email with \"" + subject + "\" in the subject reached the test inbox")
                .until((UUID inboxId) -> {
                    try {
                        return inboxes.getEmails(inboxId).since(since).unreadOnly(true).execute().stream()
                                .filter(e -> e.getSubject() != null && e.getSubject().contains(subject))
                                .findFirst()
                                .orElse(null); // null means "not yet", so FluentWait polls again
                    } catch (ApiException e) {
                        throw new IllegalStateException("Listing the inbox failed with HTTP " + e.getCode(), e);
                    }
                });
        Email email = new EmailControllerApi(mailslurp).getEmail(preview.getId()).execute();
        record(subject, started, since, email.getCreatedAt());
        return email;
    }
    // </gen>

    private void record(String label, long started, OffsetDateTime since, OffsetDateTime received) {
        long delivery = Duration.between(since, received).toMillis();
        timings.recordWait("email", label, System.currentTimeMillis() - started, delivery);
    }
}
