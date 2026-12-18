// Loads the unpacked extension in Playwright's Chromium and runs it against local fixture pages
// served at the real Mailchimp, Klaviyo, Gmail and Outlook.com hostnames. The MailSlurp API is
// mocked (see harness.mjs), so this needs no account and sends no email. Run with: npm run test:e2e
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  ACCOUNT_EMAIL,
  ADDRESS,
  API_KEY,
  PLANS,
  launch,
  optionsPage,
  signIn,
} from "./harness.mjs";

let harness;
// Set E2E_SCREENSHOTS to a folder to save screenshots of each step for review.
async function snap(page, name) {
  if (process.env.E2E_SCREENSHOTS) await page.screenshot({ path: join(process.env.E2E_SCREENSHOTS, `${name}.png`) });
}

async function storageKeys() {
  return harness.worker.evaluate(async () => {
    const stored = await chrome.storage.local.get(["installationKey", "apiKey"]);
    return { installation: Boolean(stored.installationKey), apiKey: Boolean(stored.apiKey) };
  });
}

async function stopBackgroundWatch() {
  await harness.worker.evaluate(() => chrome.storage.session.remove("watch"));
}

function resultsTabFor(runId) {
  return new RegExp(
    `^https://app\\.mailslurp\\.com/(device-previews/${runId}|login\\?returnTo=%2Fdevice-previews%2F${runId})`,
  );
}

before(async () => {
  harness = await launch();
});

after(async () => {
  await harness?.close();
});

test("the service worker loads its scripts", async () => {
  assert.equal(await harness.worker.evaluate(() => typeof self.MsdpApi.createPublicClient), "function");
  assert.equal(await harness.worker.evaluate(() => typeof self.MsdpLogic.describePlan), "function");
});

test("first install opens the options page; Sign in with MailSlurp pairs the browser", async () => {
  const options = await optionsPage(harness, { waitForInstallPage: true });
  assert.ok(options, "the options page opens on install when the extension is not connected");
  await options.locator("#sign-in").waitFor();
  assert.equal(
    await options.getAttribute("#sign-up", "href"),
    "https://app.mailslurp.com/sign-up/?onboardingRequest=devicePreview&source=chrome-extension",
  );
  await snap(options, "options-signed-out");

  await signIn(harness, options);
  // The pairing request describes this browser, without personal data.
  const request = harness.api.lastPairingRequest;
  assert.equal(request.browser, "Chrome");
  assert.equal(request.extensionVersion, "0.2.0");
  assert.match(request.installId, /^[0-9a-f-]{36}$/);
  assert.ok(request.platform);
  // The approval tab closed and the credential is stored for the service worker.
  assert.deepEqual(await storageKeys(), { installation: true, apiKey: false });
  assert.equal(harness.api.exchanges, 1);
  await options.getByText("1 free device preview left.").waitFor();
  await options.locator("#address-preview").getByText(`Your preview address: ${ADDRESS}`).waitFor();
  assert.ok(harness.api.keysSeen.has("installation"));
  await snap(options, "options-signed-in");
  await options.close();
});

test("the popup shows the address and free previews, an upgrade line, or nothing on a paid plan", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  assert.equal(await popup.textContent("#account"), `Signed in as ${ACCOUNT_EMAIL}`);
  assert.equal(await popup.textContent("#plan-text"), "1 free device preview left.");
  assert.equal(await popup.isVisible("#plan-upgrade"), true);
  await snap(popup, "popup-free");

  harness.api.plan = PLANS.upgrade;
  await popup.reload();
  await popup.locator("#plan-text").getByText("You have used your free device previews. Upgrade to keep previewing.").waitFor();
  assert.equal(await popup.isVisible("#plan-upgrade"), true);
  assert.match(await popup.getAttribute("#plan", "class"), /error/);

  harness.api.plan = PLANS.active;
  await popup.reload();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  assert.equal(await popup.isHidden("#plan"), true);
  harness.api.plan = PLANS.free;
  await popup.close();
});

