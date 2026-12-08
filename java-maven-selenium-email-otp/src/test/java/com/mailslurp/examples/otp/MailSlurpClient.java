package com.mailslurp.examples.otp;

import com.mailslurp.clients.ApiClient;
import com.mailslurp.clients.Configuration;

/** A MailSlurp API client whose HTTP read timeout is longer than the longest server-side wait. */
final class MailSlurpClient {
    private MailSlurpClient() {}

    static ApiClient fromEnvironment() {
        String apiKey = System.getenv("MAILSLURP_API_KEY");
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("Set MAILSLURP_API_KEY to your MailSlurp API key.");
        }
        ApiClient client = Configuration.getDefaultApiClient();
        client.setApiKey(apiKey);
        client.setConnectTimeout(30_000);
        client.setReadTimeout(90_000);
        return client;
    }
}
