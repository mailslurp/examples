// Loads the unpacked extension in Playwright's Chromium and runs it against local fixture pages
// served at the real Mailchimp and Klaviyo hostnames. The MailSlurp API is mocked (see
// harness.mjs), so this needs no account and sends no email. Run with: npm run test:e2e
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { ACCOUNT_EMAIL, ADDRESS, API_KEY, DOMAIN, PLANS, launch, optionsPage, signIn } from "./harness.mjs";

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

async function waitForWatchStatus(status) {
  await harness.worker.evaluate(async (expected) => {
    for (let tries = 0; tries < 100; tries += 1) {
      const { watch } = await chrome.storage.session.get("watch");
      if (watch && watch.status === expected) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`the background watch never reached "${expected}"`);
  }, status);
}

function privateTabFor(runId) {
  return `chrome-extension://${harness.extensionId}/src/viewer/viewer.html#${runId}`;
}

function resultsTabFor(runId) {
  return new RegExp(
    `^https://app\\.mailslurp\\.com/(device-previews/${runId}|login\\?returnTo=%2Fdevice-previews%2F${runId})`,
  );
}

const rowFor = (popup, runId) => popup.locator(`#runs-body tr[data-run-id="${runId}"]`);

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

test("the manifest asks only for storage and the MailSlurp API", async () => {
  const manifest = await harness.worker.evaluate(() => chrome.runtime.getManifest());
  assert.deepEqual(manifest.permissions, ["storage"]);
  assert.deepEqual(manifest.host_permissions, ["https://api.mailslurp.com/*"]);
});

test("new users keep their pairing through signup and can manually return to approval", async () => {
  const fresh = await launch();
  try {
    const options = await optionsPage(fresh, { waitForInstallPage: true });
    const opened = fresh.context.waitForEvent("page");
    await options.click("#sign-up");
    const signup = await opened;
    await signup.waitForURL("https://app.mailslurp.com/sign-up/**");
    const url = new URL(signup.url());
    const path = "/extensions/connect/?pairingId=pair_e2e&native=0";
    assert.equal(url.searchParams.get("returnTo"), path);
    assert.equal(url.searchParams.get("onboardingRequest"), "devicePreview");
    assert.ok(!url.href.includes("E2ECODE1"));
    await options.getByText(/Finish signup/).waitFor();
    await signup.goto("https://app.mailslurp.com/device-previews/");
    const approval = fresh.context.waitForEvent("page");
    await options.click("#pending-open");
    await (await approval).waitForURL("https://app.mailslurp.com" + path);
    assert.equal(fresh.api.exchanges, 0);
    fresh.api.pairingApproved = true;
    await options.locator("#sign-out").waitFor();
    assert.equal(fresh.api.exchanges, 1);
    assert.equal(signup.isClosed(), false);
  } finally {
    await fresh.close();
  }
});

test("popup and editor signup keep the approval path and allow cancellation without signing in", async () => {
  const fresh = await launch();
  try {
    const options = await optionsPage(fresh, { waitForInstallPage: true });
    const popup = await fresh.openPopup();
    const editor = await fresh.context.newPage();
    await editor.goto("https://us12.admin.mailchimp.com/email/editor?id=2");
    await editor.locator('[data-msdp-own="header"] button').click();
    for (const control of [popup.locator("#sign-up"), editor.getByRole("button", { name: "Create a free account" })]) {
      const opened = fresh.context.waitForEvent("page");
      await control.click();
      const page = await opened;
      await page.waitForURL(/^https:\/\/app\.mailslurp\.com\/sign-up\/?\?/);
      assert.equal(new URL(page.url()).searchParams.get("returnTo"), "/extensions/connect/?pairingId=pair_e2e&native=0");
      await options.locator("#pending-code").waitFor();
      await options.click("#pending-cancel");
      await options.locator("#sign-in").waitFor();
      assert.equal(fresh.api.exchanges, 0);
    }
  } finally {
    await fresh.close();
  }
});

test("first install opens settings; Sign in with MailSlurp pairs the browser", async () => {
  const options = await optionsPage(harness, { waitForInstallPage: true });
  assert.ok(options, "the settings page opens on install when the extension is not connected");
  await options.locator("#sign-in").waitFor();
  assert.ok(await options.locator("#sign-up").isVisible());
  await snap(options, "options-signed-out");

  await signIn(harness, options);
  // The pairing request describes this browser, without personal data.
  const request = harness.api.lastPairingRequest;
  assert.equal(request.browser, "Chrome");
  assert.equal(request.extensionVersion, "0.3.4");
  assert.match(request.installId, /^[0-9a-f-]{36}$/);
  assert.ok(request.platform);
  // The approval tab closed and the credential is stored for the service worker.
  assert.deepEqual(await storageKeys(), { installation: true, apiKey: false });
  assert.equal(harness.api.exchanges, 1);
  await options.locator("#plan-text").getByText("1 free device preview left.").waitFor();
  assert.ok(harness.api.keysSeen.has("installation"));
  await snap(options, "options-signed-in");
  await options.close();
});

