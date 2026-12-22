package com.mailslurp.examples.selenium;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.List;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;

/** The awkward cases for code and link extraction. No network or browser. */
class MessagesTest {

    @Test
    void readsTheLabelledCodeWhenTheEmailHasOtherNumbers() {
        String html = "<span style=\"display:none\">Your code expires in 5 minutes.</span>"
                + "<p>Your verification code is</p><p style=\"font-size:28px\">482913</p>"
                + "<p>Northwind Tickets, 12 Example Street, Wellington 6011</p>";
        assertEquals("482913", Messages.extractCode(html, "verification code is"));
    }

    @Test
    void tagsBecomeSpacesSoTheCodeIsNotGluedToTheNextWord() {
        assertEquals("Your code is 482913 This code expires soon",
                Messages.messageText("<p>Your code is</p><p>482913</p><p>This code expires soon</p>"));
    }

    @Test
    void acceptsALoneStandaloneCodeWithoutALabel() {
        assertEquals("120394", Messages.extractCode("Use 120394 to continue.", "verification code is"));
    }

    @Test
    void refusesToGuessBetweenTwoUnlabelledNumbers() {
        assertThrows(IllegalStateException.class,
                () -> Messages.extractCode("Order 120394 ships with tracking 556677.", "verification code is"));
    }

    @Test
    void ignoresDatesPricesAndOrderNumbers() {
        assertEquals("731905", Messages.extractCode(
                "Order NW-104233 on 2026-12-22 for $120.50. Your sign-in code is 731905.", "code is"));
    }

    @Test
    void picksTheOneVerifyLinkAmongDuplicatesAndOtherLinks() {
        List<String> links = List.of(
                "http://localhost:4330/",
                "http://localhost:4330/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount",
                "http://localhost:4330/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount",
                "http://localhost:4330/help/account-security");
        assertEquals("/api/auth/magic-link/verify",
                Messages.pickLink(links, "http://localhost:4330", Pattern.compile("/api/auth/magic-link/verify")).getPath());
    }

    @Test
    void refusesALinkToTheWrongHost() {
        List<String> links = List.of("https://staging.example.com/api/auth/magic-link/verify?token=abc");
        IllegalStateException error = assertThrows(IllegalStateException.class,
                () -> Messages.pickLink(links, "http://localhost:4330", Pattern.compile("/api/auth/magic-link/verify")));
        assertEquals("Link points at https://staging.example.com, expected http://localhost:4330", error.getMessage());
    }
}
