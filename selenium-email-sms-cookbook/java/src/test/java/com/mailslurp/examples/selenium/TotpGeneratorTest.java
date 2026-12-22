package com.mailslurp.examples.selenium;

import static org.junit.jupiter.api.Assertions.assertEquals;

import com.mailslurp.apis.MfaControllerApi;
import com.mailslurp.models.CreateTotpDeviceBase32SecretKeyOptions;
import com.mailslurp.models.TotpDeviceDto;
import java.security.SecureRandom;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

/** The offline RFC 6238 generator in Totp.java agrees with a MailSlurp virtual authenticator. No browser. */
class TotpGeneratorTest {
    final MfaControllerApi mfa = new MfaControllerApi(MailSlurpClient.SHARED);

    // <gen>selenium_java_totp_offline_matches
    @Test
    void theOfflineGeneratorMatchesTheVirtualAuthenticator() throws Exception {
        String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        StringBuilder secret = new StringBuilder();
        SecureRandom random = new SecureRandom();
        for (int i = 0; i < 32; i++) secret.append(alphabet.charAt(random.nextInt(32)));

        TotpDeviceDto device = mfa.createTotpDeviceForBase32SecretKey(
                new CreateTotpDeviceBase32SecretKeyOptions().base32SecretKey(secret.toString())).execute();
        try {
            // Times in the middle of a 30-second step: this step, the next one, and one far ahead.
            long stepStart = System.currentTimeMillis() / 1000 / 30 * 30;
            OffsetDateTime thisStep = OffsetDateTime.ofInstant(java.time.Instant.ofEpochSecond(stepStart + 10), ZoneOffset.UTC);
            for (OffsetDateTime at : new OffsetDateTime[] {thisStep, thisStep.plusSeconds(30), OffsetDateTime.parse("2030-01-01T00:00:10Z")}) {
                String expected = mfa.getTotpDeviceCode(device.getId()).at(at).execute().getCode();
                assertEquals(expected, Totp.code(secret.toString(), at.toInstant().toEpochMilli()));
            }
        } finally {
            mfa.deleteTotpDevice(device.getId()).execute();
        }
    }
    // </gen>
}
