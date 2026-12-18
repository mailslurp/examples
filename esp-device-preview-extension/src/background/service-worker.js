// Service worker: holds the API key, talks to MailSlurp and opens result tabs.
// Content scripts and the popup send it messages; the API key never leaves this context.
importScripts("../shared/logic.js", "../shared/api.js");

const logic = self.MsdpLogic;
const { createClient } = self.MsdpApi;

const SETTINGS_TTL_MS = 5 * 60 * 1000;
let settingsCache = null;

// Keep the stored API key away from content scripts, which share a process with the ESP page.
try {
  const restricted = chrome.storage.local.setAccessLevel?.({ accessLevel: "TRUSTED_CONTEXTS" });
  if (restricted && restricted.catch) restricted.catch(() => {});
} catch (_) {
  // Older Chrome versions only support this for storage.session. Content scripts never read it.
}

async function readSettings() {
  const stored = await chrome.storage.local.get(Object.keys(logic.DEFAULT_SETTINGS));
  return { ...logic.DEFAULT_SETTINGS, ...stored };
}

async function previewSettings(settings, force) {
  const now = Date.now();
  if (
    !force &&
    settingsCache &&
    settingsCache.apiKey === settings.apiKey &&
    now - settingsCache.at < SETTINGS_TTL_MS
  ) {
    return settingsCache.value;
  }
  const value = await createClient({ apiKey: settings.apiKey }).getPreviewSettings();
  settingsCache = { apiKey: settings.apiKey, at: now, value };
  return value;
}

async function currentAddress(settings, force) {
  const preview = await previewSettings(settings, force);
  const localPart = logic.normalizeLocalPart(settings.localPart);
  return {
    address: logic.buildPreviewAddress(localPart, preview.fullDomain),
    localPart,
    profiles: preview.profiles,
    serverDate: preview.serverDate,
  };
}

async function getState() {
  const settings = await readSettings();
  if (!settings.apiKey) {
    return { configured: false };
  }
  const { address, localPart, profiles } = await currentAddress(settings, false);
  return { configured: true, address, localPart, profiles };
}

async function startWatch() {
  const settings = await readSettings();
  if (!settings.apiKey) {
    return { configured: false };
  }
  // Fresh settings so a changed subdomain or profile is picked up, and the server clock for `since`.
  const { address, localPart, serverDate } = await currentAddress(settings, true);
  const since = logic.watchSince(serverDate, Date.now());
  const client = createClient({ apiKey: settings.apiKey });
  const [runs, submissions] = await Promise.all([
    client.listEmailRuns({ since, localPart, limit: 50 }),
    client.listEmailSubmissions({ since, localPart, limit: 50 }),
  ]);
  return {
    configured: true,
    address,
    localPart,
    since,
    knownRunIds: runs.map((run) => run.runId),
    knownSubmissionIds: submissions.map((submission) => submission.id),
    keepOtherRecipients: Boolean(settings.keepOtherRecipients),
  };
}

async function openResultsTab(runId) {
  await chrome.tabs.create({ url: logic.resultsUrl(runId), active: true });
}

async function openResultsOnce(runId) {
  const key = `opened:${runId}`;
  const seen = await chrome.storage.session.get(key);
  if (seen[key]) return false;
  await chrome.storage.session.set({ [key]: Date.now() });
  await openResultsTab(runId);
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

async function pollWatch(message) {
  const settings = await readSettings();
  const client = createClient({ apiKey: settings.apiKey });
  const { since, localPart, knownRunIds, knownSubmissionIds } = message;
  const runs = await client.waitForEmailRuns({ since, localPart, timeoutMillis: 15000 });
  const run = logic.selectNewRun(runs, knownRunIds);
  if (run) {
    const opened = settings.openResults ? await openResultsOnce(run.runId) : false;
    return { status: "run", run: runSummary(run), opened };
  }
  // No run yet. A submission tells us the email arrived, or why it could not start a preview.
  const submissions = await client.listEmailSubmissions({ since, localPart, limit: 20 });
  const submission = logic.selectNewSubmission(submissions, knownSubmissionIds);
  if (submission) {
    const description = logic.describeSubmission(submission);
    return { status: description.failed ? "failed" : "received", text: description.text };
  }
  return { status: "waiting" };
}

async function getRun(runId) {
  const settings = await readSettings();
  const run = await createClient({ apiKey: settings.apiKey }).getRun(runId);
  return { run: runSummary(run) };
}

async function latestRun() {
  const settings = await readSettings();
  if (!settings.apiKey) return { configured: false };
  const localPart = logic.normalizeLocalPart(settings.localPart);
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const runs = await createClient({ apiKey: settings.apiKey }).listEmailRuns({
    since,
    localPart,
    limit: 20,
  });
  const run = logic.selectNewRun(runs, []);
  return { configured: true, run: run ? runSummary(run) : null };
}

async function createShareLink(runId) {
  const settings = await readSettings();
  const link = await createClient({ apiKey: settings.apiKey }).createShareLink(runId, {});
  return { shareUrl: link && link.shareUrl };
}

async function testConnection(message) {
  const apiKey = String(message.apiKey || "").trim();
  const localPart = logic.normalizeLocalPart(message.localPart);
  const preview = await createClient({ apiKey }).getPreviewSettings();
  return {
    address: logic.buildPreviewAddress(localPart, preview.fullDomain),
    fullDomain: preview.fullDomain,
    profiles: preview.profiles,
  };
}

const handlers = {
  getState: () => getState(),
  startWatch: () => startWatch(),
  pollWatch: (message) => pollWatch(message),
  getRun: (message) => getRun(message.runId),
  latestRun: () => latestRun(),
  openResults: (message) => openResultsTab(message.runId).then(() => ({ opened: true })),
  createShareLink: (message) => createShareLink(message.runId),
  testConnection: (message) => testConnection(message),
  openOptions: () => chrome.runtime.openOptionsPage().then(() => ({ opened: true })),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Only this extension's own pages and content scripts can message it (no externally_connectable).
  if (sender.id !== chrome.runtime.id || !message || !handlers[message.type]) {
    return false;
  }
  handlers[message.type](message)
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
  if (area === "local" && (changes.apiKey || changes.localPart)) {
    settingsCache = null;
  }
});

chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason !== "install") return;
  const settings = await readSettings();
  if (!settings.apiKey) {
    chrome.runtime.openOptionsPage();
  }
});
