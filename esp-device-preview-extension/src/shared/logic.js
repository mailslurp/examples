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

  const SIGNUP_URL = `${APP_BASE_URL}/sign-up/?onboardingRequest=devicePreview&source=chrome-extension`;
  const BILLING_URL = `${APP_BASE_URL}/account/billing`;
  const EXTENSIONS_SETTINGS_URL = `${APP_BASE_URL}/settings/extensions/`;

  // installationKey comes from "Sign in with MailSlurp" (a dedicated, revocable extension
  // credential). apiKey is the optional "Use an API key instead" path. Sign-in wins when both exist.
  const DEFAULT_SETTINGS = Object.freeze({
    installationKey: "",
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

  function privateViewerPath(runId) {
    return "src/viewer/viewer.html#" + encodeURIComponent(runId);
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

  function friendlyApiError(status, bodyText, authType) {
    let message = "";
    try {
      const body = JSON.parse(bodyText || "{}");
      message = body.message || body.error || "";
    } catch (_) {
      message = "";
    }
    if (status === 401) {
      return authType === "installation"
        ? "Your MailSlurp sign-in is no longer valid. Sign in again."
        : "MailSlurp rejected the API key. Check it in the extension options.";
    }
    if (status === 402 || status === 403) {
      return message || "Your MailSlurp plan does not include device previews yet.";
    }
    if (status === 429) return "MailSlurp is rate limiting requests. Wait a moment and try again.";
    if (status >= 500) return "MailSlurp is not responding right now. Try again in a minute.";
    return message || `MailSlurp returned HTTP ${status}.`;
  }

  // The credential the service worker should use, or null when the user has not connected yet.
  function credentialFrom(settings) {
    const installationKey = String((settings && settings.installationKey) || "").trim();
    if (installationKey) return { type: "installation", key: installationKey };
    const apiKey = String((settings && settings.apiKey) || "").trim();
    if (apiKey) return { type: "apiKey", key: apiKey };
    return null;
  }

  // The extension API reports run status in lower case (waiting, rendering, ready, failed); the
  // device preview API uses the run's own upper-case status. Both become the upper-case form.
  const EXTENSION_RUN_STATUS = Object.freeze({
    waiting: "AWAITING_ARRIVAL",
    received: "AWAITING_ARRIVAL",
    rendering: "CAPTURING",
    ready: "COMPLETE",
    failed: "FAILED",
    blocked: "FAILED",
  });

  // Only images from the service and its signed object storage belong in extension pages.
  function captureUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
      if (!url.hostname.endsWith(".mailslurp.com") && !url.hostname.endsWith(".amazonaws.com")) return null;
      return url.href;
    } catch {
      return null;
    }
  }

  function normalizeRun(run, counts) {
    if (!run) return null;
    const rawStatus = String(run.status || "");
    const status = EXTENSION_RUN_STATUS[rawStatus] || rawStatus.toUpperCase();
    return {
      runId: String(run.runId || run.id || ""),
      status,
      sourceSubject: run.sourceSubject || run.subject || "",
      thumbnailUrl: captureUrl(run.thumbnail?.accessUrl) || captureUrl(run.thumbnailUrl),
      createdAt: run.createdAt || null,
      targetCount: Number((counts && counts.targetCount) ?? run.targetCount) || 0,
      screenshotCount: Number((counts && counts.screenshotCount) ?? run.screenshotCount) || 0,
      latestError: run.latestError || null,
    };
  }

  function plural(count, one, many) {
    return `${count} ${count === 1 ? one : many}`;
  }

  // One short line for the plan summary in /extensions/v1/device-previews/bootstrap.
  // ACTIVE says nothing. The API does not say whether free previews renew, so neither do we.
  function describePlan(plan) {
    const state = plan && plan.state;
    const upgradeUrl = isAppUrl(plan && plan.upgradeUrl) ? plan.upgradeUrl : BILLING_URL;
    const remaining = Number(plan && plan.freeCreditsRemaining);
    const included = Number(plan && plan.freeCreditsIncluded);
    // freeCreditsPeriod is MONTHLY when the free previews renew each month (API from December 2026).
    const monthly = String((plan && plan.freeCreditsPeriod) || "").toUpperCase() === "MONTHLY";
    if (state === "FREE_CREDITS_AVAILABLE" && remaining > 0) {
      const count =
        included > remaining
          ? `${remaining} of ${plural(included, "free device preview", "free device previews")}`
          : plural(remaining, "free device preview", "free device previews");
      const text = `${count} left${monthly ? " this month" : ""}.`;
      return { state: "free", text, upgradeUrl };
    }
    if (state === "UPGRADE_REQUIRED") {
      const text =
        included > 0
          ? monthly
            ? "You have used this month's free device previews. Upgrade to keep previewing."
            : "You have used your free device previews. Upgrade to keep previewing."
          : "Device previews are not included in your plan. Upgrade to use them.";
      return { state: "upgrade", text, upgradeUrl };
    }
    if (state === "FEATURE_DISABLED") {
      return { state: "disabled", text: "Device previews are unavailable right now. Try again later.", upgradeUrl: null };
    }
    return { state: "active", text: "", upgradeUrl: null };
  }

  // The device choices for the popup: every saved profile by name, with "all" (the account's
  // default devices) first, and the saved address name kept even when no profile has it.
  function profileOptions(profiles, selected, defaultTargetCount) {
    const label = (name, count) => (Number(count) > 0 ? `${name} (${count})` : name);
    const options = [];
    const seen = new Set();
    const add = (localPart, text) => {
      if (!localPart || seen.has(localPart)) return;
      seen.add(localPart);
      options.push({ localPart, label: text });
    };
    const list = Array.isArray(profiles) ? profiles : [];
    const fallback = list.find((profile) => profile && profile.localPart === DEFAULT_LOCAL_PART);
    add(DEFAULT_LOCAL_PART, label("All devices", (fallback && fallback.targetCount) || defaultTargetCount));
    for (const profile of list) {
      if (!profile || !profile.localPart) continue;
      add(profile.localPart, label(profile.displayName || profile.localPart, profile.targetCount));
    }
    if (selected) add(selected, selected);
    return options;
  }

  function parseVersion(version) {
    return String(version || "0")
      .split(".")
      .map((part) => Number.parseInt(part, 10) || 0);
  }

  // Negative when a is older than b, zero when equal, positive when newer.
  function compareVersions(a, b) {
    const left = parseVersion(a);
    const right = parseVersion(b);
    for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
      const difference = (left[index] || 0) - (right[index] || 0);
      if (difference !== 0) return difference;
    }
    return 0;
  }

  function isAppUrl(value) {
    try {
      const url = new URL(String(value || ""));
      return url.protocol === "https:" && url.hostname === new URL(APP_BASE_URL).hostname;
    } catch (_) {
      return false;
    }
  }

  // The approval page for a pairing. Uses the URL the API returned when it points at the MailSlurp
  // app, otherwise builds it, so a bad response can never open another site.
  function pairingPageUrl(start) {
    if (start && isAppUrl(start.pairingUrl)) return start.pairingUrl;
    const url = new URL("/extensions/connect/", APP_BASE_URL);
    url.searchParams.set("pairingId", String((start && start.pairingId) || ""));
    url.searchParams.set("native", "0");
    return url.toString();
  }

  // Build the return path locally. Only the opaque pairing ID belongs in the email link.
  function signupPageUrl(pairingId) {
    const connect = new URL(pairingPageUrl({ pairingId }));
    const signup = new URL(SIGNUP_URL);
    signup.searchParams.set("returnTo", connect.pathname + connect.search);
    return signup.href;
  }

  const clientLabels = new Map(Object.entries({
    apple_mail_macos: "Apple Mail · macOS",
    ios_mail_physical_device: "Apple Mail · iPhone",
    ipados_mail_physical_device: "Apple Mail · iPad",
    gmail_ios_physical_device: "Gmail · iPhone",
    outlook_ios_physical_device: "Outlook · iPhone",
    gmail_android_emulator: "Gmail · Android",
    outlook_android_emulator: "Outlook · Android",
    outlook_classic_windows: "Classic Outlook · Windows",
    outlook_new_windows: "New Outlook · Windows",
    gmail_chromium_web: "Gmail · Web",
    outlook_chromium_web: "Outlook · Web",
    yahoo_chromium_web: "Yahoo Mail · Web",
  }));

  function screenshotLabel(shot, target, index) {
    const detail = shot.title || shot.description || "";
    const profile = String(target?.clientProfile || "");
    if (!profile) return detail || "Screenshot " + (index + 1);
    const base = profile.replace(/_(light|dark)$/, "");
    const client = clientLabels.get(base) || base.replace(/_/g, " ");
    const dark = target.colorScheme?.toLowerCase() === "dark" || profile.endsWith("_dark");
    const variant = shot.variant === "inbox_list" ? "Inbox list" :
      /^(opened email|message open)$/i.test(detail) ? "" : detail;
    return [client, dark ? "Dark mode" : "", variant].filter(Boolean).join(" · ");
  }

  function domainFromAddress(address) {
    const value = String(address || "").trim().toLowerCase();
    const at = value.lastIndexOf("@");
    return at > 0 ? value.slice(at + 1) : "";
  }

  function platformLabel(os) {
    return (
      { mac: "macOS", win: "Windows", linux: "Linux", cros: "ChromeOS", android: "Android", openbsd: "OpenBSD", fuchsia: "Fuchsia" }[
        os
      ] || "unknown"
    );
  }


  function maskApiKey(apiKey) {
    const key = String(apiKey || "");
    if (!key) return "";
    return key.length <= 4 ? "****" : `****${key.slice(-4)}`;
  }

  return {
    API_BASE_URL,
    APP_BASE_URL,
    BILLING_URL,
    DEFAULT_LOCAL_PART,
    DEFAULT_SETTINGS,
    EXTENSIONS_SETTINGS_URL,
    SIGNUP_URL,
    TEST_SEND_LABELS,
    buildPreviewAddress,
    compareVersions,
    credentialFrom,
    describePlan,
    describeRun,
    describeSubmission,
    detectEsp,
    domainFromAddress,
    espName,
    friendlyApiError,
    isAppUrl,
    isLikelyEmail,
    isTestSendLabel,
    maskApiKey,
    mergeRecipients,
    normalizeLabel,
    normalizeLocalPart,
    captureUrl,
    normalizeRun,
    pairingPageUrl,
    screenshotLabel,
    signupPageUrl,
    platformLabel,
    profileOptions,
    privateViewerPath,
    resultsUrl,
    selectNewRun,
    selectNewSubmission,
    splitRecipients,
    watchSince,
  };
});