test("the popup shows three steps: devices, the address, then previews", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  const steps = await popup.locator(".step h2").allTextContents();
  assert.deepEqual(steps, [
    "Step 1: Choose devices",
    "Step 2: Send your email to this address",
    "Step 3: View the screenshots",
  ]);
  const options = await popup.locator("#profile option").allTextContents();
  assert.deepEqual(options, ["All devices (17)", "Marketing (5)"]);
  assert.equal(await popup.inputValue("#profile"), "all");
  // No previews yet; the explanation stays behind the info button until asked for.
  assert.equal(await popup.isVisible("#runs-empty"), true);
  assert.equal(await popup.isHidden("#send-info"), true);
  await popup.click(".info-toggle");
  assert.equal(await popup.isVisible("#send-info"), true);
  assert.equal(await popup.getAttribute(".info-toggle", "aria-expanded"), "true");
  // No footer: settings live behind the cog.
  assert.equal(await popup.locator("footer").count(), 0);
  await snap(popup, "popup-steps");
  await popup.close();
});

test("the plan line shows free previews, an upgrade, or nothing on a paid plan", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#plan-text").getByText("1 free device preview left.").waitFor();
  assert.equal(await popup.isVisible("#plan-upgrade"), true);

  harness.api.plan = { ...PLANS.free, freeCreditsPeriod: "MONTHLY" };
  await popup.reload();
  await popup.locator("#plan-text").getByText("1 free device preview left this month.").waitFor();

  harness.api.plan = PLANS.upgrade;
  await popup.reload();
  await popup.locator("#plan-text").getByText("You have used your free device previews. Upgrade to keep previewing.").waitFor();
  assert.match(await popup.getAttribute("#plan", "class"), /error/);

  harness.api.plan = PLANS.active;
  await popup.reload();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  assert.equal(await popup.isHidden("#plan"), true);
  harness.api.plan = PLANS.free;
  await popup.close();
});

test("choosing devices changes the address and is remembered", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.selectOption("#profile", "marketing");
  await popup.locator("#address").getByText(`marketing@${DOMAIN}`).waitFor();
  assert.equal(await harness.worker.evaluate(async () => (await chrome.storage.local.get("localPart")).localPart), "marketing");
  await popup.reload();
  await popup.locator("#address").getByText(`marketing@${DOMAIN}`).waitFor();
  assert.equal(await popup.inputValue("#profile"), "marketing");
  await popup.selectOption("#profile", "all");
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.close();
});

test("copying the address waits for the email, opens the screenshots and lists the preview", async () => {
  harness.api.sent = false;
  harness.api.runId = "run-copy";
  harness.api.runStatus = "rendering";
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await harness.captureClipboard(popup);
  await popup.click("#copy-address");
  assert.deepEqual(await popup.evaluate(() => window.__copied), [ADDRESS]);
  await popup.locator("#copy-address.done").waitFor();
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  await snap(popup, "popup-waiting");

  // The email arrives: the screenshots open in a new tab and the table lists the preview.
  const results = harness.context.waitForEvent("page");
  harness.api.sent = true;
  const resultsPage = await results;
  await resultsPage.waitForURL(privateTabFor("run-copy"));
  await waitForWatchStatus("run");
  await rowFor(popup, "run-copy").locator(".subject").getByText("[Test] Shipping dates").waitFor();
  assert.equal(await popup.isHidden("#watch"), true);
  assert.equal(await rowFor(popup, "run-copy").locator(".screens").textContent(), "5/17");
  await resultsPage.locator("#status").getByText("Rendering: 5 of 17 screenshots").waitFor();
  assert.equal(harness.api.calls.some(call => call.endsWith("/share-link")), false);
  assert.deepEqual(await resultsPage.locator("figcaption").allTextContents(), [
    "Classic Outlook · Windows", "Gmail · Web · Dark mode",
  ]);
  await resultsPage.locator("figure img").first().press("Enter");
  // The table and the automatically opened gallery both update without a reload.
  harness.api.runStatus = "ready";
  await rowFor(popup, "run-copy").locator(".screens.ready").getByText("17/17").waitFor({ timeout: 15000 });
  await resultsPage.locator("#status").getByText("Ready: 17 of 17 screenshots").waitFor({ timeout: 16000 });
  assert.equal(await resultsPage.locator("figure img").count(), 2);
  assert.equal(await resultsPage.locator("figure img").first().getAttribute("aria-pressed"), "true");
  assert.equal(harness.api.calls.some(call => call.endsWith("/share-link")), false);
  assert.equal(harness.context.pages().filter(p => p.url() === privateTabFor("run-copy")).length, 1);
  await snap(popup, "popup-ready");
  await resultsPage.close();
  await popup.close();
});

