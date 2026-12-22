package com.mailslurp.examples.selenium;

import com.mailslurp.apis.MfaControllerApi;
import com.mailslurp.clients.ApiException;
import com.mailslurp.models.TotpDeviceCodeDto;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

/**
 * TOTP helpers: a fresh code from a MailSlurp virtual authenticator, and an offline RFC 6238
 * generator for teams that would rather compute codes in the test process.
 */
final class Totp {
    private Totp() {}

    // <gen>selenium_java_totp_fresh_code
    /**
     * A code with at least 10 seconds left. Many servers accept each code once per 30-second step, so
     * if the authenticator would hand back the code just used, wait for the next step instead.
     */
    static String freshCode(MfaControllerApi mfa, UUID deviceId, String previous) throws ApiException, InterruptedException {
        TotpDeviceCodeDto next = mfa.getTotpDeviceCode(deviceId).minSecondsUntilExpire(10).execute();
        if (previous != null && next.getCode().equals(previous) && next.getExpiresAt() != null) {
            long untilNextStep = next.getExpiresAt().toInstant().toEpochMilli() - System.currentTimeMillis();
            Thread.sleep(Math.max(0, untilNextStep) + 500);
            next = mfa.getTotpDeviceCode(deviceId).minSecondsUntilExpire(10).execute();
        }
        return next.getCode();
    }
    // </gen>

    // <gen>selenium_java_totp_offline
    /** RFC 6238 with the authenticator-app defaults: HMAC-SHA1, 6 digits, 30-second steps. */
    static String code(String base32Secret, long epochMillis) {
        try {
            Mac hmac = Mac.getInstance("HmacSHA1");
            hmac.init(new SecretKeySpec(base32Decode(base32Secret), "HmacSHA1"));
            byte[] hash = hmac.doFinal(ByteBuffer.allocate(8).putLong(epochMillis / 1000 / 30).array());
            int offset = hash[hash.length - 1] & 0xf;
            int binary = ByteBuffer.wrap(hash, offset, 4).getInt() & 0x7fffffff;
            return String.format("%06d", binary % 1_000_000);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    static byte[] base32Decode(String secret) {
        String alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
        String clean = secret.replace("=", "").replace(" ", "").toUpperCase();
        ByteBuffer out = ByteBuffer.allocate(clean.length() * 5 / 8);
        int buffer = 0;
        int bits = 0;
        for (char c : clean.toCharArray()) {
            buffer = (buffer << 5) | alphabet.indexOf(c);
            bits += 5;
            if (bits >= 8) {
                out.put((byte) (buffer >> (bits - 8)));
                bits -= 8;
            }
        }
        return out.array();
    }
    // </gen>
}
