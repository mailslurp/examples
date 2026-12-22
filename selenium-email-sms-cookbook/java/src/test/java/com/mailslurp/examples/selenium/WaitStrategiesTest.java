package com.mailslurp.examples.selenium;

import com.mailslurp.apis.InboxControllerApi;
import com.mailslurp.clients.ApiClient;
import com.mailslurp.models.CreateInboxDto;
import com.mailslurp.models.Email;
import com.mailslurp.models.InboxDto;
import com.mailslurp.models.SendEmailOptions;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.parallel.Execution;
import org.junit.jupiter.api.parallel.ExecutionMode;

/**
 * Not a recipe: measures how soon each wait hands an email to the test. Sends one email per round
 * from a MailSlurp inbox to a fresh inbox and waits for it with the server-side wait or with a
 * FluentWait that lists the inbox. Run with {@code mvn test -Dgroups=measure}; writes
 * timings/wait-strategies.csv (milliseconds from the start of the send call).
 */
@Tag("measure")
@Execution(ExecutionMode.SAME_THREAD)
class WaitStrategiesTest {
    final ApiClient mailslurp = MailSlurpClient.SHARED;
    final InboxControllerApi inboxes = new InboxControllerApi(mailslurp);

    interface Strategy {
        Email waitFor(Mail mail, String subject, OffsetDateTime since) throws Exception;
    }

    @Test
    void compareWaits() throws Exception {
        int rounds = Integer.parseInt(NorthwindApp.env("ROUNDS", "8"));
        Path csv = Path.of(NorthwindApp.env("WAIT_STRATEGIES_FILE", "../timings/wait-strategies.csv"));
        Files.createDirectories(csv.getParent());
        if (!Files.exists(csv)) Files.writeString(csv, "round,method,received_ms,returned_ms\n");
        List<String> names = List.of("waitForMatchingFirstEmail", "FluentWait polling getEmails every 250 ms");
        List<Strategy> strategies = List.of(Mail::waitForEmail, Mail::pollForEmail);

        InboxDto sender = inboxes.createInboxWithOptions(new CreateInboxDto().expiresIn(30 * 60_000L)).execute();
        try {
            for (int round = 1; round <= rounds; round++) {
                for (int i = 0; i < strategies.size(); i++) {
                    InboxDto receiver = inboxes.createInboxWithOptions(new CreateInboxDto().expiresIn(15 * 60_000L)).execute();
                    try {
                        String subject = "Wait check " + UUID.randomUUID();
                        Mail mail = new Mail(mailslurp, receiver, new Timings("WaitStrategiesTest.java", names.get(i)));
                        OffsetDateTime since = OffsetDateTime.now(ZoneOffset.UTC);
                        long start = System.currentTimeMillis();
                        inboxes.sendEmailAndConfirm(sender.getId(), new SendEmailOptions()
                                .addToItem(receiver.getEmailAddress())
                                .subject(subject)
                                .body("Your verification code is 123456.")).execute();
                        Email email = strategies.get(i).waitFor(mail, subject, since);
                        long returned = System.currentTimeMillis() - start;
                        long received = Duration.between(since, email.getCreatedAt()).toMillis();
                        Files.writeString(csv, round + ",\"" + names.get(i) + "\"," + received + "," + returned + "\n", StandardOpenOption.APPEND);
                    } finally {
                        inboxes.deleteInbox(receiver.getId()).execute();
                    }
                }
            }
        } finally {
            inboxes.deleteInbox(sender.getId()).execute();
        }
    }
}