test("the table lists recent previews newest first, with open and share", async () => {
  harness.api.history = [
    { id: "run-older", subject: "[Test] November newsletter", minutesAgo: 90, status: "ready", thumbnail: { accessUrl: "https://api.mailslurp.com/fixture/outlook_classic_windows.png" } },
    { id: "run-failed", subject: "[Test] Broken template", minutesAgo: 300, status: "failed" },
  ];
  const popup = await harness.openPopup();
  await rowFor(popup, "run-failed").waitFor();
  const ids = await popup.locator("#runs-body tr").evaluateAll((rows) => rows.map((row) => row.dataset.runId));
  assert.deepEqual(ids, ["run-copy", "run-older", "run-failed"]);
  assert.equal(await rowFor(popup, "run-older").locator(".time").textContent(), "2h ago");
  assert.equal(await rowFor(popup, "run-failed").locator(".screens").textContent(), "Failed");

  const before = harness.api.calls.filter(call => call.endsWith("/share-link")).length;
  const thumb = rowFor(popup, "run-copy").locator(".thumb");
  await thumb.locator("img").waitFor({ state: "visible", timeout: 6000 });
  await rowFor(popup, "run-older").locator(".thumb img").waitFor({ state: "visible", timeout: 6000 });
  assert.equal(await rowFor(popup, "run-failed").locator(".thumb img").isHidden(), true);
  assert.equal(await popup.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const opened = harness.context.waitForEvent("page");
  await thumb.click();
  const viewer = await opened;
  await viewer.waitForURL("chrome-extension://*/src/viewer/viewer.html#run-copy");
  await viewer.waitForFunction(() => document.querySelectorAll("figure img").length === 2 &&
    [...document.querySelectorAll("figure img")].every(image => image.naturalWidth > 0), null, {timeout:6000});
  assert.equal(harness.api.calls.filter(call => call.endsWith("/share-link")).length, before);
  assert.match(await viewer.locator("#dashboard").getAttribute("href"), /device-previews\/run-copy$/);
  const dashboardTab = harness.context.waitForEvent("page");
  await viewer.click("#dashboard");
  const dashboard = await dashboardTab;
  await dashboard.waitForURL("https://app.mailslurp.com/device-previews/run-copy");
  await dashboard.getByText("MailSlurp results stub").waitFor();
  await dashboard.close();
  await snap(viewer, "private-viewer");
  await viewer.close();
  await harness.captureClipboard(popup);
  await rowFor(popup, "run-copy").locator(".share").click();
  await rowFor(popup, "run-copy").locator(".share.done").waitFor();
  assert.deepEqual(await popup.evaluate(() => window.__copied), [
    "https://api.mailslurp.com/emails/device-previews/share/token/run-copy",
  ]);

  await snap(popup, "popup-table");

  // Opening the screenshots closes the popup, as it does from the toolbar.
  const results = harness.context.waitForEvent("page");
  const closed = popup.waitForEvent("close");
  await rowFor(popup, "run-copy").locator(".open").click();
  const resultsPage = await results;
  await resultsPage.waitForURL(resultsTabFor("run-copy"));
  await closed;
  await resultsPage.close();
  harness.api.history = [];
});

test("the screenshots still open when a tab cannot be created, in a new window", async () => {
  harness.api.sent = false;
  harness.api.runId = "run-window";
  harness.api.runStatus = "rendering";
  // chrome.tabs.create fails when Chrome has no open window; the extension falls back to one.
  const overridden = await harness.worker.evaluate(() => {
    self.__createTab = chrome.tabs.create;
    chrome.tabs.create = () => Promise.reject(new Error("No current window"));
    return chrome.tabs.create !== self.__createTab;
  });
  assert.equal(overridden, true, "the test can make tab creation fail");
  try {
    const popup = await harness.openPopup();
    await popup.locator("#address").getByText(ADDRESS).waitFor();
    await harness.captureClipboard(popup);
    await popup.click("#copy-address");
    await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
    const results = harness.context.waitForEvent("page");
    harness.api.sent = true;
    const resultsPage = await results;
    await resultsPage.waitForURL(privateTabFor("run-window"));
    await waitForWatchStatus("run");
    const marked = await harness.worker.evaluate(async () => (await chrome.storage.session.get("opened:run-window"))["opened:run-window"]);
    assert.ok(marked, "the run is marked opened once its window opened");
    await resultsPage.close();
    await popup.close();
  } finally {
    await harness.worker.evaluate(() => {
      chrome.tabs.create = self.__createTab;
    });
  }
});

test("an email that could not start a preview says why", async () => {
  harness.api.sent = false;
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await harness.captureClipboard(popup);
  await popup.click("#copy-address");
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  harness.api.submissions = [
    {
      id: "sub-failed",
      status: "FAILED",
      failureStage: "INSPECTION",
      latestError: "The email has no HTML body to render.",
      receivedAt: new Date(Date.now() + 1000).toISOString(),
    },
  ];
  await popup.locator("#watch.failed #watch-text").getByText("The email has no HTML body to render.").waitFor({ timeout: 30000 });
  await snap(popup, "popup-failed");
  harness.api.submissions = [];
  await stopBackgroundWatch();
  await popup.close();
});

test("the cog opens settings", async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  const settings = harness.context.waitForEvent("page");
  await popup.click("#open-settings");
  const page = await settings;
  await page.waitForURL(/\/src\/options\/options\.html$/);
  await page.locator("#account-text").getByText(ACCOUNT_EMAIL).waitFor();
  await page.close();
  await popup.close();
});