test("Gmail compose: Insert puts the address in To as a recipient, not in the focused Subject", async () => {
  harness.api.sent = false;
  harness.api.runId = "run-gmail";
  harness.api.runStatus = "rendering";
  const gmail = await harness.context.newPage();
  await gmail.goto("https://mail.google.com/mail/u/0/#inbox?compose=new");
  await gmail.focus('input[name="subjectbox"]');

  const popup = await harness.openPopup("https://mail.google.com/*");
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.click("#insert");
  await popup.locator("#insert-status").getByText('Added your preview address to "To recipients".').waitFor();
  assert.deepEqual(await gmail.evaluate(() => window.__recipients()), [ADDRESS]);
  assert.equal(await gmail.inputValue('input[aria-label="To recipients"]'), "");
  assert.equal(await gmail.inputValue('input[name="subjectbox"]'), "December update");
  assert.equal((await gmail.textContent('[aria-label="Message Body"]')).includes(ADDRESS), false);
  assert.equal(await gmail.evaluate(() => window.__sent), null, "the extension never sends");
  await popup.locator("#watch-text").getByText("Waiting for your email to arrive").waitFor();
  await snap(gmail, "gmail-inserted");
  await snap(popup, "popup-inserted");

  // The user sends the email; the service worker sees the run and opens the results.
  const results = harness.context.waitForEvent("page");
  harness.api.sent = true;
  const resultsPage = await results;
  await resultsPage.waitForURL(resultsTabFor("run-gmail"));
  await harness.worker.evaluate(async () => {
    for (let tries = 0; tries < 50; tries += 1) {
      const { watch } = await chrome.storage.session.get("watch");
      if (watch && watch.status === "run") return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("the background watch did not record the run");
  });
  await resultsPage.close();
  await popup.close();
  await gmail.close();
});

test("Outlook.com compose: Insert resolves the address in the To well and leaves Cc alone", async () => {
  harness.api.sent = false;
  const outlook = await harness.context.newPage();
  await outlook.goto("https://outlook.live.com/mail/0/deeplink/compose");
  const popup = await harness.openPopup("https://outlook.live.com/*");
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.click("#insert");
  await popup.locator("#insert-status").getByText('Added your preview address to "To".').waitFor();
  assert.deepEqual(await outlook.evaluate(() => window.__recipients("to")), [ADDRESS]);
  assert.deepEqual(await outlook.evaluate(() => window.__recipients("cc")), []);
  assert.equal(await outlook.inputValue('input[aria-label="Add a subject"]'), "");
  await snap(outlook, "outlook-inserted");
  await stopBackgroundWatch();
  await popup.close();
  await outlook.close();
});

test("Any email platform: Insert replaces the remembered test recipients and never clicks Send test", async () => {
  harness.api.sent = false;
  const esp = await harness.context.newPage();
  await esp.goto("https://app.example-esp.test/campaigns/42/edit");
  const popup = await harness.openPopup("https://app.example-esp.test/*");
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.click("#insert");
  await popup.locator("#insert-status").getByText('Added your preview address to "Send test to".').waitFor();
  assert.equal(await esp.inputValue("#test-recipients"), ADDRESS);
  assert.equal(await esp.inputValue("#test-subject"), "[Test] December update");
  assert.equal(await esp.evaluate(() => window.__sent), null);
  // The platform's own Send test button sends to exactly the preview address.
  await esp.click(".send");
  assert.deepEqual(await esp.evaluate(() => window.__sent), [ADDRESS]);
  // Stop waiting from the popup.
  await popup.locator("#watch-stop").click();
  await popup.locator("#watch-section").waitFor({ state: "hidden" });
  assert.equal(await harness.worker.evaluate(async () => (await chrome.storage.session.get("watch")).watch), undefined);
  await popup.close();
  await esp.close();
});

test("A page without a recipient field gets the address on the clipboard instead", async () => {
  const page = await harness.context.newPage();
  await page.goto("https://app.example-esp.test/reports/");
  const popup = await harness.openPopup("https://app.example-esp.test/*");
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.click("#insert");
  await popup.locator("#insert-status").getByText(/No recipient field found/).waitFor();
  assert.equal(await page.inputValue('input[type="search"]'), "");
  await stopBackgroundWatch();
  await popup.close();
  await page.close();
});

test("Mailchimp: the button opens the native dialog, fills the address and follows the run", async () => {
  harness.api.sent = false;
  harness.api.runId = "run-mailchimp";
  harness.api.runStatus = "rendering";
  const page = await harness.context.newPage();
  await page.goto("https://us12.admin.mailchimp.com/email/editor?id=1");
  const control = page.locator('[data-msdp-own="header"] button');
  await control.waitFor();
  // Placed immediately before Mailchimp's own Send test button.
  assert.equal(
    await page.evaluate(() => document.querySelector('[data-id="ipd-nuni-send-test"]').previousElementSibling.dataset.msdpOwn),
    "header",
  );
  await control.click();
  await page.waitForFunction((address) => document.querySelector('input[name="sendToEmails"]')?.value === address, ADDRESS);
  await page.getByText("Check the recipients, then click Send test").waitFor();
  await page.getByText("1 free device preview left.").waitFor();
  await snap(page, "mailchimp-filled");

  // The user sends the test; the fixture records who it went to.
  const results = harness.context.waitForEvent("page");
  await page.locator('[role="dialog"] button[type="submit"]').click();
  assert.deepEqual(await page.evaluate(() => window.__sent), [ADDRESS]);
  harness.api.sent = true;

  const resultsPage = await results;
  await resultsPage.waitForURL(resultsTabFor("run-mailchimp"));
  await page.getByText("Opened the results in a new tab").waitFor({ timeout: 20000 });
  harness.api.runStatus = "ready";
  await page.getByText("Ready: 17 of 17 screenshots").waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: "Copy share link" }).waitFor();
  await snap(page, "mailchimp-ready");
  await resultsPage.close();
  await page.close();
});

