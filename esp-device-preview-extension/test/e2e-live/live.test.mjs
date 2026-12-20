// End-to-end tests against the real MailSlurp API with the extension loaded in Chromium.
//
//   1. Put a MailSlurp API key in .env in this folder (git-ignored):  MAILSLURP_API_KEY=...
//   2. npm run test:e2e:live
//
// The key acts as the signed-in MailSlurp user: it approves the extension's pairing the way the
// dashboard does, sends ONE test email to the account's preview address (this starts one real
// device preview), and revokes the extension's installation at the end. Nothing is printed that
// contains a key or credential.
//
// Optional settings (in .env or the environment):
//   MAILSLURP_API_URL / MAILSLURP_APP_URL  another environment, for example staging (default production)
//   LIVE_SEND=0                            skip the real test email and the preview it starts
//   LIVE_READY_TIMEOUT_MS                  how long to wait for every screenshot (default 10 minutes)
//   E2E_SCREENSHOTS=folder                 save screenshots of each step
//
// Mailchimp and Klaviyo are the same local stand-in pages as the mocked tests, served at their
// real hostnames, so no third-party account is needed.
import { chromium } from "playwright";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { launch, optionsPage, root, PRODUCTION_API, PRODUCTION_APP } from "../e2e/harness.mjs";

const require = createRequire(import.meta.url);
const logic = require("../../src/shared/logic.js");

