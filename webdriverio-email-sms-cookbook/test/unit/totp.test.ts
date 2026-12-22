// The offline generator against the SHA-1 test vectors in RFC 6238, appendix B.
import { test } from "node:test";
import assert from "node:assert/strict";
import { totp } from "../support/totp.ts";

// "12345678901234567890" in base32.
const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const vectors: [number, string][] = [
  [59, "94287082"],
  [1111111109, "07081804"],
  [1111111111, "14050471"],
  [1234567890, "89005924"],
  [2000000000, "69279037"],
  [20000000000, "65353130"],
];
for (const [seconds, expected] of vectors) {
  test(`totp at ${seconds} s`, () => {
    assert.equal(totp(secret, seconds * 1000, { digits: 8 }), expected);
  });
}

test("six digits is the last six of the eight-digit code", () => {
  assert.equal(totp(secret, 59_000), "287082");
});
