//<gen>playwright_email_testing_full
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import { MailSlurp } from "mailslurp-client";

function messageText(node: DefaultTreeAdapterMap["node"]): string {
  if ("value" in node) return node.value;
  if (!("childNodes" in node)) return "";
  if (["style", "script", "template"].includes(node.nodeName)) return "";
  return node.childNodes.map(messageText).join(" ");
}

function verificationCode(body: string) {
  const text = messageText(parseFragment(body)).replace(/\s+/g, " ");
  const labels = [...text.matchAll(/\byour (?:demo )?(?:verification|test) code is\s*/gi)];
  if (labels.length !== 1) throw new Error("Expected one code label");
  const start = labels[0].index! + labels[0][0].length;
  const code = /^(\d{6})(?![\w-])/.exec(text.slice(start))?.[1];
  if (!code) throw new Error("Expected six digits after the label");
  return code;
}

test("confirm a Playground signup and sign in", async ({ page }) => {
  const apiKey = process.env.MAILSLURP_API_KEY || process.env.API_KEY;
  if (!apiKey) throw new Error("Set MAILSLURP_API_KEY");
  const mail = new MailSlurp({ apiKey });
  const password = randomUUID() + "Aa1!";
  const { id, emailAddress } = await mail.createInboxWithOptions({ expiresIn: 600_000 });
  try {
    await page.goto("https://playground.mailslurp.com");
    await page.click('[data-test="sign-in-create-account-link"]');
    await page.fill('input[name=email]', emailAddress);
    await page.fill('input[name=password]', password);
    const since = new Date();
    await page.click('[data-test="sign-up-create-account-button"]');
    const field = page.locator('[data-test="confirm-sign-up-confirmation-code-input"]');
    await expect(field).toBeVisible({ timeout: 15_000 });
    const email = await mail.waitController.waitForMatchingFirstEmail({
      inboxId: id, since, timeout: 60_000, unreadOnly: false,
      matchOptions: { matches: [
        { field: "SUBJECT", should: "CONTAIN", value: "confirm your email" }
      ] }
    });
    if (!email.to.includes(emailAddress)) throw new Error("Wrong recipient");
    const code = verificationCode(email.body ?? "");
    await field.fill(code);
    await page.click('[data-test="confirm-sign-up-confirm-button"]');
    await page.fill('[data-test="username-input"]', emailAddress);
    await page.fill('[data-test="sign-in-password-input"]', password);
    await page.click('[data-test="sign-in-sign-in-button"]');
    await expect(page.getByText("Welcome", { exact: false }).first()).toBeVisible();
  } finally {
    await mail.deleteInbox(id);
  }
});
//</gen>

const cases = [
  ["plain suffix", "Your test code is 123456", "123456"],
  ["trailing newline", "Your test code is 123456\n", "123456"],
  ["trailing punctuation", "Your test code is 123456.", "123456"],
  ["HTML wrapper", "<p>Your test code is <b>123456</b></p>", "123456"],
  ["expiry sentence", "Your test code is 123456. Valid for 5 minutes.", "123456"],
  ["reference only", "Receipt ID 987654", null],
  ["other number at end", "Your test code is 123456. Order number 987654", "123456"],
  ["two codes", "Your test code is 456789. Your test code is 123456", null],
  ["long number", "Your test code is 1234567", null],
  ["leading zero", "Your Demo verification code is 012345", "012345"],
  ["script only", "<script>Your test code is 123456</script>", null],
  ["empty message", "", null],
] as const;
for (const [label, body, expected] of cases) {
  test("template / " + label, () => {
    if (expected === null) expect(() => verificationCode(body)).toThrow(/Expected/);
    else expect(verificationCode(body)).toBe(expected);
  });
}
