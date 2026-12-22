package com.mailslurp.examples.selenium;

import com.mailslurp.clients.ApiClient;

/** One MailSlurp API client for the whole run; it is safe to share between parallel tests. */
final class MailSlurpClient {
    private MailSlurpClient() {}

    // <gen>selenium_java_client
    static ApiClient create(String apiKey) {
        if (apiKey == null || apiKey.isBlank()) throw new IllegalStateException("Set MAILSLURP_API_KEY (a repository secret in CI).");
        ApiClient client = new ApiClient();
        client.setApiKey(apiKey);
        // Longer than the longest email wait, so a 60-second server-side wait isn't cut off by the HTTP client.
        client.setReadTimeout(90_000);
        // OkHttp, which the Java client uses, repeats a request once when the server answers 408. A wait
        // that times out answers 408, so without this a 60-second wait gives up after about 120 seconds.
        client.setHttpClient(client.getHttpClient().newBuilder().retryOnConnectionFailure(false).build());
        // Leave client.setDebugging(false): debug logging prints every request header, including x-api-key.
        return client;
    }
    // </gen>

    static final ApiClient SHARED = create(System.getenv("MAILSLURP_API_KEY"));
}
