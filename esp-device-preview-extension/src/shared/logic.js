// Pure helpers shared by the service worker, the content script, the popup and the tests.
// No DOM and no chrome.* calls here, so everything in this file runs under `node --test`.
(function (root, factory) {
  const logic = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = logic;
  } else {
    root.MsdpLogic = logic;
  }
})(typeof self !== "undefined" ? self : globalThis, function () {
  const API_BASE_URL = "https://api.mailslurp.com";
  const APP_BASE_URL = "https://app.mailslurp.com";
  const DEFAULT_LOCAL_PART = "all";
  const LOCAL_PART_PATTERN = /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/;

  const DEFAULT_SETTINGS = Object.freeze({
    apiKey: "",
    localPart: DEFAULT_LOCAL_PART,
    keepOtherRecipients: false,
    openResults: true,
  });

  // Labels of the controls that open each ESP's own test-send dialog, normalized by normalizeLabel.
  const TEST_SEND_LABELS = Object.freeze({
    mailchimp: ["send test", "send a test email", "send a test", "send test email"],
    klaviyo: ["preview and test", "send test", "send a test", "send test email", "preview and send test"],
  });

  function detectEsp(url) {
    let host;
    try {
      host = new URL(url).hostname.toLowerCase();
    } catch (_) {
      return null;
    }
    if (host === "admin.mailchimp.com" || host.endsWith(".admin.mailchimp.com")) {
      return "mailchimp";
    }
    if (host === "www.klaviyo.com" || host === "klaviyo.com") {
      return "klaviyo";
    }
    return null;
  }

  function espName(esp) {
    if (esp === "mailchimp") return "Mailchimp";
    if (esp === "klaviyo") return "Klaviyo";
    return "your email platform";
  }

  function normalizeLabel(text) {
    return String(text || "")
      .replace(/&/g, " and ")
      .replace(/[\u2026.]+$/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function isTestSendLabel(esp, text) {
    const labels = TEST_SEND_LABELS[esp] || [];
    return labels.includes(normalizeLabel(text));
  }

  // Accepts "marketing", " Marketing " or a pasted "marketing@acme.emailondevice.com".
  function normalizeLocalPart(value) {
    let localPart = String(value || "").trim().toLowerCase();
    const at = localPart.indexOf("@");
    if (at >= 0) localPart = localPart.slice(0, at);
    if (!localPart) return DEFAULT_LOCAL_PART;
    if (!LOCAL_PART_PATTERN.test(localPart) || localPart.includes("..")) {
      throw new Error(
        "Use letters, numbers, dots, dashes, underscores or plus signs for the address name, such as all or marketing.",
      );
    }
    return localPart;
  }

  function buildPreviewAddress(localPart, fullDomain) {
    const domain = String(fullDomain || "").trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      throw new Error("MailSlurp did not return a device preview domain for this account.");
    }
    return `${normalizeLocalPart(localPart)}@${domain}`;
  }

  function isLikelyEmail(value) {
    return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(String(value || "").trim());
  }

  function splitRecipients(value) {
    return String(value || "")
      .split(/[,;\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  // The value to put in a comma-separated test recipient field.
  function mergeRecipients(existing, address, keepOthers) {
    if (!keepOthers) return address;
    const others = splitRecipients(existing).filter(
      (item) => item.toLowerCase() !== address.toLowerCase(),
    );
    return [...others, address].join(", ");
  }

  function resultsUrl(runId, appBaseUrl) {
    return `${(appBaseUrl || APP_BASE_URL).replace(/\/+$/, "")}/device-previews/${encodeURIComponent(runId)}`;
  }

  function timeOf(value) {
    const time = Date.parse(value || "");
    return Number.isNaN(time) ? 0 : time;
  }

  // Newest run that was not in the account before the user clicked.
  function selectNewRun(runs, knownRunIds) {
    const known = new Set(knownRunIds || []);
    return (
      (runs || [])
        .filter((run) => run && run.runId && !known.has(run.runId))
        .sort((a, b) => timeOf(b.createdAt) - timeOf(a.createdAt))[0] || null
    );
  }

  function selectNewSubmission(submissions, knownSubmissionIds) {
    const known = new Set(knownSubmissionIds || []);
    return (
      (submissions || [])
        .filter((submission) => submission && submission.id && !known.has(submission.id))
        .sort((a, b) => timeOf(b.receivedAt || b.createdAt) - timeOf(a.receivedAt || a.createdAt))[0] ||
      null
    );
  }

  // The window to look in for a new run. Uses the API server's clock when we have it, minus a
  // margin, and relies on the known-id snapshot to exclude older runs inside that margin.
  function watchSince(serverDateHeader, nowMs, marginMs) {
    const serverTime = Date.parse(serverDateHeader || "");
    const base = Number.isNaN(serverTime) ? nowMs : serverTime;
    return new Date(base - (marginMs == null ? 120000 : marginMs)).toISOString();
  }

  function describeRun(run) {
    const targets = Number(run && run.targetCount) || 0;
    const shots = Number(run && run.screenshotCount) || 0;
    const progress = targets > 0 ? `${Math.min(shots, targets)} of ${targets} screenshots` : `${shots} screenshots`;
    switch (run && run.status) {
      case "CREATED":
      case "AWAITING_ARRIVAL":
        return { state: "waiting", done: false, text: "Preparing the devices" };
      case "CAPTURING":
        return { state: "rendering", done: false, text: `Rendering: ${progress} ready` };
      case "PARTIAL_COMPLETE":
        return { state: "partial", done: false, text: `Rendering: ${progress} ready` };
      case "COMPLETE":
        return { state: "ready", done: true, text: `Ready: ${progress}` };
      case "FAILED":
        return {
          state: "failed",
          done: true,
          text: run.latestError ? `Failed: ${run.latestError}` : "The preview run failed",
        };
      default:
        return { state: "unknown", done: false, text: "Checking the preview" };
    }
  }

  function describeSubmission(submission) {
    switch (submission && submission.status) {
      case "RECEIVED":
      case "PROCESSING":
      case "INSPECTION_READY":
        return { state: "received", failed: false, text: "MailSlurp received your test email" };
      case "RUN_CREATED":
        return { state: "received", failed: false, text: "Starting the preview" };
      case "FAILED":
        return {
          state: "failed",
          failed: true,
          text:
            submission.latestError ||
            "MailSlurp received your test email but could not start a preview",
        };
      default:
        return { state: "unknown", failed: false, text: "Waiting for your test email" };
    }
  }

  function friendlyApiError(status, bodyText) {
    let message = "";
    try {
      const body = JSON.parse(bodyText || "{}");
      message = body.message || body.error || "";
    } catch (_) {
      message = "";
    }
    if (status === 401) return "MailSlurp rejected the API key. Check it in the extension options.";
    if (status === 402 || status === 403) {
      return message || "Your MailSlurp plan does not include device previews yet.";
    }
    if (status === 429) return "MailSlurp is rate limiting requests. Wait a moment and try again.";
    if (status >= 500) return "MailSlurp is not responding right now. Try again in a minute.";
    return message || `MailSlurp returned HTTP ${status}.`;
  }

  function maskApiKey(apiKey) {
    const key = String(apiKey || "");
    if (!key) return "";
    return key.length <= 4 ? "****" : `****${key.slice(-4)}`;
  }

  return {
    API_BASE_URL,
    APP_BASE_URL,
    DEFAULT_LOCAL_PART,
    DEFAULT_SETTINGS,
    TEST_SEND_LABELS,
    buildPreviewAddress,
    describeRun,
    describeSubmission,
    detectEsp,
    espName,
    friendlyApiError,
    isLikelyEmail,
    isTestSendLabel,
    maskApiKey,
    mergeRecipients,
    normalizeLabel,
    normalizeLocalPart,
    resultsUrl,
    selectNewRun,
    selectNewSubmission,
    splitRecipients,
    watchSince,
  };
});
