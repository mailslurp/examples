// A small MailSlurp REST client for the calls this extension makes.
// It runs in the extension service worker, and under Node for the tests and scripts/live-check.mjs.
//
// Signed-in users hold a dedicated extension credential from the pairing flow ("Sign in with
// MailSlurp"); others can paste an ordinary API key. Both are sent as x-api-key to the extension
// endpoints under /extensions/v1, which accept either.
(function (root, factory) {
  const api = factory(root.MsdpLogic || (typeof require === "function" ? require("./logic.js") : null));
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.MsdpApi = api;
  }
})(typeof self !== "undefined" ? self : globalThis, function (logic) {
  class MailSlurpApiError extends Error {
    constructor(status, message) {
      super(message);
      this.name = "MailSlurpApiError";
      this.status = status;
    }
  }

  function makeRequest({ baseUrl, fetchImpl, apiKey, authType }) {
    const base = (baseUrl || logic.API_BASE_URL).replace(/\/+$/, "");
    const doFetch = fetchImpl || ((...args) => fetch(...args));
    return async function request(method, path, { query, body, timeoutMs } = {}) {
      const url = new URL(base + path);
      for (const [key, value] of Object.entries(query || {})) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || 30000);
      let response;
      try {
        response = await doFetch(url.toString(), {
          method,
          headers: {
            Accept: "application/json",
            ...(apiKey ? { "x-api-key": apiKey } : {}),
            ...(body ? { "Content-Type": "application/json" } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: controller.signal,
          credentials: "omit",
        });
      } catch (error) {
        const aborted = error && error.name === "AbortError";
        throw new MailSlurpApiError(
          0,
          aborted ? "MailSlurp took too long to answer." : "Could not reach MailSlurp. Check your connection.",
        );
      } finally {
        clearTimeout(timer);
      }
      const text = await response.text();
      if (!response.ok) {
        throw new MailSlurpApiError(response.status, logic.friendlyApiError(response.status, text, authType));
      }
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch (_) {
        throw new MailSlurpApiError(response.status, "MailSlurp sent an answer the extension could not read.");
      }
      return { data, serverDate: response.headers.get("date") };
    };
  }

  // Calls that need no credential: the compatibility check and the sign-in (pairing) flow.
  function createPublicClient(options) {
    const request = makeRequest({ ...(options || {}), apiKey: null });
    return {
      async getConfig() {
        const { data } = await request("GET", "/extensions/v1/config", { timeoutMs: 10000 });
        return data || {};
      },

      // Starts "Sign in with MailSlurp". The user approves the returned pairingUrl in the
      // MailSlurp dashboard; the extension then polls the status for a one-time exchange code.
      async startPairing({ installId, browser, platform, extensionVersion }) {
        const { data } = await request("POST", "/extensions/v1/pairings", {
          body: { installId, browser, platform, extensionVersion },
        });
        return data;
      },

      async getPairingStatus(pairingId) {
        const { data } = await request(
          "GET",
          `/extensions/v1/pairings/${encodeURIComponent(pairingId)}/status`,
        );
        return data;
      },

      // Trades the exchange code for the installation credential. The code works once.
      async exchangePairing(exchangeCode) {
        const { data } = await request("POST", "/extensions/v1/pairings/exchange", {
          body: { exchangeCode },
        });
        return data;
      },
    };
  }

  function createClient(options) {
    const apiKey = String((options && options.apiKey) || "").trim();
    const authType = (options && options.authType) || "apiKey";
    if (!apiKey) {
      throw new MailSlurpApiError(0, "Sign in to MailSlurp first.");
    }
    const request = makeRequest({ ...options, apiKey, authType });

    return {
      authType,

      async getMe() {
        const { data } = await request("GET", "/extensions/v1/me");
        return data;
      },

      // Account email, preview address (all@<your domain>), saved profiles, plan and free
      // preview credits, and recent runs. serverTime is the API server's clock.
      async getBootstrap() {
        const { data, serverDate } = await request("GET", "/extensions/v1/device-previews/bootstrap");
        const bootstrap = data || {};
        return {
          account: bootstrap.account || null,
          defaultAddress: bootstrap.defaultAddress || "",
          fullDomain: logic.domainFromAddress(bootstrap.defaultAddress),
          defaultLocalPart: bootstrap.defaultProfileLocalPart || logic.DEFAULT_LOCAL_PART,
          profiles: (bootstrap.profiles || []).map((profile) => ({
            localPart: profile.localPart,
            displayName: profile.name || profile.localPart,
            targetCount: Number(profile.targetCount) || null,
            isDefault: Boolean(profile.isDefault),
          })),
          targetCount: Number(bootstrap.targetCount) || null,
          plan: bootstrap.plan || null,
          recentRuns: (bootstrap.recentRuns || []).map((run) => logic.normalizeRun(run)),
          serverTime: bootstrap.lastSyncedAt || serverDate || null,
        };
      },

      async listRecentRuns({ since, localPart, limit }) {
        const { data } = await request("GET", "/extensions/v1/device-previews/recent", {
          query: { since, localPart, limit: limit || 20 },
        });
        return ((data && data.runs) || []).map((run) => logic.normalizeRun(run));
      },

      // Holds on the server until a run sent to the address exists or the timeout passes.
      async waitForRuns({ since, localPart, timeoutMillis }) {
        const timeout = Math.max(1000, Math.min(timeoutMillis || 15000, 25000));
        const { data } = await request("GET", "/extensions/v1/device-previews/wait", {
          query: { since, localPart, limit: 20, timeoutMillis: timeout, pollIntervalMillis: 1000 },
          timeoutMs: timeout + 15000,
        });
        return ((data && data.runs) || []).map((run) => logic.normalizeRun(run));
      },

      async getRun(runId) {
        const { data } = await request(
          "GET",
          `/extensions/v1/device-previews/runs/${encodeURIComponent(runId)}`,
        );
        // The top-level counts cover rendered clients only, not extra inbox-list captures.
        return logic.normalizeRun(data && data.run, {
          targetCount: data && data.targetCount,
          screenshotCount: data && data.screenshotCount,
        });
      },

      // Use the extension credential only on the API request. The image URLs are short-lived.
      async getImages(runId) {
        const { data } = await request("GET",
          `/extensions/v1/device-previews/runs/${encodeURIComponent(runId)}`);
        const run = logic.normalizeRun(data.run);
        if (run?.runId !== runId) throw new Error("The preview is no longer available.");
        const targets = new Map((data.results?.targets || []).map(target => [target.id, target]));
        const images = (data.results?.screenshots || []).map((shot, index) => ({
          url: logic.captureUrl(shot.accessUrl),
          id: shot.screenshotId,
          title: logic.screenshotLabel(shot, targets.get(shot.targetId), index),
          primary: shot.isPrimary === true,
          deviceType: targets.get(shot.targetId)?.deviceType,
          width: shot.width,
          height: shot.height,
        })).filter(shot => shot.url);
        const thumbnail = run.thumbnailUrl || logic.captureUrl(data.primaryScreenshotUrl)
          || images.find(shot => shot.primary)?.url || images[0]?.url || null;
        return { subject: run.sourceSubject, images, thumbnail, status: logic.describeRun(run) };
      },

      // Revokes this browser's sign-in (an extension installation credential) on the server.
      // Answers 400 for an ordinary API key, which is never revoked this way.
      async signOut() {
        const { data } = await request("POST", "/extensions/v1/sign-out", { timeoutMs: 10000 });
        return data;
      },

      async createShareLink(runId, { label, expiresInDays } = {}) {
        const days = expiresInDays || 30;
        const { data } = await request(
          "POST",
          `/extensions/v1/device-previews/runs/${encodeURIComponent(runId)}/share-link`,
          {
            body: {
              label: label || "Chrome extension",
              expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
            },
          },
        );
        return data;
      },

      // Received test emails, including ones that could not start a preview and why. A sign-in
      // reads the extension endpoint (APIs from December 2026); null when the API is older.
      async listEmailSubmissions({ since, localPart, limit }) {
        const path =
          authType === "apiKey"
            ? "/emails/device-previews/email-submissions"
            : "/extensions/v1/device-previews/email-submissions";
        try {
          const { data } = await request("GET", path, { query: { since, localPart, limit: limit || 20 } });
          return Array.isArray(data) ? data : [];
        } catch (error) {
          if (error.status === 404) return null;
          throw error;
        }
      },
    };
  }

  return { createClient, createPublicClient, MailSlurpApiError };
});
