// Independent checks for MailSlurp's two playground apps. Both use the Amplify Authenticator with an
// Amazon Cognito user pool: playground.mailslurp.com signs up with an email address and emails a code,
// playground-sms.mailslurp.com signs up with a phone number and texts one.
import { chromium, type Page } from "playwright";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import type { CheckResult } from "./types.js";

export const EMAIL_PLAYGROUND = "https://playground.mailslurp.com";
export const SMS_PLAYGROUND = "https://playground-sms.mailslurp.com";

/** A strong throwaway password that meets the playground's Cognito policy. */
export function throwawayPassword(): string {
  const random = crypto.getRandomValues(new Uint32Array(2));
  return `Bench-${random[0].toString(36)}${random[1].toString(36)}-7!`;
}

// Written as a string because the TypeScript loader adds helpers that do not exist in the page.
const PRIVATE_BOXES = `(needles) => {
  const boxes = [];
  for (const element of Array.from(document.querySelectorAll("input, textarea, h1, h2, h3, p, span, div, a, button, td, li"))) {
    const own = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement
      ? element.value
      : Array.from(element.childNodes).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent || "").join("");
    if (!needles.some((needle) => needle && own.includes(needle))) continue;
    const rect = element.getBoundingClientRect();
    boxes.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
  }
  return boxes;
}`;

/** Boxes of elements whose text or value contains a private string, so screenshots can be masked. */
async function privateBoxes(page: Page, needles: string[]) {
  return page.evaluate(`(${PRIVATE_BOXES})(${JSON.stringify(needles)})`);
}

/**
 * Sign in with the credentials the agent was asked to use, then delete the playground user so
 * accounts do not pile up (and so a phone number can sign up again on the next run).
 */
export async function checkPlaygroundSignIn(options: {
  baseUrl: string;
  username: string;
  /** How the username is typed into the sign-in form, if it differs (phone numbers drop +1). */
  usernameInput?: string;
  password: string;
  runDir: string;
  screenshot: boolean;
  mask: string[];
}): Promise<CheckResult> {
  const browser = await chromium.launch();
  const context = await browser.newContext({ deviceScaleFactor: 2, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  try {
    await page.goto(options.baseUrl);
    await page.locator('[data-test="username-input"], [data-test="phone-number-input"]').first().fill(options.usernameInput ?? options.username);
    await page.locator('[data-test="sign-in-password-input"]').fill(options.password);
    await page.locator('[data-test="sign-in-sign-in-button"]').click();
    const outcome = await Promise.race([
      page.locator('[data-test="greetings-nav"]').waitFor({ timeout: 30_000 }).then(() => "signed_in"),
      page.locator('[data-test="confirm-sign-up-confirmation-code-input"]').waitFor({ timeout: 30_000 }).then(() => "unconfirmed"),
      page.locator('[data-test="authenticator-error"]').waitFor({ timeout: 30_000 }).then(() => "error"),
    ]).catch(() => "timeout");

    if (outcome === "signed_in") {
      let screenshot: string | undefined;
      if (options.screenshot) {
        await page.waitForTimeout(1_000);
        screenshot = join(options.runDir, "check-signed-in.png");
        await page.screenshot({ path: screenshot });
        writeFileSync(`${screenshot}.mask.json`, JSON.stringify(await privateBoxes(page, options.mask)));
      }
      await deleteSignedInUser(page).catch(() => undefined);
      return { success: true, state: "signed_in", detail: "The harness signed in to the confirmed account.", screenshot };
    }
    if (outcome === "unconfirmed") {
      return { success: false, state: "unconfirmed", detail: "The account exists but its email or phone was never confirmed." };
    }
    if (outcome === "error") {
      const text = (await page.locator('[data-test="authenticator-error"]').innerText()).trim();
      const state = /exist/i.test(text) ? "no_account" : /incorrect|password/i.test(text) ? "wrong_password" : "error";
      return { success: false, state, detail: text.slice(0, 200) };
    }
    return { success: false, state: "error", detail: "The sign-in page gave no result within 30 seconds." };
  } finally {
    await browser.close();
  }
}

/** Delete the signed-in user with Cognito's DeleteUser call and the app's own access token. */
async function deleteSignedInUser(page: Page) {
  const accessToken = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("CognitoIdentityServiceProvider.") && k.endsWith(".accessToken"));
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) return;
  const { iss } = JSON.parse(Buffer.from(accessToken.split(".")[1], "base64url").toString());
  await page.request.post(`${new URL(iss).origin}/`, {
    headers: {
      "content-type": "application/x-amz-json-1.1",
      "x-amz-target": "AWSCognitoIdentityProviderService.DeleteUser",
    },
    data: JSON.stringify({ AccessToken: accessToken }),
  });
}
