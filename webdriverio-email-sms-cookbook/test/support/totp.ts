// An offline RFC 6238 generator. WebdriverIO specs run in Node, so a test can call it directly
// if you'd rather compute authenticator codes yourself than ask a virtual device.
import { createHmac } from "node:crypto";

//<gen>wdio_cookbook_totp_offline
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
//</gen>
