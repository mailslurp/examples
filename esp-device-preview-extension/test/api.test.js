const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient, MailSlurpApiError } = require("../src/shared/api.js");

function fakeFetch(routes) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url: new URL(url), init });
    const parsed = new URL(url);
    const key = `${init.method} ${parsed.pathname}`;
    const route = routes[key];
    if (!route) throw new Error(`unexpected ${key}`);
    const { status = 200, body = null, date = "Fri, 18 Dec 2026 01:10:00 GMT" } = route(parsed, init);
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get: (name) => (name.toLowerCase() === "date" ? date : null) },
      text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
    };
  };
  return { impl, calls };
}

test("createClient requires an API key", () => {
  assert.throws(() => createClient({ apiKey: " " }), MailSlurpApiError);
});

test("getPreviewSettings reads the account domain and enabled profiles", async () => {
  const { impl, calls } = fakeFetch({
    "PUT /emails/device-previews/email-domain": () => ({
      body: {
        domain: { fullDomain: "acme.emailondevice.com" },
        profiles: [
          { localPart: "marketing", displayName: "Marketing", enabled: true, targets: ["a", "b"] },
          { localPart: "old", displayName: null, enabled: false, targets: [] },
        ],
      },
    }),
  });
  const client = createClient({ apiKey: "test-key", fetchImpl: impl });
  const settings = await client.getPreviewSettings();
  assert.equal(settings.fullDomain, "acme.emailondevice.com");
  assert.deepEqual(settings.profiles, [{ localPart: "marketing", displayName: "Marketing", targetCount: 2 }]);
  assert.equal(settings.serverDate, "Fri, 18 Dec 2026 01:10:00 GMT");
  assert.equal(calls[0].init.headers["x-api-key"], "test-key");
  assert.equal(calls[0].init.credentials, "omit");
});

test("waitForEmailRuns passes the filter and caps the server wait", async () => {
  const { impl, calls } = fakeFetch({
    "GET /emails/device-previews/email-runs/wait": () => ({
      body: { timedOut: false, runs: [{ runId: "r1" }] },
    }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  const runs = await client.waitForEmailRuns({
    since: "2026-12-18T01:08:00.000Z",
    localPart: "all",
    timeoutMillis: 90000,
  });
  assert.deepEqual(runs, [{ runId: "r1" }]);
  const params = calls[0].url.searchParams;
  assert.equal(params.get("since"), "2026-12-18T01:08:00.000Z");
  assert.equal(params.get("localPart"), "all");
  assert.equal(params.get("timeoutMillis"), "25000");
});

test("listEmailRuns and listEmailSubmissions use the account email endpoints", async () => {
  const { impl, calls } = fakeFetch({
    "GET /emails/device-previews/email-runs": () => ({ body: [{ runId: "r1" }] }),
    "GET /emails/device-previews/email-submissions": () => ({ body: [{ id: "s1" }] }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  assert.deepEqual(await client.listEmailRuns({ since: "x", localPart: "qa" }), [{ runId: "r1" }]);
  assert.deepEqual(await client.listEmailSubmissions({ since: "x", localPart: "qa", limit: 5 }), [{ id: "s1" }]);
  assert.equal(calls[1].url.searchParams.get("limit"), "5");
});

test("createShareLink posts a label and an expiry about 30 days out", async () => {
  const { impl, calls } = fakeFetch({
    "POST /emails/device-previews/run%2F1/share-links": (url, init) => ({
      body: { shareUrl: "https://api.mailslurp.com/emails/device-previews/share/t/preview", echo: init.body },
    }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  const link = await client.createShareLink("run/1", {});
  assert.match(link.shareUrl, /share/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.label, "Chrome extension");
  const days = (Date.parse(body.expiresAt) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1);
});

test("API errors become readable messages with the status", async () => {
  const { impl } = fakeFetch({
    "GET /emails/device-previews/abc": () => ({ status: 401, body: { message: "Unauthorized" } }),
  });
  const client = createClient({ apiKey: "bad", fetchImpl: impl });
  await assert.rejects(client.getRun("abc"), (error) => {
    assert.equal(error.status, 401);
    assert.match(error.message, /API key/);
    return true;
  });
});

test("network failures do not leak the request", async () => {
  const client = createClient({
    apiKey: "secret-key",
    fetchImpl: async () => {
      throw new TypeError("Failed to fetch");
    },
  });
  await assert.rejects(client.getRun("abc"), (error) => {
    assert.equal(error.status, 0);
    assert.equal(error.message.includes("secret-key"), false);
    return true;
  });
});
