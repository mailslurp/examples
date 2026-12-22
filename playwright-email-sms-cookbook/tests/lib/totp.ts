// TOTP helpers: a fresh code from a MailSlurp virtual authenticator, and an offline
// RFC 6238 generator for teams that would rather compute codes in the test process.
import { createHmac } from "node:crypto";
import type { MailSlurp } from "mailslurp-client";

//<gen>cookbook_totp_fresh_code
// Many identity providers reject a code that has already been used in the current
// 30-second step. If the authenticator would return the same code again, wait for
// the next step instead of submitting a code the server will refuse.
export async function freshTotpCode(mailslurp: MailSlurp, deviceId: string, previous?: string) {
  let next = await mailslurp.mfaController.getTotpDeviceCode({ id: deviceId, minSecondsUntilExpire: 10 });
  if (previous && next.code === previous && next.expiresAt) {
    await new Promise((resolve) => setTimeout(resolve, new Date(next.expiresAt!).getTime() - Date.now() + 500));
    next = await mailslurp.mfaController.getTotpDeviceCode({ id: deviceId, minSecondsUntilExpire: 10 });
  }
  return next.code;
}
//</gen>

//<gen>cookbook_totp_offline
// RFC 6238 with the authenticator-app defaults: SHA-1, 6 digits, 30-second steps.
export function totp(base32Secret: string, at = Date.now(), { digits = 6, period = 30 } = {}) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...base32Secret.replace(/=+$/, "").toUpperCase()]
    .map((char) => alphabet.indexOf(char).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / period)));
  const hmac = createHmac("sha1", key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, "0");
}

/** Seconds left before the current code changes. Generate a new one if this is too short to type. */
export const secondsLeft = (at = Date.now(), period = 30) => period - Math.floor(at / 1000) % period;
//</gen>
