import { test, expect } from "@playwright/test";
import { extractCode, messageText, pickLink } from "../lib/messages";

//<gen>cookbook_extract_cases
const cases: [string, string, string | null][] = [
  ["plain sentence", "Your verification code is 482913", "482913"],
  ["code in its own paragraph", "<p>Your code is</p><p>482913</p><p>This code expires in 5 minutes.</p>", "482913"],
  ["leading zero kept", "Your verification code is 048291", "048291"],
  ["colon label", "Code: 482913", "482913"],
  ["trailing full stop", "Your sign-in code is 482913. It expires in 5 minutes.", "482913"],
  ["order number elsewhere", "Your code is 482913. Order NW-104283, total $95.00", "482913"],
  ["postcode and port in footer", "Your code is 482913 http://localhost:4310/help Wellington 6011", "482913"],
  ["unlabelled but alone", "<p>482913</p><p>Expires in 10 minutes</p>", "482913"],
  ["two different codes", "Your code is 482913. Your code is 551234.", null],
  ["seven digits is not a code", "Your code is 4829137", null],
  ["two unlabelled numbers", "Reference 482913 and invoice 551234", null],
  ["hidden in a style block", "<style>.x{width:482913px}</style><p>No code here</p>", null],
  ["nothing at all", "", null],
];
for (const [name, message, expected] of cases) {
  test(`extractCode: ${name}`, () => {
    if (expected === null) expect(() => extractCode(message)).toThrow();
    else expect(extractCode(message)).toBe(expected);
  });
}
//</gen>

test("messageText keeps words apart across tags", () => {
  expect(messageText("<td>is</td><td>482913</td>This")).toBe("is 482913 This");
});

const origin = "http://localhost:4310";
const verify = `${origin}/api/auth/magic-link/verify?token=abc&callbackURL=%2Faccount`;

test("pickLink chooses the verify link among logo, help and duplicate links", () => {
  const link = pickLink([`${origin}/`, verify, verify, `${origin}/help`], { origin, pathname: "/api/auth/magic-link/verify" });
  expect(link.searchParams.get("token")).toBe("abc");
});

test("pickLink refuses a link to another host", () => {
  const elsewhere = verify.replace(origin, "https://staging.example.com");
  expect(() => pickLink([elsewhere], { origin, pathname: "/api/auth/magic-link/verify" })).toThrow(/staging\.example\.com/);
});

test("pickLink refuses two different tokens", () => {
  expect(() => pickLink([verify, verify.replace("abc", "def")], { origin, pathname: "/api/auth/magic-link/verify" })).toThrow(/found 2/);
});
