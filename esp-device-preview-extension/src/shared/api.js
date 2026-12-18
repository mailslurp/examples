// A small MailSlurp REST client for the device preview endpoints this extension uses.
// It runs in the extension service worker, and under Node for the tests and scripts/live-check.mjs.
// See https://www.mailslurp.com/docs/device-renders/ for the API these calls belong to.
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

  function createClient(options) {
    const apiKey = String((options && options.apiKey) || "").trim();
    const baseUrl = ((options && options.baseUrl) || logic.API_BASE_URL).replace(/\/+$/, "");
    const fetchImpl = (options && options.fetchImpl) || fetch;
    if (!apiKey) {
      throw new MailSlurpApiError(0, "Add your MailSlurp API key in the extension options first.");
    }

    async function request(method, path, query, body, timeoutMs) {
      const url = new URL(baseUrl + path);
      for (const [key, value] of Object.entries(query || {})) {
        if (value !== undefined && value !== null && value !== "") {
          url.searchParams.set(key, String(value));
        }
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs || 30000);
      let response;
      try {
        response = await fetchImpl(url.toString(), {
          method,
          headers: {
            "x-api-key": apiKey,
            Accept: "application/json",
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
        throw new MailSlurpApiError(response.status, logic.friendlyApiError(response.status, text));
      }
      return {
        data: text ? JSON.parse(text) : null,
        serverDate: response.headers.get("date"),
      };
    }

    return {
      // The account's render address domain and saved profiles. MailSlurp assigns the domain on
      // first use, the same as opening the render address page in the dashboard.
      async getPreviewSettings() {
        const { data, serverDate } = await request("PUT", "/emails/device-previews/email-domain");
        return {
          fullDomain: data && data.domain && data.domain.fullDomain,
          profiles: ((data && data.profiles) || [])
            .filter((profile) => profile.enabled)
            .map((profile) => ({
              localPart: profile.localPart,
              displayName: profile.displayName || profile.localPart,
              targetCount: (profile.targets || []).length || null,
            })),
          serverDate,
        };
      },

      async listEmailRuns({ since, localPart, limit }) {
        const { data } = await request("GET", "/emails/device-previews/email-runs", {
          since,
          localPart,
          limit: limit || 20,
        });
        return data || [];
      },

      // Holds on the server until a run sent to the address exists or the timeout passes.
      async waitForEmailRuns({ since, localPart, timeoutMillis }) {
        const timeout = Math.max(1000, Math.min(timeoutMillis || 20000, 25000));
        const { data } = await request(
          "GET",
          "/emails/device-previews/email-runs/wait",
          { since, localPart, limit: 20, timeoutMillis: timeout, pollIntervalMillis: 1000 },
          null,
          timeout + 15000,
        );
        return (data && data.runs) || [];
      },

      async listEmailSubmissions({ since, localPart, limit }) {
        const { data } = await request("GET", "/emails/device-previews/email-submissions", {
          since,
          localPart,
          limit: limit || 20,
        });
        return data || [];
      },

      async getRun(runId) {
        const { data } = await request("GET", `/emails/device-previews/${encodeURIComponent(runId)}`);
        return data;
      },

      // A public link to the screenshots that works without a MailSlurp login, until it expires.
      async createShareLink(runId, { label, expiresInDays } = {}) {
        const days = expiresInDays || 30;
        const { data } = await request(
          "POST",
          `/emails/device-previews/${encodeURIComponent(runId)}/share-links`,
          null,
          {
            label: label || "Chrome extension",
            expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
          },
        );
        return data;
      },
    };
  }

  return { createClient, MailSlurpApiError };
});