test("settings switches save as soon as they change", async () => {
  const options = await optionsPage(harness);
  await options.locator("#account-text").getByText(ACCOUNT_EMAIL).waitFor();
  assert.equal(await options.isChecked("#open-results"), true);
  await options.click("#open-results");
  await options.locator("#status").getByText("Saved").waitFor();
  assert.equal(await harness.worker.evaluate(async () => (await chrome.storage.local.get("openResults")).openResults), false);
  await options.click("#open-results");
  await options.locator("#status").getByText("Saved").waitFor();
  assert.equal(await harness.worker.evaluate(async () => (await chrome.storage.local.get("openResults")).openResults), true);
  await options.close();
});

test("turning off auto-open keeps the private gallery available by thumbnail only", async () => {
  await stopBackgroundWatch();
  harness.api.sent = false;
  harness.api.runId = "run-manual";
  harness.api.runStatus = "ready";
  const options = await optionsPage(harness);
  await options.locator("#account-text").getByText(ACCOUNT_EMAIL).waitFor();
  await options.uncheck("#open-results");
  await options.locator("#status").getByText("Saved").waitFor();
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await harness.captureClipboard(popup);
  const pages = harness.context.pages().length;
  const shares = harness.api.calls.filter(c => c.endsWith("/share-link")).length;
  await popup.click("#copy-address");
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  harness.api.sent = true;
  await waitForWatchStatus("run");
  const thumb = rowFor(popup, "run-manual").locator(".thumb");
  await thumb.waitFor();
  assert.equal(harness.context.pages().length, pages);
  const opened = harness.context.waitForEvent("page");
  await thumb.click();
  const viewer = await opened;
  await viewer.waitForURL(privateTabFor("run-manual"));
  await viewer.locator("figure").first().waitFor();
  assert.equal(harness.api.calls.filter(c => c.endsWith("/share-link")).length, shares);
  await viewer.close();
  await popup.close();
  await options.check("#open-results");
  await options.locator("#status").getByText("Saved").waitFor();
  await options.close();
});

