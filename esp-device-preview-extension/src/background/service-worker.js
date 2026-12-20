// Service worker: holds the MailSlurp credential, talks to MailSlurp, runs sign-in and opens tabs.
// Content scripts, the popup and the options page send it messages; the credential never leaves
// this context.
importScripts("../shared/logic.js", "../shared/api.js");

const logic = self.MsdpLogic;
const { createClient, createPublicClient } = self.MsdpApi;
const publicClient = createPublicClient();

const BOOTSTRAP_TTL_MS = 60 * 1000;
const CONFIG_TTL_MS = 6 * 60 * 60 * 1000;
const SIGN_IN_POLL_MS = 2000;
const BACKGROUND_WATCH_MS = 15 * 60 * 1000;
let bootstrapCache = null;
let signInLoop = null;
let backgroundWatchLoop = null;

// Keep the stored credential away from content scripts, which share a process with the ESP page.
try {
  const restricted = chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
  if (restricted && restricted.catch) restricted.catch(() => {});
} catch (_) {
  // Older Chrome versions only support this for storage.session. Content scripts never read it.
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readSettings() {
  const stored = await chrome.storage.local.get(Object.keys(logic.DEFAULT_SETTINGS));
  return { ...logic.DEFAULT_SETTINGS, ...stored };
}

async function clientFor(settings) {
  const credential = logic.credentialFrom(settings || (await readSettings()));
  if (!credential) throw Object.assign(new Error("Sign in to MailSlurp first."), { status: 401 });
  return createClient({ apiKey: credential.key, authType: credential.type });
}

async function bootstrap(settings, force) {
  const credential = logic.credentialFrom(settings);
  const now = Date.now();
  if (
    !force &&
    bootstrapCache &&
    bootstrapCache.key === credential.key &&
    now - bootstrapCache.at < BOOTSTRAP_TTL_MS
  ) {
    return bootstrapCache.value;
  }
  const value = await createClient({ apiKey: credential.key, authType: credential.type }).getBootstrap();
  bootstrapCache = { key: credential.key, at: now, value };
  return value;
}

function addressFor(settings, data) {
  const localPart = logic.normalizeLocalPart(settings.localPart);
  return { address: logic.buildPreviewAddress(localPart, data.fullDomain), localPart };
}

// The API can retire old extension versions. Failing to check never blocks the extension.
async function compatibility() {
  const { configCheck } = await chrome.storage.session.get("configCheck");
  if (configCheck && Date.now() - configCheck.at < CONFIG_TTL_MS) return configCheck;
  let result;
  try {
    const config = await publicClient.getConfig();
    const version = chrome.runtime.getManifest().version;
    const tooOld =
      Boolean(config.minimumSupportedVersion) &&
      logic.compareVersions(version, config.minimumSupportedVersion) < 0;
    result = { at: Date.now(), supported: config.compatible !== false && !tooOld, message: config.message || null };
  } catch (_) {
    // Offline or a transient error: check again next time.
    return { supported: true, message: null };
  }
  await chrome.storage.session.set({ configCheck: result });
  return result;
}

async function getState(message) {
  const settings = await readSettings();
  const credential = logic.credentialFrom(settings);
  const [{ pendingSignIn, watch }, config] = await Promise.all([
    chrome.storage.session.get(["pendingSignIn", "watch"]),
    compatibility(),
  ]);
  const base = {
    supported: config.supported,
    configMessage: config.message,
    pendingSignIn: pendingSignIn || null,
    watch: watch || null,
  };
  if (pendingSignIn && !pendingSignIn.status) pollSignIn();
  if (!credential) return { ...base, configured: false };
  const data = await bootstrap(settings, Boolean(message && message.fresh));
  const { address, localPart } = addressFor(settings, data);
  return {
    ...base,
    configured: true,
    authType: credential.type,
    accountEmail: (data.account && data.account.email) || "",
    address,
    localPart,
    targetCount: data.targetCount,
    profiles: data.profiles,
    plan: logic.describePlan(data.plan),
    keepOtherRecipients: Boolean(settings.keepOtherRecipients),
  };
}

// ---------- Sign in with MailSlurp (pairing) ----------

async function installId() {
  const { installId: existing } = await chrome.storage.local.get("installId");
  if (existing) return existing;
  const created = crypto.randomUUID();
  await chrome.storage.local.set({ installId: created });
  return created;
}

function browserName() {
  const brands = (navigator.userAgentData && navigator.userAgentData.brands) || [];
  if (brands.some((brand) => /edge/i.test(brand.brand))) return "Edge";
  if (brands.some((brand) => /opera/i.test(brand.brand))) return "Opera";
  if (brands.some((brand) => /brave/i.test(brand.brand))) return "Brave";
  return "Chrome";
}

async function startSignIn(message, sender) {
  const platform = await chrome.runtime.getPlatformInfo().then(
    (info) => logic.platformLabel(info.os),
    () => "unknown",
  );
  const start = await publicClient.startPairing({
    installId: await installId(),
    browser: browserName(),
    platform,
    extensionVersion: chrome.runtime.getManifest().version,
  });
  const returnTabId = (message && message.returnTabId) || (sender && sender.tab && sender.tab.id) || null;
  const signup = message.signup === true;
  const url = signup ? logic.signupPageUrl(start.pairingId) : logic.pairingPageUrl(start);
  const tab = await chrome.tabs.create({ url, active: true });
  const pendingSignIn = {
    signup,
    pairingId: start.pairingId,
    verificationCode: start.verificationCode,
    expiresAt: start.expiresAt,
    tabId: tab.id,
    returnTabId,
    status: null,
  };
  await chrome.storage.session.set({ pendingSignIn });
  pollSignIn();
  return { verificationCode: start.verificationCode, expiresAt: start.expiresAt };
}

async function finishSignIn(pending, exchangeCode) {
  const { extensionKey } = await publicClient.exchangePairing(exchangeCode);
  if (!extensionKey) throw new Error("MailSlurp did not return a sign-in credential.");
  const current = (await chrome.storage.session.get("pendingSignIn")).pendingSignIn;
  if (current?.pairingId !== pending.pairingId) return;
  await chrome.storage.local.set({ installationKey: extensionKey });
  await chrome.storage.session.remove(["pendingSignIn", "configCheck"]);
  bootstrapCache = null;
  // Close the approval tab and go back to where the user started.
  if (pending.tabId) await chrome.tabs.remove(pending.tabId).catch(() => {});
  if (pending.returnTabId) await chrome.tabs.update(pending.returnTabId, { active: true }).catch(() => {});
  try {
    await chrome.action.openPopup?.();
  } catch (_) {
    // Opening the popup needs a focused window and a recent Chrome; the next click shows it anyway.
  }
}

// Polls the pairing until the user approves or rejects it in MailSlurp, or it expires. Every
// round calls an extension API, which keeps this service worker alive while it waits.
function pollSignIn() {
  if (signInLoop) return signInLoop;
  signInLoop = (async () => {
    try {
      for (;;) {
        const { pendingSignIn: pending } = await chrome.storage.session.get("pendingSignIn");
        if (!pending || pending.status) return;
        if (Date.parse(pending.expiresAt) <= Date.now()) {
          await chrome.storage.session.set({ pendingSignIn: { ...pending, status: "expired" } });
          return;
        }
        let status = null;
        try {
          status = await publicClient.getPairingStatus(pending.pairingId);
        } catch (error) {
          if (error.status === 404) {
            await chrome.storage.session.set({ pendingSignIn: { ...pending, status: "expired" } });
            return;
          }
        }
        // A cancellation or a new signup can overtake a slow status request.
        const current = (await chrome.storage.session.get("pendingSignIn")).pendingSignIn;
        if (current?.pairingId !== pending.pairingId) continue;
        if (status && status.status === "approved" && status.exchangeCode) {
          try {
            await finishSignIn(current, status.exchangeCode);
          } catch (error) {
            await chrome.storage.session.set({
              pendingSignIn: { ...pending, status: "failed", error: error.message },
            });
          }
          return;
        }
        if (status && (status.status === "rejected" || status.status === "expired")) {
          await chrome.storage.session.set({ pendingSignIn: { ...pending, status: status.status } });
          return;
        }
        await sleep(SIGN_IN_POLL_MS);
      }
    } finally {
      signInLoop = null;
    }
  })();
  return signInLoop;
}

async function cancelSignIn() {
  const { pendingSignIn } = await chrome.storage.session.get("pendingSignIn");
  await chrome.storage.session.remove("pendingSignIn");
  if (pendingSignIn && !pendingSignIn.status && pendingSignIn.tabId) {
    await chrome.tabs.remove(pendingSignIn.tabId).catch(() => {});
  }
  return { cancelled: true };
}

async function openSignInPage() {
  const { pendingSignIn } = await chrome.storage.session.get("pendingSignIn");
  if (!pendingSignIn || pendingSignIn.status) return { opened: false };
  // Signup may have finished in another tab. Leave any incomplete form alone.
  if (!pendingSignIn.signup) {
    const tab = await chrome.tabs.update(pendingSignIn.tabId, { active: true }).catch(() => null);
    if (tab) return { opened: true };
  }
  const url = logic.pairingPageUrl({ pairingId: pendingSignIn.pairingId });
  const tab = await chrome.tabs.create({ url, active: true });
  const current = (await chrome.storage.session.get("pendingSignIn")).pendingSignIn;
  if (current?.pairingId === pendingSignIn.pairingId && !current.status) {
    await chrome.storage.session.set({ pendingSignIn: { ...current, signup: false, tabId: tab.id } });
  }
  return { opened: true };
}

// Signing out revokes this browser's sign-in on the server where the API offers it
// (POST /extensions/v1/sign-out), then forgets the credentials here either way. An API key is
// only forgotten: it belongs to the account, not to this browser.
async function signOut() {
  const { installationKey } = await chrome.storage.local.get("installationKey");
  let revoked = false;
  if (installationKey) {
    try {
      await createClient({ apiKey: installationKey, authType: "installation" }).signOut();
      revoked = true;
    } catch (_) {
      // Older API or offline: the sign-in can still be revoked under Settings > Extensions.
    }
  }
  await chrome.storage.local.remove(["installationKey", "apiKey"]);
  await chrome.storage.session.remove(["watch", "pendingSignIn"]);
  bootstrapCache = null;
  return { signedOut: true, revoked, hadInstallation: Boolean(installationKey), manageUrl: logic.EXTENSIONS_SETTINGS_URL };
}

// ---------- Following a test email ----------

async function startWatch() {
  const settings = await readSettings();
  if (!logic.credentialFrom(settings)) return { configured: false };
  const client = await clientFor(settings);
  // Fresh bootstrap so a changed subdomain or plan is picked up, and the server clock for `since`.
  const data = await bootstrap(settings, true);
  const { address, localPart } = addressFor(settings, data);
  const since = logic.watchSince(data.serverTime, Date.now());
  const [runs, submissions] = await Promise.all([
    client.listRecentRuns({ since, localPart, limit: 50 }),
    client.listEmailSubmissions({ since, localPart, limit: 50 }).catch(() => null),
  ]);
  return {
    configured: true,
    address,
    localPart,
    since,
    knownRunIds: runs.map((run) => run.runId),
    knownSubmissionIds: (submissions || []).map((submission) => submission.id),
    keepOtherRecipients: Boolean(settings.keepOtherRecipients),
    plan: logic.describePlan(data.plan),
  };
}

// chrome.tabs.create fails when no browser window is open (all windows closed while Chrome keeps
// running), so fall back to a new window.
async function openResultsTab(url) {
  try {
    await chrome.tabs.create({ url, active: true });
  } catch (_) {
    await chrome.windows.create({ url, focused: true });
  }
}

// Marks the run only once its tab has opened, so a failed attempt is retried on the next round.
async function openResultsOnce(runId) {
  const key = `opened:${runId}`;
  const seen = await chrome.storage.session.get(key);
  if (seen[key]) return false;
  // Automatic previews use only the extension credential, even when the web app is signed out.
  await openResultsTab(chrome.runtime.getURL(logic.privateViewerPath(runId)));
  await chrome.storage.session.set({ [key]: Date.now() });
  return true;
}

function runSummary(run) {
  return {
    runId: run.runId,
    status: run.status,
    subject: run.sourceSubject || "",
    createdAt: run.createdAt,
    targetCount: run.targetCount,
    screenshotCount: run.screenshotCount,
    description: logic.describeRun(run),
    url: logic.resultsUrl(run.runId),
  };
}

// One round: waits up to 15 seconds for a new run, then looks for a received email that could not
// start one, so the popup can say why.
async function pollOnce(client, settings, watch) {
  const { since, localPart, knownRunIds, knownSubmissionIds } = watch;
  const runs = await client.waitForRuns({ since, localPart, timeoutMillis: 15000 });
  const run = logic.selectNewRun(runs, knownRunIds);
  if (run) {
    const opened = settings.openResults ? await openResultsOnce(run.runId) : false;
    return { status: "run", run: runSummary(run), opened };
  }
  const submissions = await client.listEmailSubmissions({ since, localPart, limit: 20 }).catch(() => null);
  const submission = submissions && logic.selectNewSubmission(submissions, knownSubmissionIds);
  if (submission) {
    const description = logic.describeSubmission(submission);
    return { status: description.failed ? "failed" : "received", text: description.text };
  }
  return { status: "waiting" };
}

async function pollWatch(message) {
  const settings = await readSettings();
  return pollOnce(await clientFor(settings), settings, message);
}

// The popup closes while the user sends the email, so the service worker follows it itself.
async function watchInBackground() {
  const started = await startWatch();
  if (!started.configured) return { configured: false };
  const watch = {
    id: crypto.randomUUID(),
    address: started.address,
    localPart: started.localPart,
    since: started.since,
    knownRunIds: started.knownRunIds,
    knownSubmissionIds: started.knownSubmissionIds,
    startedAt: Date.now(),
    status: "waiting",
  };
  await chrome.storage.session.set({ watch });
  runBackgroundWatch();
  return { watching: true, address: watch.address };
}

// Every round awaits extension storage, which keeps the worker alive for the whole watch.
function runBackgroundWatch() {
  if (backgroundWatchLoop) return backgroundWatchLoop;
  backgroundWatchLoop = (async () => {
    try {
      for (;;) {
        const { watch } = await chrome.storage.session.get("watch");
        if (!watch || watch.status !== "waiting") return;
        if (Date.now() - watch.startedAt > BACKGROUND_WATCH_MS) {
          await chrome.storage.session.set({ watch: { ...watch, status: "timeout" } });
          return;
        }
        const settings = await readSettings();
        if (!logic.credentialFrom(settings)) return;
        let result;
        try {
          result = await pollOnce(await clientFor(settings), settings, watch);
        } catch (error) {
          if (error.status === 401) {
            await chrome.storage.session.set({ watch: { ...watch, status: "failed", text: error.message } });
            return;
          }
          await sleep(5000);
          continue;
        }
        const { watch: current } = await chrome.storage.session.get("watch");
        if (!current || current.id !== watch.id) return;
        if (result.status === "run") {
          await chrome.storage.session.set({ watch: { ...current, status: "run", run: result.run } });
          return;
        }
        if (result.status === "failed") {
          await chrome.storage.session.set({ watch: { ...current, status: "failed", text: result.text } });
          return;
        }
        if (result.status === "received" && current.text !== result.text) {
          await chrome.storage.session.set({ watch: { ...current, text: result.text } });
        }
      }
    } finally {
      backgroundWatchLoop = null;
    }
  })();
  return backgroundWatchLoop;
}

async function stopWatch() {
  await chrome.storage.session.remove("watch");
  return { stopped: true };
}

async function getRun(runId) {
  const client = await clientFor();
  return { run: runSummary(await client.getRun(runId)) };
}

// The popup's table: this address's previews from the last 7 days, newest first.
async function recentRuns() {
  const settings = await readSettings();
  if (!logic.credentialFrom(settings)) return { configured: false, runs: [] };
  const localPart = logic.normalizeLocalPart(settings.localPart);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const runs = await (await clientFor(settings)).listRecentRuns({ since, localPart, limit: 20 });
  const sorted = (runs || [])
    .filter((run) => run && run.runId)
    .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return { configured: true, runs: sorted.map(run => ({
    ...runSummary(run), thumbnailUrl: run.thumbnailUrl,
  })) };
}

async function createShareLink(runId) {
  const link = await (await clientFor()).createShareLink(runId, {});
  return { shareUrl: link && link.shareUrl };
}

async function testConnection(message) {
  const apiKey = String(message.apiKey || "").trim();
  const localPart = logic.normalizeLocalPart(message.localPart);
  const data = await createClient({ apiKey, authType: "apiKey" }).getBootstrap();
  return {
    address: logic.buildPreviewAddress(localPart, data.fullDomain),
    fullDomain: data.fullDomain,
    profiles: data.profiles,
    plan: logic.describePlan(data.plan),
  };
}

// Only MailSlurp app pages the extension itself links to (sign-up, upgrade, settings).
async function openAppUrl(message) {
  const url = String(message.url || "");
  if (!logic.isAppUrl(url)) throw new Error("The extension only opens MailSlurp pages.");
  await chrome.tabs.create({ url, active: true });
  return { opened: true };
}

const handlers = {
  getState: (message) => getState(message),
  startSignIn: (message, sender) => startSignIn(message, sender),
  cancelSignIn: () => cancelSignIn(),
  openSignInPage: () => openSignInPage(),
  signOut: () => signOut(),
  startWatch: () => startWatch(),
  pollWatch: (message) => pollWatch(message),
  watchInBackground: () => watchInBackground(),
  stopWatch: () => stopWatch(),
  getRun: (message) => getRun(message.runId),
  recentRuns: () => recentRuns(),
  previewImages: async ({ runId, thumbnailOnly }) => {
    const detail = await (await clientFor()).getImages(runId);
    return thumbnailOnly ? { thumbnail: detail.thumbnail } : detail;
  },
  openResults: (message) => openResultsTab(logic.resultsUrl(message.runId)).then(() => ({ opened: true })),
  createShareLink: (message) => createShareLink(message.runId),
  testConnection: (message) => testConnection(message),
  openOptions: () => chrome.runtime.openOptionsPage().then(() => ({ opened: true })),
  openAppUrl: (message) => openAppUrl(message),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only this extension's own pages and content scripts can message it (no externally_connectable).
  if (sender.id !== chrome.runtime.id || !message || !handlers[message.type]) {
    return false;
  }
  // Signed image URLs must never be returned to an editor content script.
  if (["recentRuns", "previewImages"].includes(message.type) &&
      !sender.url?.startsWith(chrome.runtime.getURL("src/"))) return false;
  handlers[message.type](message, sender)
    .then((result) => sendResponse({ ok: true, result }))
    .catch((error) =>
      sendResponse({
        ok: false,
        error: (error && error.message) || "Something went wrong.",
        status: error && error.status,
      }),
    );
  return true;
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.apiKey || changes.installationKey || changes.localPart)) {
    bootstrapCache = null;
  }
});

// Reloading or closing the approval tab wakes the worker, so a sign-in finishes even if Chrome
// stopped the worker while the user was signing in.
function resumeSignInForTab(tabId) {
  chrome.storage.session.get("pendingSignIn").then(({ pendingSignIn }) => {
    if (pendingSignIn && pendingSignIn.tabId === tabId && !pendingSignIn.status) pollSignIn();
  });
}
chrome.tabs.onRemoved.addListener((tabId) => resumeSignInForTab(tabId));
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete") resumeSignInForTab(tabId);
});

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;
  const settings = await readSettings();
  if (!logic.credentialFrom(settings)) {
    chrome.runtime.openOptionsPage();
  }
});

// Resume work after Chrome restarts the worker.
chrome.storage.session.get(["pendingSignIn", "watch"]).then(({ pendingSignIn, watch }) => {
  if (pendingSignIn && !pendingSignIn.status) pollSignIn();
  if (watch && watch.status === "waiting") runBackgroundWatch();
});
