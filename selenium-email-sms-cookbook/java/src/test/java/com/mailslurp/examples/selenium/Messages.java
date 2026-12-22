package com.mailslurp.examples.selenium;

import java.net.URI;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Read codes and links out of messages without guessing. No network, so {@code MessagesTest}
 * covers the awkward cases offline.
 */
final class Messages {
    private Messages() {}

    // <gen>selenium_java_message_text
    /** HTML to readable text. Tags become spaces, so "is</p><p>482913" reads "is 482913", not "482913This". */
    static String messageText(String html) {
        return html.replaceAll("(?is)<(style|script|head|title)\\b.*?</\\1>", " ")
                .replaceAll("<[^>]+>", " ")
                .replace("&nbsp;", " ")
                .replace("&lt;", "<")
                .replace("&gt;", ">")
                .replace("&quot;", "\"")
                .replace("&#39;", "'")
                .replace("&amp;", "&")
                .replaceAll("\\s+", " ")
                .trim();
    }
    // </gen>

    // <gen>selenium_java_extract_code
    /**
     * Exactly one code: the number after the label ("code is 482913"), otherwise a lone standalone
     * number of the right length. Throws when the message is ambiguous, because a wrong guess fails
     * two steps later as a confusing "invalid code" while an ambiguous email fails here, clearly.
     */
    static String extractCode(String message, String label, int digits) {
        String text = messageText(message);
        Set<String> nearLabel = new LinkedHashSet<>();
        Matcher labelled = Pattern.compile("(?i)" + label + "\\s*[:#]?\\s*(\\d{" + digits + "})(?!\\d)").matcher(text);
        while (labelled.find()) nearLabel.add(labelled.group(1));
        if (nearLabel.size() == 1) return nearLabel.iterator().next();
        if (nearLabel.size() > 1) throw new IllegalStateException("Found " + nearLabel.size() + " different labelled codes: " + nearLabel);

        Set<String> standalone = new LinkedHashSet<>();
        Matcher lone = Pattern.compile("(?<![\\w.,/-])\\d{" + digits + "}(?![\\w/-]|[.,]\\d)").matcher(text);
        while (lone.find()) standalone.add(lone.group());
        if (standalone.size() == 1) return standalone.iterator().next();
        throw new IllegalStateException("Expected one " + digits + "-digit code, found " + standalone.size()
                + " unlabelled candidates in: " + text.substring(0, Math.min(200, text.length())));
    }

    static String extractCode(String message, String label) {
        return extractCode(message, label, 6);
    }
    // </gen>

    // <gen>selenium_java_pick_link
    /**
     * The one link whose path matches (for example the magic-link verify URL), out of everything in
     * the email: logo, help centre, footer and the button's plain-text duplicate. Checks where it
     * points before the browser opens it.
     */
    static URI pickLink(List<String> links, String expectedOrigin, Pattern path) {
        Set<URI> matches = new LinkedHashSet<>(); // a set, so the button and its text copy count once
        for (String href : links) {
            URI uri = URI.create(href);
            if (uri.getPath() != null && path.matcher(uri.getPath()).matches()) matches.add(uri);
        }
        if (matches.size() != 1) throw new IllegalStateException("Expected one " + path + " link, found " + matches.size());
        URI link = matches.iterator().next();
        String origin = link.getScheme() + "://" + link.getRawAuthority();
        if (!origin.equals(URI.create(expectedOrigin).getScheme() + "://" + URI.create(expectedOrigin).getRawAuthority())) {
            throw new IllegalStateException("Link points at " + origin + ", expected " + expectedOrigin);
        }
        return link;
    }
    // </gen>
}