function loadDotEnv() {
  const file = join(root, ".env");
  const values = {};
  if (!existsSync(file)) return values;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

const env = { ...loadDotEnv(), ...process.env };
const KEY = env.MAILSLURP_API_KEY;
const API = (env.MAILSLURP_API_URL || PRODUCTION_API).replace(/\/$/, "");
const APP = (env.MAILSLURP_APP_URL || PRODUCTION_APP).replace(/\/$/, "");
const SEND = env.LIVE_SEND !== "0";
const READY_TIMEOUT = Number(env.LIVE_READY_TIMEOUT_MS || 10 * 60 * 1000);
const skip = KEY ? false : "set MAILSLURP_API_KEY in .env to run the live tests";

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let harness;
const state = {
  account: null,
  address: null,
  profiles: [],
  plan: null,
  signOutRevokes: false,
  inboxId: null,
  installationId: null,
  installationKey: null,
  revoked: false,
  subject: null,
  runId: null,
};

// Calls the API with the account key (or another credential). Errors name the call and status
// only, never a key.
async function call(method, path, { key = KEY, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { "x-api-key": key, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = text;
  }
  return { status: response.status, data };
}

async function ok(method, path, options) {
  const result = await call(method, path, options);
  assert.ok(result.status >= 200 && result.status < 300, `${method} ${path} returned HTTP ${result.status}`);
  return result.data;
}

async function snap(page, name) {
  if (env.E2E_SCREENSHOTS) await page.screenshot({ path: join(env.E2E_SCREENSHOTS, `live-${name}.png`) });
}

async function stored() {
  return harness.worker.evaluate(async () => {
    const values = await chrome.storage.local.get(["installationKey", "apiKey"]);
    return { installation: Boolean(values.installationKey), apiKey: Boolean(values.apiKey) };
  });
}

async function waitForAutoGallery(timeout) {
  const deadline = Date.now() + timeout;
  const prefix = `chrome-extension://${harness.extensionId}/src/viewer/viewer.html#`;
  while (Date.now() < deadline) {
    const found = harness.context.pages().find((page) => page.url().startsWith(prefix));
    if (found) return found;
    await sleep(500);
  }
  // Say what the extension's background watch was doing, to tell a missed run from a slow one.
  const watch = await harness.worker
    .evaluate(async () => (await chrome.storage.session.get("watch")).watch)
    .catch((error) => `unreadable: ${error.message}`);
  const summary = watch && typeof watch === "object" ? { status: watch.status, text: watch.text, since: watch.since } : watch;
  throw new Error(`No automatic private gallery within ${timeout} ms; watch: ${JSON.stringify(summary)}`);
}

before(async () => {
  if (skip) return;
  harness = await launch({ live: true, apiBase: API, appBase: APP });
  // What the real API says about this account, to compare with what the extension shows.
  const bootstrap = await ok("GET", "/extensions/v1/device-previews/bootstrap");
  state.account = bootstrap.account;
  state.address = logic.buildPreviewAddress("all", logic.domainFromAddress(bootstrap.defaultAddress));
  state.plan = logic.describePlan(bootstrap.plan);
  // The same profile labels the popup builds from the API client's normalised profiles.
  state.profiles = logic
    .profileOptions(
      (bootstrap.profiles || []).map((profile) => ({
        localPart: profile.localPart,
        displayName: profile.name || profile.localPart,
        targetCount: Number(profile.targetCount) || null,
      })),
      "all",
      Number(bootstrap.targetCount) || null,
    )
    .map((option) => option.label);
  assert.match(state.address, /^all@[a-z0-9-]+\.[a-z0-9.-]+$/);
  // APIs from December 2026 revoke the extension's own sign-in on sign out.
  const config = await ok("GET", "/extensions/v1/config");
  state.signOutRevokes = Boolean(config.featureFlags && config.featureFlags.signOut);
});

after(async () => {
  if (skip) return;
  await harness?.close();
  if (state.inboxId) await call("DELETE", `/inboxes/${state.inboxId}`);
  if (state.installationId && !state.revoked) {
    await call("DELETE", `/account/extension/installations/${state.installationId}`);
  }
});

test("the API accepts this extension version", { skip }, async () => {
  const config = await ok("GET", "/extensions/v1/config");
  assert.equal(config.compatible, true);
  const version = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8")).version;
  assert.equal(logic.compareVersions(version, config.minimumSupportedVersion) >= 0, true);
});

test("Sign in with MailSlurp pairs the browser through the real API", { skip }, async () => {
  const options = await optionsPage(harness, { waitForInstallPage: true });
  assert.ok(options, "the settings page opens on install");
  await options.locator("#sign-in").waitFor();
  const opened = harness.context.waitForEvent("page");
  await options.click("#sign-in");
  const connect = await opened;

  const pending = await harness.worker.evaluate(
    async () => (await chrome.storage.session.get("pendingSignIn")).pendingSignIn,
  );
  assert.ok(pending && pending.pairingId, "the extension started a pairing");
  // The approval page is the real app (a signed-out browser is sent to sign in first).
  await connect.waitForURL((url) => url.href.startsWith(APP), { timeout: 30000 });
  assert.match(decodeURIComponent(connect.url()), new RegExp(escape(pending.pairingId)));
  const code = (await options.locator("#pending-code").textContent()).trim();
  assert.match(code, /^[A-Z0-9-]{6,12}$/);
  await snap(options, "pairing-pending");

  // Approve as the signed-in user would on the connect page.
  const approval = await ok("POST", `/account/extension/pairings/${encodeURIComponent(pending.pairingId)}/approve`);
  assert.equal(String(approval.status || "approved").toLowerCase(), "approved");

  await connect.waitForEvent("close", { timeout: 30000 });
  await options.locator("#account-text").getByText(state.account.email).waitFor({ timeout: 30000 });
  assert.deepEqual(await stored(), { installation: true, apiKey: false });

  // The stored credential reaches the extension endpoints, and only this installation's id is kept.
  const me = await harness.worker.evaluate(async (api) => {
    const { installationKey } = await chrome.storage.local.get("installationKey");
    const response = await fetch(`${api}/extensions/v1/me`, { headers: { "x-api-key": installationKey } });
    const body = await response.json();
    return { status: response.status, installationId: body.installationId, key: installationKey };
  }, API);
  assert.equal(me.status, 200);
  assert.ok(me.installationId);
  state.installationId = me.installationId;
  state.installationKey = me.key;
  await snap(options, "signed-in");
  await options.close();
});

test("the popup shows the account's real address, device profiles and plan", { skip }, async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(state.address).waitFor({ timeout: 20000 });
  assert.deepEqual(await popup.locator("#profile option").allTextContents(), state.profiles);
  if (state.plan.text) {
    assert.equal(await popup.textContent("#plan-text"), state.plan.text);
  } else {
    assert.equal(await popup.isHidden("#plan"), true);
  }
  await snap(popup, "popup");
  await popup.close();
});

test("copying the address and sending a real email opens the screenshots and fills the table", { skip }, async () => {
  const popup = await harness.openPopup();
  await popup.locator("#address").getByText(state.address).waitFor({ timeout: 20000 });
  await harness.captureClipboard(popup);
  await popup.click("#copy-address");
  assert.deepEqual(await popup.evaluate(() => window.__copied), [state.address]);
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  await snap(popup, "popup-waiting");
  if (!SEND) {
    await harness.worker.evaluate(() => chrome.storage.session.remove("watch"));
    await popup.close();
    return;
  }

  // Sending from Gmail or an email platform is the user's step; here the account sends the email.
  const inbox = await ok("POST", "/inboxes?name=Extension%20e2e");
  state.inboxId = inbox.id;
  state.subject = `Extension e2e ${new Date().toISOString().slice(0, 19)}`;
  await ok("POST", `/inboxes/${inbox.id}`, {
    body: {
      to: [state.address],
      subject: state.subject,
      isHTML: true,
      body:
        '<!doctype html><html><body style="margin:0;background:#f4f4f5"><table role="presentation" width="100%"><tr><td align="center" style="padding:24px">' +
        '<table role="presentation" width="600" style="max-width:600px;background:#ffffff;font-family:Arial,sans-serif;color:#111827">' +
        '<tr><td style="padding:32px"><h1 style="margin:0 0 12px;font-size:24px">Your December update</h1>' +
        '<p style="margin:0 0 16px;font-size:16px;line-height:24px">A test email from the extension end-to-end tests.</p>' +
        '<a href="https://www.mailslurp.com/" style="display:inline-block;padding:12px 20px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:6px">Read more</a>' +
        "</td></tr></table></td></tr></table></body></html>",
    },
  });

  // The wait started by copying opens the screenshots as soon as the preview starts.
  const results = await waitForAutoGallery(4 * 60 * 1000);
  state.runId = new URL(results.url()).hash.slice(1);
  assert.match(state.runId, /^[0-9a-f-]{36}$/);
  assert.equal((await harness.context.cookies(APP)).some(c => c.name === "ms2_accessKey"), false);
  assert.equal(harness.context.pages().some(p => p.url().startsWith(APP)), false);
  await results.locator("h1").getByText(state.subject).waitFor({ timeout: 30000 });
  await results.waitForFunction(() => document.querySelector("figure img")?.naturalWidth > 0,
    null, { timeout: READY_TIMEOUT });
  await snap(results, "results-tab");

  // The open popup lists the preview and keeps counting until every screenshot is in.
  const row = popup.locator(`#runs-body tr[data-run-id="${state.runId}"]`);
  await row.locator(".subject").getByText(state.subject).waitFor({ timeout: 60000 });
  const deadline = Date.now() + READY_TIMEOUT;
  let screens = "";
  while (Date.now() < deadline) {
    screens = (await row.locator(".screens").textContent()).trim();
    assert.notEqual(screens, "Failed", "the preview failed");
    const ready = screens.match(/^(\d+)\/(\d+)$/);
    if (ready && ready[1] === ready[2] && (await row.locator(".screens.ready").count()) === 1) {
      await results.waitForFunction(n => document.querySelectorAll("figure img").length >= n,
        Number(ready[1]), {timeout: 45000});
      const captions = await results.locator("figcaption").allTextContents();
      assert.ok(captions.every(label => label && !/^opened email$/i.test(label)));
      if (Number(ready[1]) > 1) assert.ok(new Set(captions).size > 1);
      assert.equal(await results.locator("#dashboard").getAttribute("href"), logic.resultsUrl(state.runId, APP));
      await results.close();
      await row.locator(".thumb img").waitFor({ state: "visible", timeout: 20000 });
      const opened = harness.context.waitForEvent("page", {timeout: 15000});
      await row.locator(".thumb").click();
      const privateView = await opened;
      await privateView.waitForURL("chrome-extension://*/src/viewer/viewer.html#*", {timeout: 20000});
      await privateView.waitForFunction(() => document.querySelector("figure img")?.naturalWidth > 0,
        null, {timeout: 30000});
      assert.ok(await privateView.locator("figure").count() >= Number(ready[1]));
      await privateView.close();
      await snap(popup, "popup-ready");
      await popup.close();
      return;
    }
    await sleep(5000);
  }
  assert.fail(`the preview was not ready within ${READY_TIMEOUT} ms (last count: ${screens})`);
});

test("the arrow opens the web dashboard with a login return path in the signed-out browser", { skip: skip || (!SEND && "LIVE_SEND=0") }, async () => {
  const popup = await harness.openPopup();
  const opened = harness.context.waitForEvent("page", { timeout: 30000 });
  await popup.locator(`#runs-body tr[data-run-id="${state.runId}"] .open`).click();
  const dashboard = await opened;
  try {
    await dashboard.waitForURL(url => url.origin === APP && url.pathname.startsWith("/login"),
      { timeout: 30000 });
    assert.equal(new URL(dashboard.url()).searchParams.get("returnTo")?.replace(/\/$/, ""),
      "/device-previews/" + state.runId);
  } finally {
    await dashboard.close();
  }
});

// The webapp integration suite uses the same QA account cookie shape. Keep it in a separate
// nonpersistent context and never send a production key to an override host.
test("a signed-in dashboard opens the same run independently", {
  skip: skip || (!SEND && "LIVE_SEND=0") || ((APP !== PRODUCTION_APP || API !== PRODUCTION_API) && "production QA only"),
}, async () => {
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext();
    await ctx.addCookies([{
      name: "ms2_accessKey", url: PRODUCTION_APP + "/", secure: true, sameSite: "Lax",
      value: encodeURIComponent(JSON.stringify({ apiAccessToken: { key: KEY } })),
    }]);
    const page = await ctx.newPage();
    await page.goto(logic.resultsUrl(state.runId), { waitUntil: "domcontentloaded" });
    await page.locator('[data-id="device-preview-results-workspace"]').waitFor({ timeout: 45000 });
    assert.equal(new URL(page.url()).pathname.replace(/\/$/, ""), "/device-previews/" + state.runId);
    assert.ok((await page.locator("body").innerText()).includes(state.subject));
  } finally {
    await browser.close();
  }
});