test("Klaviyo fixture: the address becomes a recipient chip; an exhausted plan shows the upgrade note", async () => {
  harness.api.sent = false;
  harness.api.plan = PLANS.upgrade;
  const page = await harness.context.newPage();
  await page.goto("https://www.klaviyo.com/email-template-editor/abc/edit");
  await page.locator('[data-msdp-own="header"] button').click();
  await page.waitForFunction(
    (address) => Array.from(document.querySelectorAll(".chip")).some((chip) => chip.textContent === address),
    ADDRESS,
  );
  // The saved default recipient chip stays: the panel tells the user to check the recipients.
  await page.getByText("Check the recipients").waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.locator('[data-msdp-own="inline"]').count(), 1, "one inline control per recipient field");
  await page.getByText("You have used your free device previews. Upgrade to keep previewing.").waitFor();
  await page.getByRole("button", { name: "Upgrade" }).waitFor();
  await snap(page, "klaviyo-filled");
  await page.locator(".sidebar .send").click();
  assert.deepEqual(await page.evaluate(() => window.__sent), ["owner@example.com", ADDRESS]);
  harness.api.plan = PLANS.free;
  await page.close();
});

test("an unrecognised editor gets no control and no errors", async () => {
  await harness.context.route("https://us12.admin.mailchimp.com/campaigns/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<header><button>Send campaign</button></header>" }),
  );
  const page = await harness.context.newPage();
  await page.goto("https://us12.admin.mailchimp.com/campaigns/");
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("[data-msdp-own]").count(), 0);
  await page.close();
});

test("the popup shows the latest preview with open and share actions", async () => {
  harness.api.sent = true;
  harness.api.runStatus = "ready";
  const popup = await harness.openPopup();
  await popup.getByText("[Test] Shipping dates").waitFor();
  assert.match(await popup.textContent("#latest-status"), /Ready: 17 of 17 screenshots/);
  assert.equal(await popup.isVisible("#share-latest"), true);
  await popup.close();
});

test("Sign out forgets the credential; the editor button then offers sign-in and a free account", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.click("#sign-out");
  await popup.locator("#sign-in").waitFor();
  await popup.getByText(/Signed out of this browser/).waitFor();
  assert.deepEqual(await storageKeys(), { installation: false, apiKey: false });
  await snap(popup, "popup-signed-out");
  await popup.close();

  const page = await harness.context.newPage();
  await page.goto("https://us12.admin.mailchimp.com/email/editor?id=2");
  await page.locator('[data-msdp-own="header"] button').click();
  await page.getByText("Sign in to MailSlurp to preview this email on real devices.").waitFor();
  await page.getByRole("button", { name: "Sign in with MailSlurp" }).waitFor();
  await page.getByRole("button", { name: "Create a free account" }).waitFor();
  await page.close();
});

test("Use an API key instead: the options page saves and checks a key", async () => {
  const options = await optionsPage(harness);
  await options.click("#api-key-section summary");
  await options.fill("#api-key", API_KEY);
  await options.click("#save-key");
  await options.waitForFunction(() => document.querySelector("#key-status").textContent.startsWith("Connected"));
  assert.match(await options.textContent("#key-status"), new RegExp(ADDRESS));
  assert.equal(await options.textContent("#saved-key"), "Saved key: ****-key.");
  assert.equal(await options.inputValue("#api-key"), "");
  await options.getByText(`Connected with an API key for ${ACCOUNT_EMAIL}.`).waitFor();
  assert.deepEqual(await storageKeys(), { installation: false, apiKey: true });
  await options.close();

  const popup = await harness.openPopup();
  await popup.locator("#account").getByText(`Connected with an API key for ${ACCOUNT_EMAIL}`).waitFor();
  await popup.close();
});

test("no page script errors", () => {
  assert.deepEqual(harness.errors, []);
});
