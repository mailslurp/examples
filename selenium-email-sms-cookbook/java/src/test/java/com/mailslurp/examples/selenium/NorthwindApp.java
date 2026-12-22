package com.mailslurp.examples.selenium;

import java.io.File;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import org.junit.jupiter.api.extension.BeforeAllCallback;
import org.junit.jupiter.api.extension.ExtensionContext;

/**
 * Starts the Northwind Tickets demo app (../../auth-test-app) once for the whole run, even when
 * test classes run in parallel, and stops it when JUnit finishes. The app sends real email through
 * MailSlurp and keeps texts in memory, where tests read them through a token-protected outbox.
 */
public final class NorthwindApp implements BeforeAllCallback {
    // <gen>selenium_java_app
    static final int PORT = Integer.parseInt(env("APP_PORT", "4330"));
    /**
     * Where the browser goes, and the origin the app puts in emailed links. With a Selenium Grid in
     * Docker, set APP_BROWSER_HOST=host.docker.internal and APP_HOST=0.0.0.0.
     */
    static final String URL = "http://" + env("APP_BROWSER_HOST", "localhost") + ":" + PORT;
    /** Where this JVM reaches the app (health check, SMS outbox), even when the browser is on a Grid node. */
    static final String LOCAL_URL = "http://127.0.0.1:" + PORT;
    /** Unlocks the app's test-only SMS outbox; generated per run and shared with the app. */
    static final String OUTBOX_TOKEN = randomHex();

    @Override
    public void beforeAll(ExtensionContext context) {
        // The root store is shared by every test class, and closes AutoCloseable values at the end of the run.
        context.getRoot()
                .getStore(ExtensionContext.Namespace.GLOBAL)
                .getOrComputeIfAbsent(NorthwindApp.class, key -> start(), Server.class);
    }
    // </gen>

    record Server(Process process) implements AutoCloseable {
        @Override
        public void close() {
            process.destroy();
        }
    }

    static Server start() {
        if (System.getenv("MAILSLURP_API_KEY") == null) {
            throw new IllegalStateException("Set MAILSLURP_API_KEY (a repository secret in CI).");
        }
        try {
            File appDir = new File(env("APP_DIR", "../../auth-test-app"));
            File log = new File("target/northwind-app.log");
            log.getParentFile().mkdirs();
            ProcessBuilder builder = new ProcessBuilder("node", "server.js")
                    .directory(appDir)
                    .redirectErrorStream(true)
                    .redirectOutput(log); // keep the app's output out of the test log
            builder.environment().put("PORT", String.valueOf(PORT));
            builder.environment().put("HOST", env("APP_HOST", "127.0.0.1"));
            builder.environment().put("APP_URL", URL);
            builder.environment().put("MAIL_TRANSPORT", "mailslurp"); // MAILSLURP_API_KEY is inherited
            builder.environment().put("SMS_TRANSPORT", "memory");
            builder.environment().put("TEST_OUTBOX_TOKEN", OUTBOX_TOKEN);
            Process process = builder.start();
            waitForHealth(process);
            return new Server(process);
        } catch (Exception e) {
            throw new IllegalStateException("Northwind Tickets did not start; see target/northwind-app.log", e);
        }
    }

    static void waitForHealth(Process process) throws Exception {
        HttpClient http = HttpClient.newHttpClient();
        HttpRequest health = HttpRequest.newBuilder(URI.create(LOCAL_URL + "/healthz")).timeout(Duration.ofSeconds(1)).build();
        for (int i = 0; i < 150; i++) {
            if (!process.isAlive()) throw new IllegalStateException("The app exited with " + process.exitValue());
            try {
                if (http.send(health, HttpResponse.BodyHandlers.discarding()).statusCode() == 200) return;
            } catch (java.io.IOException notListeningYet) {
                // keep waiting
            }
            Thread.sleep(200);
        }
        process.destroy();
        throw new IllegalStateException("No answer from " + LOCAL_URL + "/healthz after 30 seconds");
    }

    static String randomHex() {
        byte[] bytes = new byte[16];
        new SecureRandom().nextBytes(bytes);
        return HexFormat.of().formatHex(bytes);
    }

    static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}
