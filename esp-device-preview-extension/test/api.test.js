const test = require("node:test");
const assert = require("node:assert/strict");
const { createClient, createPublicClient, MailSlurpApiError } = require("../src/shared/api.js");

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

const BOOTSTRAP = {
  account: { id: "u1", email: "qa@example.com" },
  defaultAddress: "all@acme.emailondevice.com",
  defaultProfileLocalPart: "all",
  profiles: [
    { id: "all", name: "All targets", localPart: "all", isDefault: true, targetCount: 17 },
    { id: "p1", name: "Marketing", localPart: "marketing", isDefault: false, targetCount: 5 },
  ],
  targetCount: 17,
  plan: { state: "FREE_CREDITS_AVAILABLE", freeCreditsIncluded: 1, freeCreditsUsed: 0, freeCreditsRemaining: 1 },
  recentRuns: [{ id: "r0", status: "ready", subject: "Old", createdAt: "2026-12-17T01:00:00Z", targetCount: 3, screenshotCount: 3 }],
  lastSyncedAt: "2026-12-18T01:10:00.123Z",
};

test("createClient requires a credential", () => {
  assert.throws(() => createClient({ apiKey: " " }), MailSlurpApiError);
});

test("getBootstrap reads the address, profiles, plan and server time from the extension API", async () => {
  const { impl, calls } = fakeFetch({
    "GET /extensions/v1/device-previews/bootstrap": () => ({ body: BOOTSTRAP }),
  });
  const client = createClient({ apiKey: "bex_abc_secret", authType: "installation", fetchImpl: impl });
  const data = await client.getBootstrap();
  assert.equal(data.fullDomain, "acme.emailondevice.com");
  assert.equal(data.account.email, "qa@example.com");
  assert.deepEqual(data.profiles[1], { localPart: "marketing", displayName: "Marketing", targetCount: 5, isDefault: false });
  assert.equal(data.plan.state, "FREE_CREDITS_AVAILABLE");
  assert.equal(data.serverTime, "2026-12-18T01:10:00.123Z");
  assert.deepEqual(data.recentRuns[0].runId, "r0");
  assert.equal(data.recentRuns[0].status, "COMPLETE");
  assert.equal(calls[0].init.headers["x-api-key"], "bex_abc_secret");
  assert.equal(calls[0].init.credentials, "omit");
});

