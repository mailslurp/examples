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
    // Older previews listed after the current one, as { id, subject, minutesAgo, status }.
    history: [],
    signOuts: [],
    // Received test emails, as the API lists them (for example one that could not start a preview).
    submissions: [],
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

function historyRun(entry) {
  const createdAt = new Date(Date.now() - entry.minutesAgo * 60000).toISOString();
  const ready = entry.status === "ready";
  return {
    id: entry.id,
    thumbnail: entry.thumbnail,
    thumbnailUrl: entry.thumbnailUrl,
    status: entry.status,
    subject: entry.subject,
    from: "Shipping team <news@example.com>",
    createdAt,
    updatedAt: createdAt,
    targetCount: 17,
    screenshotCount: ready ? 17 : 0,
    warningCount: 0,
    openUrl: `https://app.mailslurp.com/device-previews/${entry.id}`,
    thumbnailLabel: null,
  };
}

function recentRuns(api) {
  return [...(api.sent ? [extensionRun(api)] : []), ...api.history.map(historyRun)];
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
    recentRuns: recentRuns(api),
    lastSyncedAt: new Date().toISOString(),
  };
}

export function mockApi(api) {
  return async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (["/fixture/gmail_chromium_web.png", "/fixture/outlook_classic_windows.png"].includes(path)) {
      return route.fulfill({ path: join(root, "store/source", path.split("/").pop()), contentType: "image/png" });
    }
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
      return json(route, { runs: recentRuns(api), lastSyncedAt: new Date().toISOString() });
    }
    if (path === "/extensions/v1/sign-out" && request.method() === "POST") {
      // Only an extension sign-in can revoke itself; an API key answers 400.
      if (key !== INSTALLATION_KEY) return json(route, { message: "Not an extension sign-in" }, 400);
      api.signOuts.push(key);
      return json(route, { id: "inst-1", deleted: true });
    }
    if (path === "/extensions/v1/device-previews/wait") {
      if (!api.sent) await new Promise((resolve) => setTimeout(resolve, 1000));
      return json(route, { runs: api.sent ? [extensionRun(api)] : [], lastSyncedAt: new Date().toISOString() });
    }
    if (path === `/extensions/v1/device-previews/runs/${api.runId}`) {
      const run = extensionRun(api);
      return json(route, { run, targetCount: 17, screenshotCount: run.screenshotCount, primaryScreenshotUrl: null, results: {
        targets: [
          { id: "g", clientProfile: "gmail_chromium_web_dark", colorScheme: "dark" },
          { id: "o", clientProfile: "outlook_classic_windows", colorScheme: "light" },
        ],
        screenshots: [
          { screenshotId: "1", targetId: "o", title: "Opened Email", accessUrl: "https://api.mailslurp.com/fixture/outlook_classic_windows.png" },
          { screenshotId: "2", targetId: "g", title: "Opened Email", isPrimary: true, accessUrl: "https://api.mailslurp.com/fixture/gmail_chromium_web.png" },
        ],
      } });
    }
    if (path === `/extensions/v1/device-previews/runs/${api.runId}/share-link`) {
      return json(route, { shareUrl: `https://api.mailslurp.com/emails/device-previews/share/token/${api.runId}` });
    }
    if (path === "/emails/device-previews/email-submissions") {
      if (key !== API_KEY) return json(route, { message: "Unauthorized" }, 401);
      return json(route, api.submissions);
    }
    if (path === "/extensions/v1/device-previews/email-submissions") return json(route, api.submissions);
    return json(route, { message: "not mocked" }, 404);
  };
}

export const PRODUCTION_API = "https://api.mailslurp.com";
export const PRODUCTION_APP = "https://app.mailslurp.com";

// A copy of the runtime files. For a live run against another environment (for example
// staging), apiBase and appBase replace the production URLs in the copy, and the copy's manifest
// gets host access to that API; the published files are unchanged.
function stageExtension({ apiBase = PRODUCTION_API, appBase = PRODUCTION_APP } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "msdp-ext-"));
  const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
  if (apiBase !== PRODUCTION_API) {
    // Chromium enforces both policies for worker fetches. Keep the staged copy scoped to
    // the chosen API, with no extra access in the package submitted to the Store.
    const origin = new URL(apiBase).origin;
    manifest.host_permissions = [`${origin}/*`];
    manifest.content_security_policy.extension_pages =
      manifest.content_security_policy.extension_pages.replace(PRODUCTION_API, origin);
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  cpSync(join(root, "src"), join(dir, "src"), { recursive: true });
  cpSync(join(root, "icons"), join(dir, "icons"), { recursive: true });
  if (apiBase !== PRODUCTION_API || appBase !== PRODUCTION_APP) {
    const logicPath = join(dir, "src/shared/logic.js");
    const logic = readFileSync(logicPath, "utf8")
      .replace(`const API_BASE_URL = "${PRODUCTION_API}";`, `const API_BASE_URL = "${apiBase}";`)
      .replace(`const APP_BASE_URL = "${PRODUCTION_APP}";`, `const APP_BASE_URL = "${appBase}";`);
    writeFileSync(logicPath, logic);
  }
  return dir;
}

// live: true talks to the real MailSlurp API and app (see test/e2e-live/); the default answers
// the API with the mock above.
export async function launch({ viewport, live = false, apiBase, appBase } = {}) {
  const extensionDir = stageExtension({ apiBase, appBase });
  const userDataDir = mkdtempSync(join(tmpdir(), "msdp-profile-"));
  const api = createApiState();
  const errors = [];
  const context = await chromium.launchPersistentContext(userDataDir, {
    channel: "chromium",
    headless: true,
    viewport: viewport || { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
  });
  if (!live) await context.route(new URL(apiBase || PRODUCTION_API).origin + "/**", mockApi(api));
  const page = (body) => (route) => route.fulfill({ contentType: "text/html", body });
  await context.route("https://us12.admin.mailchimp.com/**", page(fixture("mailchimp-editor.html")));
  await context.route("https://www.klaviyo.com/**", page(fixture("klaviyo-editor.html")));
  if (!live) {
    await context.route(
      "https://app.mailslurp.com/sign-up/**",
      page("<title>Sign up</title>"),
    );
    await context.route(
      "https://app.mailslurp.com/extensions/connect/**",
      page("<title>Connect MailSlurp extension</title><p>Connect MailSlurp extension stub</p>"),
    );
    await context.route(
      "https://app.mailslurp.com/device-previews/**",
      page("<title>Results</title><p>MailSlurp results stub</p>"),
    );
  }
  context.on("page", (opened) => opened.on("pageerror", (error) => errors.push(`${opened.url()}: ${error.message}`)));

  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker");
  const extensionId = new URL(worker.url()).host;

  // The popup in its own tab: Playwright cannot click the toolbar button. It behaves the same in
  // a tab, and window.close() closes the tab as it would close the popup.
  async function openPopup() {
    const popup = await context.newPage();
    await popup.setViewportSize({ width: 400, height: 600 });
    await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html`);
    return popup;
  }

  // Records what the page copies, since headless Chromium has no clipboard to read back.
  async function captureClipboard(page) {
    await page.evaluate(() => {
      window.__copied = [];
      navigator.clipboard.writeText = async (text) => {
        window.__copied.push(text);
      };
    });
  }

  async function close() {
    await context.close().catch(() => {});
    rmSync(userDataDir, { recursive: true, force: true });
    rmSync(extensionDir, { recursive: true, force: true });
  }

  return { context, worker, extensionId, api, errors, openPopup, captureClipboard, close };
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
  await options.locator("#account-text").getByText(ACCOUNT_EMAIL).waitFor();
  return connect;
}
