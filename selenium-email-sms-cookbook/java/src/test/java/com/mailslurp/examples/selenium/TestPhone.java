package com.mailslurp.examples.selenium;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ThreadLocalRandom;
import org.openqa.selenium.json.Json;
import org.openqa.selenium.support.ui.FluentWait;

/**
 * A fictional phone number for one test (555-01xx is reserved for fiction). The demo app's memory SMS
 * transport keeps texts in its outbox, and the test reads them with the outbox token.
 */
final class TestPhone {
    static final Duration SMS_TIMEOUT = Duration.ofSeconds(30);
    private static final HttpClient HTTP = HttpClient.newHttpClient();
    /** The outbox compares ISO strings, so always send milliseconds, as JavaScript's toISOString() does. */
    private static final DateTimeFormatter ISO_MILLIS = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(ZoneOffset.UTC);

    final String number;
    private final Timings timings;

    TestPhone(Timings timings) {
        int area = 201 + ThreadLocalRandom.current().nextInt(700);
        this.number = String.format("+1%d55501%02d", area, ThreadLocalRandom.current().nextInt(100));
        this.timings = timings;
    }

    // <gen>selenium_java_wait_for_sms
    /** The latest text to this number sent after {@code since}, polled with Selenium's FluentWait. */
    Map<String, Object> waitForSms(OffsetDateTime since, String label) {
        long started = System.currentTimeMillis();
        String query = "channel=sms&to=" + URLEncoder.encode(number, StandardCharsets.UTF_8)
                + "&since=" + URLEncoder.encode(ISO_MILLIS.format(since), StandardCharsets.UTF_8);
        HttpRequest request = HttpRequest.newBuilder(URI.create(NorthwindApp.LOCAL_URL + "/__test/outbox?" + query))
                .header("Authorization", "Bearer " + NorthwindApp.OUTBOX_TOKEN)
                .build();
        Map<String, Object> text = new FluentWait<>(request)
                .withTimeout(SMS_TIMEOUT)
                .pollingEvery(Duration.ofMillis(250))
                .withMessage("no text to the test number")
                .until(r -> {
                    List<Map<String, Object>> texts = new Json().toType(send(r), Json.LIST_OF_MAPS_TYPE);
                    return texts.isEmpty() ? null : texts.get(texts.size() - 1);
                });
        long delivery = Duration.between(since.toInstant(), Instant.parse((String) text.get("sentAt"))).toMillis();
        timings.recordWait("sms", label, System.currentTimeMillis() - started, delivery);
        return text;
    }
    // </gen>

    private static String send(HttpRequest request) {
        try {
            HttpResponse<String> response = HTTP.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new IllegalStateException("Test outbox answered " + response.statusCode());
            return response.body();
        } catch (java.io.IOException e) {
            throw new IllegalStateException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