test("waitForRuns passes the filter, caps the server wait and normalizes runs", async () => {
  const { impl, calls } = fakeFetch({
    "GET /extensions/v1/device-previews/wait": () => ({
      body: { runs: [{ id: "r1", status: "rendering", subject: "Hi", targetCount: 17, screenshotCount: 4 }] },
    }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  const runs = await client.waitForRuns({ since: "2026-12-18T01:08:00.000Z", localPart: "all", timeoutMillis: 90000 });
  assert.deepEqual(runs, [
    {
      runId: "r1",
      status: "CAPTURING",
      sourceSubject: "Hi",
      thumbnailUrl: null,
      createdAt: null,
      targetCount: 17,
      screenshotCount: 4,
      latestError: null,
    },
  ]);
  const params = calls[0].url.searchParams;
  assert.equal(params.get("since"), "2026-12-18T01:08:00.000Z");
  assert.equal(params.get("localPart"), "all");
  assert.equal(params.get("timeoutMillis"), "25000");
});

test("listRecentRuns and getRun use the extension endpoints; getRun uses the rendered-client counts", async () => {
  const { impl, calls } = fakeFetch({
    "GET /extensions/v1/device-previews/recent": () => ({ body: { runs: [{ id: "r1", status: "waiting" }] } }),
    "GET /extensions/v1/device-previews/runs/run%2F1": () => ({
      body: { run: { id: "run/1", status: "ready", screenshotCount: 19, targetCount: 17 }, targetCount: 17, screenshotCount: 17 },
    }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  assert.equal((await client.listRecentRuns({ since: "x", localPart: "qa", limit: 5 }))[0].status, "AWAITING_ARRIVAL");
  assert.equal(calls[0].url.searchParams.get("limit"), "5");
  const run = await client.getRun("run/1");
  assert.deepEqual([run.runId, run.status, run.screenshotCount, run.targetCount], ["run/1", "COMPLETE", 17, 17]);
});

test("createShareLink posts a label and an expiry about 30 days out", async () => {
  const { impl, calls } = fakeFetch({
    "POST /extensions/v1/device-previews/runs/r1/share-link": () => ({
      body: { shareUrl: "https://api.mailslurp.com/emails/device-previews/share/t/preview" },
    }),
  });
  const client = createClient({ apiKey: "k", fetchImpl: impl });
  const link = await client.createShareLink("r1", {});
  assert.match(link.shareUrl, /share/);
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.label, "Chrome extension");
  const days = (Date.parse(body.expiresAt) - Date.now()) / 86400000;
  assert.ok(days > 29.9 && days < 30.1);
});

test("submissions: an API key reads the device preview endpoint, a sign-in the extension endpoint", async () => {
  const { impl, calls } = fakeFetch({
    "GET /emails/device-previews/email-submissions": () => ({ body: [{ id: "s1" }] }),
    "GET /extensions/v1/device-previews/email-submissions": () => ({ body: [{ id: "s2", status: "FAILED" }] }),
  });
  const keyClient = createClient({ apiKey: "k", authType: "apiKey", fetchImpl: impl });
  assert.deepEqual(await keyClient.listEmailSubmissions({ since: "x", localPart: "all" }), [{ id: "s1" }]);
  const signedIn = createClient({ apiKey: "bex_x_y", authType: "installation", fetchImpl: impl });
  assert.deepEqual(await signedIn.listEmailSubmissions({ since: "x", localPart: "all" }), [{ id: "s2", status: "FAILED" }]);
  assert.equal(calls[1].url.searchParams.get("localPart"), "all");
  assert.equal(calls[1].init.headers["x-api-key"], "bex_x_y");
});

test("submissions: an API without the extension endpoint gives null, other errors throw", async () => {
  const older = fakeFetch({
    "GET /extensions/v1/device-previews/email-submissions": () => ({ status: 404, body: { message: "Not found" } }),
  });
  const signedIn = createClient({ apiKey: "bex_x_y", authType: "installation", fetchImpl: older.impl });
  assert.equal(await signedIn.listEmailSubmissions({ since: "x", localPart: "all" }), null);
  const failing = fakeFetch({
    "GET /extensions/v1/device-previews/email-submissions": () => ({ status: 500, body: "boom" }),
  });
  await assert.rejects(
    createClient({ apiKey: "bex_x_y", authType: "installation", fetchImpl: failing.impl }).listEmailSubmissions({}),
  );
});

test("signOut revokes the extension's own sign-in", async () => {
  const { impl, calls } = fakeFetch({
    "POST /extensions/v1/sign-out": () => ({ body: { id: "inst-1", deleted: true } }),
  });
  const client = createClient({ apiKey: "bex_x_y", authType: "installation", fetchImpl: impl });
  assert.deepEqual(await client.signOut(), { id: "inst-1", deleted: true });
  assert.equal(calls[0].init.headers["x-api-key"], "bex_x_y");
});

test("the pairing flow: start, status and a one-time exchange, with no credential", async () => {
  const { impl, calls } = fakeFetch({
    "POST /extensions/v1/pairings": (url, init) => ({
      body: {
        pairingId: "pair_1",
        pairingUrl: "https://app.mailslurp.com/extensions/connect/?pairingId=pair_1&native=0",
        verificationCode: "ABCD1234",
        expiresAt: "2026-12-18T01:20:00Z",
        echo: JSON.parse(init.body),
      },
    }),
    "GET /extensions/v1/pairings/pair_1/status": () => ({ body: { status: "approved", exchangeCode: "bec_1" } }),
    "POST /extensions/v1/pairings/exchange": (url, init) => ({
      body: { extensionKey: "bex_id_secret", approvedAt: "2026-12-18T01:11:00Z", echo: JSON.parse(init.body) },
    }),
  });
  const client = createPublicClient({ fetchImpl: impl });
  const start = await client.startPairing({ installId: "i1", browser: "Chrome", platform: "macOS", extensionVersion: "0.2.0" });
  assert.deepEqual(start.echo, { installId: "i1", browser: "Chrome", platform: "macOS", extensionVersion: "0.2.0" });
  assert.equal((await client.getPairingStatus("pair_1")).exchangeCode, "bec_1");
  const exchange = await client.exchangePairing("bec_1");
  assert.equal(exchange.extensionKey, "bex_id_secret");
  assert.deepEqual(exchange.echo, { exchangeCode: "bec_1" });
  for (const call of calls) assert.equal(call.init.headers["x-api-key"], undefined);
});

test("401s explain what to do for each kind of credential", async () => {
  const { impl } = fakeFetch({
    "GET /extensions/v1/me": () => ({ status: 401, body: { message: "Unauthorized" } }),
  });
  await assert.rejects(createClient({ apiKey: "bad", fetchImpl: impl }).getMe(), (error) => {
    assert.equal(error.status, 401);
    assert.match(error.message, /API key/);
    return true;
  });
  await assert.rejects(createClient({ apiKey: "bex_a_b", authType: "installation", fetchImpl: impl }).getMe(), (error) => {
    assert.match(error.message, /Sign in again/);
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