test("Mailchimp: the button opens the native dialog, fills the address and follows the run", async () => {
  await stopBackgroundWatch();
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
  await page.getByText("Preview address added. Send the test.").waitFor();
  await page.getByText("1 free device preview left.").waitFor();
  await snap(page, "mailchimp-filled");

  // The user sends the test; the fixture records who it went to.
  const results = harness.context.waitForEvent("page");
  await page.locator('[role="dialog"] button[type="submit"]').click();
  assert.deepEqual(await page.evaluate(() => window.__sent), [ADDRESS]);
  harness.api.sent = true;

  const resultsPage = await results;
  await resultsPage.waitForURL(privateTabFor("run-mailchimp"));
  await page.getByText("Opened the results in a new tab").waitFor({ timeout: 20000 });
  harness.api.runStatus = "ready";
  await page.getByText("Ready: 17 of 17 screenshots").waitFor({ timeout: 20000 });
  await page.getByRole("button", { name: "Copy share link" }).waitFor();
  await snap(page, "mailchimp-ready");
  const manual = harness.context.waitForEvent("page");
  await page.getByRole("button", { name: "Open results" }).click();
  const dashboard = await manual;
  await dashboard.waitForURL(resultsTabFor("run-mailchimp"));
  await dashboard.close();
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
  // The saved default recipient chip stays alongside the preview address.
  await page.getByText("Preview address added. Send the test.").waitFor();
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

test("Sign out revokes this browser's sign-in; the editor button then offers sign-in", async () => {
  await stopBackgroundWatch();
  const options = await optionsPage(harness);
  await options.locator("#account-text").getByText(ACCOUNT_EMAIL).waitFor();
  await options.click("#sign-out");
  await options.locator("#sign-in").waitFor();
  assert.deepEqual(harness.api.signOuts, ["bex_e2einstall_secretpart"], "the API revoked the installation");
  assert.equal(await options.textContent("#account-status"), "", "nothing left to revoke by hand");
  assert.deepEqual(await storageKeys(), { installation: false, apiKey: false });
  await options.close();

  const popup = await harness.openPopup();
  await popup.locator("#sign-in").waitFor();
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

test("Connect with an API key: settings saves and checks a key; disconnecting never revokes it", async () => {
  const options = await optionsPage(harness);
  await options.click("#api-key-section summary");
  await options.fill("#api-key", API_KEY);
  await options.click("#save-key");
  await options.waitForFunction(() => document.querySelector("#key-status").textContent.startsWith("Connected"));
  assert.equal(await options.textContent("#key-status"), `Connected: ${ADDRESS}`);
  assert.equal(await options.textContent("#saved-key"), "Saved key: ****-key.");
  assert.equal(await options.inputValue("#api-key"), "");
  await options.locator("#account-text").getByText(`API key for ${ACCOUNT_EMAIL}`).waitFor();
  assert.deepEqual(await storageKeys(), { installation: false, apiKey: true });

  harness.api.sent = false;
  harness.api.runId = "run-key";
  harness.api.runStatus = "ready";
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await harness.captureClipboard(popup);
  const shares = harness.api.calls.filter(c => c.endsWith("/share-link")).length;
  await popup.click("#copy-address");
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  await popup.close();
  const opened = harness.context.waitForEvent("page");
  harness.api.sent = true;
  const viewer = await opened;
  await viewer.waitForURL(privateTabFor("run-key"));
  await viewer.locator("figure").first().waitFor();
  await viewer.reload();
  await viewer.locator("figure").first().waitFor();
  await options.click("#sign-out");
  await viewer.locator("#status").getByText(/Sign-in changed/).waitFor();
  assert.equal(await viewer.locator("figure").count(), 0);
  await viewer.click("#refresh");
  await viewer.locator("#status").getByText(/Could not open/).waitFor();
  assert.equal(await viewer.locator("figure").count(), 0);
  assert.equal(harness.api.calls.filter(c => c.endsWith("/share-link")).length, shares);
  await viewer.close();
  await options.locator("#sign-in").waitFor();
  assert.deepEqual(harness.api.signOuts, ["bex_e2einstall_secretpart"], "an API key is only forgotten");
  assert.deepEqual(await storageKeys(), { installation: false, apiKey: false });
  await options.close();
});

test("no page script errors", () => {
  assert.deepEqual(harness.errors, []);
});

test("the staged worker can start signup on the selected API without production access", async () => {
  const apiBase = "https://api-staging.mailslurp.com";
  const appBase = "https://app-staging.mailslurp.com";
  const staged = await launch({ apiBase, appBase });
  try {
    const manifest = await staged.worker.evaluate(() => chrome.runtime.getManifest());
    assert.deepEqual(manifest.host_permissions, [apiBase + "/*"]);
    assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src " + apiBase));
    assert.ok(!manifest.content_security_policy.extension_pages.includes("https://api.mailslurp.com"));
    // Exercise the worker fetch under Chrome's real CSP. Check the URL before opening
    // a tab so that a staging login challenge cannot intercept the fixture navigation.
    const destination = await staged.worker.evaluate(async () => {
      const start = await self.MsdpApi.createPublicClient().startPairing({
        installId: crypto.randomUUID(),
        browser: "Chrome",
        platform: "macOS",
        extensionVersion: chrome.runtime.getManifest().version,
      });
      return self.MsdpLogic.signupPageUrl(start.pairingId);
    });
    const signup = new URL(destination);
    assert.equal(signup.origin + signup.pathname, appBase + "/sign-up/");
    assert.equal(signup.searchParams.get("returnTo"), "/extensions/connect/?pairingId=pair_e2e&native=0");
    assert.ok(staged.api.calls.includes("POST /extensions/v1/pairings"));
  } finally {
    await staged.close();
  }
});
