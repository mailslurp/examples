// Shared by the end-to-end tests and scripts/store-assets.mjs: loads the extension in Playwright's
// Chromium, serves the fixture pages on the real hostnames and answers the MailSlurp API with a
// mock, so nothing needs an account and no email is sent.
import { readFileSync, mkdtempSync, rmSync, cpSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// Lets context.route() see requests from the extension's service worker.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const fixture = (name) => readFileSync(join(root, "test/fixtures", name), "utf8");
export const DOMAIN = "acme.emailondevice.com";
export const ADDRESS = `all@${DOMAIN}`;
export const API_KEY = "test-key";
export const INSTALLATION_KEY = "bex_e2einstall_secretpart";
export const ACCOUNT_EMAIL = "qa@example.com";

// Hosts where the tests click "Insert into this page". In Chrome the user's click on the toolbar
// button grants activeTab for the current tab; Playwright cannot click the toolbar, so the staged
// test copy of the extension gets host access to exactly these fixture hosts instead. The
// published manifest is unchanged.
export const ACTIVE_TAB_STAND_INS = [
  "https://mail.google.com/*",
  "https://outlook.live.com/*",
  "https://app.example-esp.test/*",
];

export const PLANS = {
  free: {
    state: "FREE_CREDITS_AVAILABLE",
    planName: null,
    freeCreditsIncluded: 1,
    freeCreditsUsed: 0,
    freeCreditsRemaining: 1,
    upgradeUrl: "https://app.mailslurp.com/account/billing",
    upgradeReason: null,
  },
  upgrade: {
    state: "UPGRADE_REQUIRED",
    planName: null,
    freeCreditsIncluded: 1,
    freeCreditsUsed: 1,
    freeCreditsRemaining: 0,
    upgradeUrl: "https://app.mailslurp.com/account/billing",
    upgradeReason: "Device preview access requires an active device render plan or available preview credits.",
  },
  active: {
    state: "ACTIVE",
    planName: null,
    freeCreditsIncluded: null,
    freeCreditsUsed: null,
    freeCreditsRemaining: null,
    upgradeUrl: "https://app.mailslurp.com/account/billing",
    upgradeReason: null,
  },
};

export function createApiState() {
  return {
    pairingApproved: false,
    exchanges: 0,
    plan: PLANS.free,
    sent: false,
    runId: "run-e2e-1",
    runStatus: "rendering",
    subject: "[Test] Shipping dates",
    calls: [],
    keysSeen: new Set(),
  };
}

function json(route, body, status = 200) {
  return route.fulfill({
    status,
    contentType: "application/json",
    headers: { date: new Date().toUTCString() },
    body: JSON.stringify(body),
  });
}

function extensionRun(api) {
  const ready = api.runStatus === "ready";
  return {
    id: api.runId,
    status: api.runStatus,
    subject: api.subject,
    from: "Shipping team <news@example.com>",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    targetCount: 17,
    screenshotCount: ready ? 17 : 5,
    warningCount: 0,
    openUrl: `https://app.mailslurp.com/device-previews/${api.runId}`,
    thumbnailLabel: null,
  };
}

function bootstrap(api) {
  return {
    account: { id: "u1", email: ACCOUNT_EMAIL, displayName: null, organizationLabel: null, environmentLabel: null },
    defaultAddress: ADDRESS,
    defaultProfileLocalPart: "all",
    profiles: [
      { id: "all", name: "All targets", localPart: "all", isDefault: true, targetCount: 17 },
      { id: "p1", name: "Marketing", localPart: "marketing", isDefault: false, targetCount: 5 },
    ],
    targetCount: 17,
    plan: api.plan,
    recentRuns: api.sent ? [extensionRun(api)] : [],
    lastSyncedAt: new Date().toISOString(),
  };
}

export function mockApi(api) {
  return async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    api.calls.push(`${request.method()} ${path}`);
    // Calls that need no credential.
    if (path === "/extensions/v1/config") {
      return json(route, { compatible: true, minimumSupportedVersion: "0.1.0", recommendedVersion: "0.1.0", featureFlags: {} });
    }
    if (path === "/extensions/v1/pairings" && request.method() === "POST") {
      const body = request.postDataJSON();
      api.lastPairingRequest = body;
      return json(route, {
        pairingId: "pair_e2e",
        pairingUrl: "https://app.mailslurp.com/extensions/connect/?pairingId=pair_e2e&native=0",
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        verificationCode: "E2ECODE1",
        nativeFlowAvailable: false,
        fallbackPairingUrl: "https://app.mailslurp.com/extensions/connect/?pairingId=pair_e2e&native=0",
      });
    }
    if (path === "/extensions/v1/pairings/pair_e2e/status") {
      return json(route, {
        pairingId: "pair_e2e",
        status: api.pairingApproved ? "approved" : "pending",
        verificationCode: "E2ECODE1",
        exchangeCode: api.pairingApproved && api.exchanges === 0 ? "bec_e2e" : null,
      });
    }
    if (path === "/extensions/v1/pairings/exchange") {
      if (request.postDataJSON().exchangeCode !== "bec_e2e" || api.exchanges > 0) {
        return json(route, { message: "Browser extension exchange code has already been used" }, 400);
      }
      api.exchanges += 1;
      return json(route, { extensionKey: INSTALLATION_KEY, approvedAt: new Date().toISOString() });
    }

    const key = request.headers()["x-api-key"];
    if (key !== API_KEY && key !== INSTALLATION_KEY) return json(route, { message: "Unauthorized" }, 401);
    api.keysSeen.add(key === API_KEY ? "apiKey" : "installation");
    if (path === "/extensions/v1/me") {
      return json(route, { account: bootstrap(api).account, scopes: [], installationId: "inst-1" });
    }
    if (path === "/extensions/v1/device-previews/bootstrap") return json(route, bootstrap(api));
    if (path === "/extensions/v1/device-previews/recent") {
      return json(route, { runs: api.sent ? [extensionRun(api)] : [], lastSyncedAt: new Date().toISOString() });
    }
    if (path === "/extensions/v1/device-previews/wait") {
      if (!api.sent) await new Promise((resolve) => setTimeout(resolve, 1000));
      return json(route, { runs: api.sent ? [extensionRun(api)] : [], lastSyncedAt: new Date().toISOString() });
    }
    if (path === `/extensions/v1/device-previews/runs/${api.runId}`) {
      const run = extensionRun(api);
      return json(route, { run, targetCount: 17, screenshotCount: run.screenshotCount, primaryScreenshotUrl: null, results: {} });
    }
    if (path === `/extensions/v1/device-previews/runs/${api.runId}/share-link`) {
      return json(route, { shareUrl: `https://api.mailslurp.com/emails/device-previews/share/token/${api.runId}` });
    }
    if (path === "/emails/device-previews/email-submissions") {
      if (key !== API_KEY) return json(route, { message: "Unauthorized" }, 401);
      return json(route, []);
    }
    return json(route, { message: "not mocked" }, 404);
  };
}

