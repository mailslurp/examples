// Loads the unpacked extension in Playwright's Chromium and runs it against local fixture pages
// served at the real Mailchimp and Klaviyo hostnames. The MailSlurp API is mocked, so this needs
// no API key and sends no email. Run with: npm run test:e2e
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Lets context.route() see requests from the extension's service worker.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

const root = fileURLToPath(new URL("../..", import.meta.url));
const fixture = (name) => readFileSync(join(root, "test/fixtures", name), "utf8");
const DOMAIN = "acme.emailondevice.com";
const ADDRESS = `all@${DOMAIN}`;

let context;
let extensionId;
let userDataDir;
const api = { sent: false, runStatus: "CAPTURING", calls: [] };
const errors = [];
// Set E2E_SCREENSHOTS to a folder to save screenshots of each step for review.
async function snap(page, name) {
  if (process.env.E2E_SCREENSHOTS) await page.screenshot({ path: join(process.env.E2E_SCREENSHOTS, `${name}.png`) });
}

function json(route, body, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { date: new Date().toUTCString() },
    body: JSON.stringify(body),
  });
}

function run(status) {
  return {
    runId: "run-e2e-1",
    status,
    sourceSubject: "[Test] Shipping dates",
    createdAt: new Date().toISOString(),
    targetCount: 3,
    screenshotCount: status === "COMPLETE" ? 3 : 1,
  };
}

async function mockApi(route) {
  const request = route.request();
  const url = new URL(request.url());
  api.calls.push(`${request.method()} ${url.pathname}`);
  if (request.headers()["x-api-key"] !== "test-key") return json(route, { message: "Unauthorized" }, 401);
  if (url.pathname === "/emails/device-previews/email-domain") {
    return json(route, {
      domain: { fullDomain: DOMAIN },
      profiles: [{ localPart: "marketing", displayName: "Marketing", enabled: true, targets: ["a", "b"] }],
    });
  }
  if (url.pathname === "/emails/device-previews/email-runs") {
    return json(route, api.sent ? [run(api.runStatus)] : []);
  }
  if (url.pathname === "/emails/device-previews/email-runs/wait") {
    if (!api.sent) await new Promise((resolve) => setTimeout(resolve, 1000));
    return json(route, { timedOut: !api.sent, runs: api.sent ? [run(api.runStatus)] : [] });
  }
  if (url.pathname === "/emails/device-previews/email-submissions") return json(route, []);
  if (url.pathname === "/emails/device-previews/run-e2e-1") return json(route, run(api.runStatus));
  return json(route, { message: "not mocked" }, 404);
}

