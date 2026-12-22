package com.mailslurp.examples.selenium;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.ArrayList;
import java.util.List;

/**
 * Records every message wait. With TIMINGS_FILE set (scripts/timing-runs.sh sets it) each test
 * appends one CSV row per wait, in the same columns as the Python and C# suites.
 */
final class Timings {
    static final String HEADER = "run,language,file,test,status,test_ms,wait_kind,wait_label,wait_ms,delivery_ms\n";

    private final String file;
    private final String test;
    private final long started = System.currentTimeMillis();
    private final List<String> waits = new ArrayList<>();

    Timings(String file, String test) {
        this.file = file;
        this.test = test;
    }

    /** kind is email, sms or totp; deliveryMs is when the message arrived, measured from the action that sent it. */
    void recordWait(String kind, String label, long waitMs, Long deliveryMs) {
        waits.add(String.join(",", kind, quote(label), String.valueOf(waitMs), deliveryMs == null ? "" : String.valueOf(deliveryMs)));
        System.out.printf("%s: %s %s waited %d ms%s%n", test, kind, label, waitMs, deliveryMs == null ? "" : ", delivered " + deliveryMs + " ms after the action");
    }

    void finish(String status) {
        String path = System.getenv("TIMINGS_FILE");
        if (path == null || path.isBlank()) return;
        String run = NorthwindApp.env("TIMINGS_RUN", "local");
        String prefix = String.join(",", run, "java", file, quote(test), status, String.valueOf(System.currentTimeMillis() - started));
        List<String> rows = waits.isEmpty() ? List.of(prefix + ",,,,") : waits.stream().map(w -> prefix + "," + w).toList();
        append(Path.of(path), rows);
    }

    private static synchronized void append(Path csv, List<String> rows) {
        try {
            if (csv.getParent() != null) Files.createDirectories(csv.getParent());
            if (!Files.exists(csv)) Files.writeString(csv, HEADER);
            Files.writeString(csv, String.join("\n", rows) + "\n", StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new IllegalStateException("Could not write " + csv, e);
        }
    }

    private static String quote(String value) {
        return "\"" + value.replace("\"", "\"\"") + "\"";
    }
}