// A copy of the runtime files with the activeTab stand-in host permissions added.
function stageExtension() {
  const dir = mkdtempSync(join(tmpdir(), "msdp-ext-"));
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  manifest.host_permissions = [...manifest.host_permissions, ...ACTIVE_TAB_STAND_INS];
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  cpSync(join(root, "src"), join(dir, "src"), { recursive: true });
  cpSync(join(root, "icons"), join(dir, "icons"), { recursive: true });
  return dir;
}

export async function launch({ viewport } = {}) {
  const extensionDir = stageExtension();
  const userDataDir = mkdtempSync(join(tmpdir(), "msdp-profile-"));
  const api = createApiState();
  const errors = [];
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    viewport: viewport || { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
  await context.route("https://api.mailslurp.com/**", mockApi(api));
  const page = (body) => (route) => route.fulfill({ contentType: "text/html", body });
  await context.route("https://us12.admin.mailchimp.com/**", page(fixture("mailchimp-editor.html")));
  await context.route("https://www.klaviyo.com/**", page(fixture("klaviyo-editor.html")));
  await context.route("https://mail.google.com/**", page(fixture("gmail-compose.html")));
  await context.route("https://outlook.live.com/**", page(fixture("outlook-compose.html")));
  await context.route("https://app.example-esp.test/campaigns/**", page(fixture("esp-test-send.html")));
  await context.route(
    "https://app.example-esp.test/reports/**",
    page('<title>Reports</title><input type="search" aria-label="Search reports"><p>Opens, clicks and unsubscribes.</p>'),
  );
  await context.route(
    "https://app.mailslurp.com/extensions/connect/**",
    page("<title>Connect MailSlurp extension</title><p>Connect MailSlurp extension stub</p>"),
  );
  await context.route(
    "https://app.mailslurp.com/device-previews/**",
    page("<title>Results</title><p>MailSlurp results stub</p>"),
  );
  context.on("page", (opened) => opened.on("pageerror", (error) => errors.push(`${opened.url()}: ${error.message}`)));

  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;

  async function tabIdFor(urlPattern) {
    return worker.evaluate(async (pattern) => {
      const [tab] = await chrome.tabs.query({ url: pattern });
      return tab ? tab.id : null;
    }, urlPattern);
  }

  async function openPopup(targetUrlPattern) {
    const tabId = targetUrlPattern ? await tabIdFor(targetUrlPattern) : null;
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 360, height: 600 });
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html${tabId ? `?tabId=${tabId}` : ""}`);
    return popup;
  }

  async function close() {
    await context.close().catch(() => {});
    rmSync(userDataDir, { recursive: true, force: true });
    rmSync(extensionDir, { recursive: true, force: true });
  }

  return { context, worker, extensionId, api, errors, openPopup, tabIdFor, close };
}

// Opens the extension's options page (or waits for the one it opens on install).
export async function optionsPage(harness, { waitForInstallPage } = {}) {
  const isOptions = (page) => page.url().includes("/src/options/options.html");
  if (waitForInstallPage) {
    for (let tries = 0; tries < 50; tries += 1) {
      const found = harness.context.pages().find(isOptions);
      if (found) {
        await found.waitForLoadState();
        return found;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  }
  const page = await harness.context.newPage();
  await page.goto(`chrome-extension://${harness.extensionId}/src/options/options.html`);
  return page;
}

// Runs "Sign in with MailSlurp" from the options page and approves it in the mocked dashboard.
export async function signIn(harness, options) {
  const connectPage = harness.context.waitForEvent("page");
  await options.click("#sign-in");
  const connect = await connectPage;
  // Tabs opened by the extension can start loading before Playwright's routes attach, so the real
  // app may answer and send the tab to its sign-in page; either way it is the approval tab.
  await connect.waitForURL(/^https:\/\/app\.mailslurp\.com\/(extensions\/connect\/\?pairingId=pair_e2e|login)/);
  await options.locator("#pending-code").getByText("E2ECODE1").waitFor();
  harness.api.pairingApproved = true;
  await connect.waitForEvent("close", { timeout: 15000 });
  await options.getByText(`Signed in as ${ACCOUNT_EMAIL}.`).waitFor();
  return connect;
}