before(async () => {
  userDataDir = mkdtempSync(join(tmpdir(), "msdp-e2e-"));
  context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
  });
  await context.route("https://api.mailslurp.com/**", mockApi);
  await context.route("https://us12.admin.mailchimp.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: fixture("mailchimp-editor.html") }),
  );
  await context.route("https://www.klaviyo.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: fixture("klaviyo-editor.html") }),
  );
  await context.route("https://app.mailslurp.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Results</title><p>MailSlurp results stub</p>" }),
  );
  context.on("page", (page) => page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`)));

  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  extensionId = new URL(worker.url()).host;
});

after(async () => {
  await context?.close();
  rmSync(userDataDir, { recursive: true, force: true });
});

test("the service worker loads its scripts", async () => {
  const worker = context.serviceWorkers()[0];
  assert.equal(await worker.evaluate(() => typeof self.MsdpApi.createClient), "function");
  assert.equal(await worker.evaluate(() => typeof self.MsdpLogic.resultsUrl), "function");
});

test("first install opens the options page, which saves the key and shows the address", async () => {
  const isOptions = (page) => page.url().includes("/src/options/options.html");
  let options = null;
  for (let tries = 0; tries < 50 && !options; tries += 1) {
    options = context.pages().find(isOptions) || null;
    if (!options) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  assert.ok(options, "the options page opens on install when no key is saved");
  await options.waitForLoadState();
  await options.fill("#api-key", "test-key");
  await options.click("#save");
  await options.waitForFunction(() => document.querySelector("#status").textContent.startsWith("Connected"));
  await snap(options, "options");
  assert.match(await options.textContent("#status"), new RegExp(ADDRESS));
  assert.equal(await options.textContent("#saved-key"), "Saved key: ****-key.");
  assert.equal(await options.inputValue("#api-key"), "");
  await options.close();
});

test("Mailchimp: the button opens the native dialog, fills the address and follows the run", async () => {
  api.sent = false;
  api.runStatus = "CAPTURING";
  const page = await context.newPage();
  await page.goto("https://us12.admin.mailchimp.com/email/editor?id=1");
  const control = page.locator('[data-msdp-own="header"] button');
  await control.waitFor();
  // Placed immediately before Mailchimp's own Send test button.
  assert.equal(
    await page.evaluate(() => document.querySelector('[data-id="ipd-nuni-send-test"]').previousElementSibling.dataset.msdpOwn),
    "header",
  );
  await control.click();
  const input = page.locator('input[name="sendToEmails"]');
  await page.waitForFunction((address) => document.querySelector('input[name="sendToEmails"]')?.value === address, ADDRESS);
  assert.equal(await input.inputValue(), ADDRESS);
  await page.getByText("Check the recipients, then click Send test").waitFor();
  await snap(page, "mailchimp-filled");

  // The user sends the test; the fixture records who it went to.
  const results = context.waitForEvent("page");
  await page.locator('[role="dialog"] button[type="submit"]').click();
  assert.deepEqual(await page.evaluate(() => window.__sent), [ADDRESS]);
  api.sent = true;

  // Tabs opened by the extension can start loading before Playwright's routes attach, so the real
  // app may answer with its sign-in page; either way the tab is for this run's results.
  const resultsPage = await results;
  await resultsPage.waitForURL(
    /^https:\/\/app\.mailslurp\.com\/(device-previews\/run-e2e-1|login\?returnTo=%2Fdevice-previews%2Frun-e2e-1)/,
  );
  await page.getByText("Opened the results in a new tab").waitFor({ timeout: 20000 });
  api.runStatus = "COMPLETE";
  await page.getByText("Ready: 3 of 3 screenshots").waitFor({ timeout: 20000 });
  await snap(page, "mailchimp-ready");
  await resultsPage.close();
  await page.close();
});

test("Klaviyo fixture: the address becomes a recipient chip in the previewer", async () => {
  api.sent = false;
  const page = await context.newPage();
  await page.goto("https://www.klaviyo.com/email-template-editor/abc/edit");
  await page.locator('[data-msdp-own="header"] button').click();
  await page.waitForFunction(
    (address) => Array.from(document.querySelectorAll(".chip")).some((chip) => chip.textContent === address),
    ADDRESS,
  );
  // The saved default recipient chip stays: the panel tells the user to check the recipients.
  await page.getByText("Check the recipients").waitFor();
  await snap(page, "klaviyo-filled");
  await page.locator(".sidebar .send").click();
  assert.deepEqual(await page.evaluate(() => window.__sent), ["owner@example.com", ADDRESS]);
  await page.close();
});

test("an unrecognised editor gets no control and no errors", async () => {
  await context.route("https://us12.admin.mailchimp.com/campaigns/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<header><button>Send campaign</button></header>" }),
  );
  const page = await context.newPage();
  await page.goto("https://us12.admin.mailchimp.com/campaigns/");
  await page.waitForTimeout(1500);
  assert.equal(await page.locator("[data-msdp-own]").count(), 0);
  await page.close();
});

test("the popup shows the preview address and the latest preview", async () => {
  api.sent = true;
  api.runStatus = "COMPLETE";
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.getByText("[Test] Shipping dates").waitFor();
  assert.match(await popup.textContent("#latest-status"), /Ready: 3 of 3 screenshots/);
  await popup.setViewportSize({ width: 360, height: 420 });
  await snap(popup, "popup");
  await popup.close();
});

test("no page script errors", () => {
  assert.deepEqual(errors, []);
});