test("a preview's share link is copied from the table and opens", { skip: skip || (!SEND && "LIVE_SEND=0") }, async () => {
  const popup = await harness.openPopup();
  const row = popup.locator(`#runs-body tr[data-run-id="${state.runId}"]`);
  await row.waitFor({ timeout: 30000 });
  await harness.captureClipboard(popup);
  await row.locator(".share").click();
  await row.locator(".share.done").waitFor({ timeout: 30000 });
  const [shareUrl] = await popup.evaluate(() => window.__copied);
  assert.match(shareUrl, /^https:\/\//);
  const shared = await fetch(shareUrl, { redirect: "follow" });
  assert.equal(shared.status, 200, "the share link opens without signing in");
  const browser = await chromium.launch();
  let phase = "loading the shared page";
  try {
    const anonymous = await browser.newPage();
    await anonymous.goto(shareUrl, { waitUntil: "domcontentloaded" });
    await anonymous.locator('[data-id="device-preview-shared-result-page"]').waitFor({timeout: 45000});
    // The page mounts with "Shared device preview" while it fetches the run.
    phase = "waiting for the test email subject";
    await anonymous.locator('[data-id="device-preview-shared-title"]').filter({hasText: state.subject})
      .waitFor({timeout: 45000});
    phase = "waiting for the public screenshot";
    await anonymous.waitForFunction(() => [...document.querySelectorAll('[data-id="device-preview-shared-screenshots"] img')]
      .some(img => img.naturalWidth > 0 && img.offsetWidth > 0), null, {timeout: 45000});
  } catch {
    throw new Error("Anonymous preview failed while " + phase);
  } finally {
    await browser.close();
    await popup.close();
  }
});

test("Mailchimp and Klaviyo editors fill the real address and show the account's plan", { skip }, async () => {
  const mailchimp = await harness.context.newPage();
  await mailchimp.goto("https://us12.admin.mailchimp.com/email/editor?id=1");
  await mailchimp.locator('[data-msdp-own="header"] button').click();
  await mailchimp.waitForFunction(
    (address) => document.querySelector('input[name="sendToEmails"]')?.value === address,
    state.address,
    { timeout: 20000 },
  );
  await mailchimp.getByText("Preview address added. Send the test.").waitFor();
  if (state.plan.text) await mailchimp.getByText(state.plan.text).waitFor();
  await snap(mailchimp, "mailchimp");
  await mailchimp.close();

  const klaviyo = await harness.context.newPage();
  await klaviyo.goto("https://www.klaviyo.com/email-template-editor/abc/edit");
  await klaviyo.locator('[data-msdp-own="header"] button').click();
  await klaviyo.waitForFunction(
    (address) => Array.from(document.querySelectorAll(".chip")).some((chip) => chip.textContent === address),
    state.address,
    { timeout: 20000 },
  );
  await snap(klaviyo, "klaviyo");
  await klaviyo.close();
  await harness.worker.evaluate(() => chrome.storage.session.remove("watch"));
});

test("Sign out removes the credential and the installation is locked out", { skip }, async () => {
  const options = await optionsPage(harness);
  await options.locator("#account-text").getByText(state.account.email).waitFor({ timeout: 20000 });
  await options.click("#sign-out");
  await options.locator("#sign-in").waitFor();
  assert.deepEqual(await stored(), { installation: false, apiKey: false });
  if (state.signOutRevokes) {
    // The extension revoked its own sign-in; nothing is left to remove by hand.
    assert.equal(await options.textContent("#account-status"), "");
    state.revoked = true;
  } else {
    // An older API: the settings page links to Extensions, where the user removes the browser.
    await options.locator("#account-status a").waitFor();
    await ok("DELETE", `/account/extension/installations/${state.installationId}`);
    state.revoked = true;
  }
  await options.close();
  const after = await call("GET", "/extensions/v1/me", { key: state.installationKey });
  assert.equal(after.status, 401, "a revoked installation's credential is rejected");
});

test("Connect with an API key: settings saves and checks the key", { skip }, async () => {
  const options = await optionsPage(harness);
  await options.click("#api-key-section summary");
  await options.fill("#api-key", KEY);
  await options.click("#save-key");
  await options.waitForFunction(() => document.querySelector("#key-status").textContent.startsWith("Connected"), null, {
    timeout: 20000,
  });
  assert.equal(await options.textContent("#key-status"), `Connected: ${state.address}`);
  assert.equal(await options.inputValue("#api-key"), "", "the field is cleared after saving");
  assert.doesNotMatch(await options.content(), new RegExp(escape(KEY)), "the page never shows the whole key");
  assert.deepEqual(await stored(), { installation: false, apiKey: true });
  await harness.worker.evaluate(() => chrome.storage.local.remove("apiKey"));
  await options.close();
});

test("no extension page logged an error", { skip }, async () => {
  assert.deepEqual(
    harness.errors.filter((error) => error.startsWith("chrome-extension://")),
    [],
  );
});
