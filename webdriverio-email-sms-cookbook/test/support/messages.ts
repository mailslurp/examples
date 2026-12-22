// Pure helpers for reading codes and links out of messages. No network and no browser,
// so they have their own unit tests in test/unit/messages.test.ts (node --test), and the specs
// import them directly.

//<gen>wdio_cookbook_message_text
// Turn an HTML email into readable text. Tags become spaces, so "is</p><p>482913"
// reads as "is 482913" rather than gluing the code onto the next sentence.
export function messageText(html: string): string {
  return html
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}
//</gen>

//<gen>wdio_cookbook_extract_code
// Read exactly one code from a message. Prefer the number that follows the label
// ("code is 482913"); otherwise accept a lone standalone number of the right length.
// Throw when the message is ambiguous rather than guess: a wrong code fails later
// with a confusing "invalid code" error, an ambiguous one fails here with a clear one.
export function extractCode(
  message: string,
  { digits = 6, label = /\bcode(?: is|:)?/i }: { digits?: number; label?: RegExp } = {},
): string {
  const text = messageText(message);
  const labelled = new RegExp(`${label.source}\\s*[:#]?\\s*(\\d{${digits}})(?![\\d])`, "gi");
  const nearLabel = new Set([...text.matchAll(labelled)].map((m) => m[1]));
  if (nearLabel.size === 1) return [...nearLabel][0];
  if (nearLabel.size > 1) throw new Error(`Found ${nearLabel.size} different labelled codes: ${[...nearLabel].join(", ")}`);

  const standalone = new Set(text.match(new RegExp(`(?<![\\w.,/-])\\d{${digits}}(?![\\w/-]|[.,]\\d)`, "g")) ?? []);
  if (standalone.size === 1) return [...standalone][0];
  throw new Error(`Expected one ${digits}-digit code, found ${standalone.size} unlabelled candidates in: ${text.slice(0, 200)}`);
}
//</gen>

//<gen>wdio_cookbook_pick_link
// Choose the one link that does the job (for example the magic-link verify URL)
// out of everything in the email: logo, help centre, footer and the button's
// duplicate plain-text copy. Check where it goes before the browser opens it.
export function pickLink(links: string[], { origin, pathname }: { origin: string; pathname: string | RegExp }): URL {
  const matches = [...new Set(links)]
    .map((href) => new URL(href))
    .filter((url) => (typeof pathname === "string" ? url.pathname === pathname : pathname.test(url.pathname)));
  const unique = [...new Set(matches.map((url) => url.href))];
  if (unique.length !== 1) throw new Error(`Expected one ${pathname} link, found ${unique.length}`);
  const link = new URL(unique[0]);
  if (link.origin !== origin) throw new Error(`Link points at ${link.origin}, expected ${origin}`);
  return link;
}
//</gen>
