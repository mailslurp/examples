const test = require("node:test");
const assert = require("node:assert/strict");
const logic = require("../src/shared/logic.js");

test("detectEsp recognises Mailchimp data-centre hosts and Klaviyo", () => {
  assert.equal(logic.detectEsp("https://us12.admin.mailchimp.com/email/editor?id=1"), "mailchimp");
  assert.equal(logic.detectEsp("https://admin.mailchimp.com/campaigns/"), "mailchimp");
  assert.equal(logic.detectEsp("https://www.klaviyo.com/email-editor/abc/edit"), "klaviyo");
  assert.equal(logic.detectEsp("https://mailchimp.com/help/"), null);
  assert.equal(logic.detectEsp("https://evil-admin.mailchimp.com.example.com/"), null);
  assert.equal(logic.detectEsp("not a url"), null);
});

test("isTestSendLabel matches each ESP's own test-send labels", () => {
  assert.equal(logic.isTestSendLabel("mailchimp", "Send test"), true);
  assert.equal(logic.isTestSendLabel("mailchimp", "  Send a Test Email "), true);
  assert.equal(logic.isTestSendLabel("mailchimp", "Send"), false);
  assert.equal(logic.isTestSendLabel("mailchimp", "Preview"), false);
  assert.equal(logic.isTestSendLabel("klaviyo", "Preview & test"), true);
  assert.equal(logic.isTestSendLabel("klaviyo", "Preview and test"), true);
  assert.equal(logic.isTestSendLabel("klaviyo", "Schedule or send"), false);
});

test("normalizeLocalPart accepts profiles, routes and pasted addresses", () => {
  assert.equal(logic.normalizeLocalPart(""), "all");
  assert.equal(logic.normalizeLocalPart(" Marketing "), "marketing");
  assert.equal(logic.normalizeLocalPart("qa@acme.emailondevice.com"), "qa");
  assert.equal(logic.normalizeLocalPart("all--il"), "all--il");
  assert.equal(logic.normalizeLocalPart("v1+wg+im+wc"), "v1+wg+im+wc");
  assert.throws(() => logic.normalizeLocalPart("bad name"), /letters, numbers/);
  assert.throws(() => logic.normalizeLocalPart("a..b"), /letters, numbers/);
  assert.throws(() => logic.normalizeLocalPart("-start"), /letters, numbers/);
});

test("buildPreviewAddress joins the address name and the account domain", () => {
  assert.equal(logic.buildPreviewAddress("all", "acme.emailondevice.com"), "all@acme.emailondevice.com");
  assert.equal(logic.buildPreviewAddress("QA", "Acme.EmailOnDevice.com"), "qa@acme.emailondevice.com");
  assert.throws(() => logic.buildPreviewAddress("all", undefined), /domain/);
});

test("mergeRecipients replaces by default and appends when asked", () => {
  const address = "all@acme.emailondevice.com";
  assert.equal(logic.mergeRecipients("me@example.com, you@example.com", address, false), address);
  assert.equal(
    logic.mergeRecipients("me@example.com,you@example.com", address, true),
    "me@example.com, you@example.com, all@acme.emailondevice.com",
  );
  assert.equal(logic.mergeRecipients(`me@example.com, ${address.toUpperCase()}`, address, true), `me@example.com, ${address}`);
  assert.equal(logic.mergeRecipients("", address, true), address);
});

test("selectNewRun ignores runs that existed before the click", () => {
  const runs = [
    { runId: "old", createdAt: "2026-12-18T01:00:00Z" },
    { runId: "new-1", createdAt: "2026-12-18T01:02:00Z" },
    { runId: "new-2", createdAt: "2026-12-18T01:03:00Z" },
  ];
  assert.equal(logic.selectNewRun(runs, ["old"]).runId, "new-2");
  assert.equal(logic.selectNewRun(runs, ["old", "new-1", "new-2"]), null);
  assert.equal(logic.selectNewRun([], []), null);
});

test("selectNewSubmission finds the newest unseen submission", () => {
  const submissions = [
    { id: "a", receivedAt: "2026-12-18T01:00:00Z", status: "RUN_CREATED" },
    { id: "b", receivedAt: "2026-12-18T01:05:00Z", status: "FAILED" },
  ];
  assert.equal(logic.selectNewSubmission(submissions, ["a"]).id, "b");
  assert.equal(logic.selectNewSubmission(submissions, ["a", "b"]), null);
});

test("watchSince prefers the API server clock and subtracts a margin", () => {
  const since = logic.watchSince("Fri, 18 Dec 2026 01:10:00 GMT", Date.parse("2030-01-01T00:00:00Z"));
  assert.equal(since, "2026-12-18T01:08:00.000Z");
  assert.equal(logic.watchSince(null, Date.parse("2026-12-18T01:10:00Z"), 0), "2026-12-18T01:10:00.000Z");
});

test("describeRun reports progress and completion", () => {
  assert.equal(logic.describeRun({ status: "AWAITING_ARRIVAL" }).done, false);
  const rendering = logic.describeRun({ status: "CAPTURING", targetCount: 16, screenshotCount: 5 });
  assert.equal(rendering.text, "Rendering: 5 of 16 screenshots ready");
  const ready = logic.describeRun({ status: "COMPLETE", targetCount: 3, screenshotCount: 3 });
  assert.deepEqual([ready.done, ready.state, ready.text], [true, "ready", "Ready: 3 of 3 screenshots"]);
  const failed = logic.describeRun({ status: "FAILED", latestError: "No credits left" });
  assert.deepEqual([failed.done, failed.text], [true, "Failed: No credits left"]);
});

test("describeSubmission surfaces a failed submission's reason", () => {
  assert.equal(logic.describeSubmission({ status: "PROCESSING" }).failed, false);
  const failed = logic.describeSubmission({ status: "FAILED", latestError: "Plan limit reached" });
  assert.deepEqual([failed.failed, failed.text], [true, "Plan limit reached"]);
});

test("friendlyApiError explains common API failures", () => {
  assert.match(logic.friendlyApiError(401, ""), /API key/);
  assert.match(logic.friendlyApiError(401, "", "installation"), /Sign in again/);
  assert.equal(logic.friendlyApiError(403, JSON.stringify({ message: "Upgrade to use device previews" })), "Upgrade to use device previews");
  assert.match(logic.friendlyApiError(503, "<html>"), /not responding/);
  assert.equal(logic.friendlyApiError(400, "{}"), "MailSlurp returned HTTP 400.");
});

test("the private viewer keeps the run ID in an encoded fragment", () => {
  assert.equal(logic.privateViewerPath("a/b?c#d"), "src/viewer/viewer.html#a%2Fb%3Fc%23d");
});

test("resultsUrl and maskApiKey", () => {
  assert.equal(logic.resultsUrl("abc-123"), "https://app.mailslurp.com/device-previews/abc-123");
  assert.equal(logic.maskApiKey("1234567890abcdef"), "****cdef");
  assert.equal(logic.maskApiKey(""), "");
});

test("credentialFrom prefers the sign-in over a pasted API key", () => {
  assert.equal(logic.credentialFrom({}), null);
  assert.deepEqual(logic.credentialFrom({ apiKey: " k " }), { type: "apiKey", key: "k" });
  assert.deepEqual(logic.credentialFrom({ apiKey: "k", installationKey: "bex_a_b" }), { type: "installation", key: "bex_a_b" });
});

test("describePlan shows free previews left, an upgrade line, or nothing", () => {
  const free = logic.describePlan({ state: "FREE_CREDITS_AVAILABLE", freeCreditsIncluded: 1, freeCreditsRemaining: 1 });
  assert.deepEqual([free.state, free.text], ["free", "1 free device preview left."]);
  assert.equal(
    logic.describePlan({ state: "FREE_CREDITS_AVAILABLE", freeCreditsIncluded: 3, freeCreditsRemaining: 2 }).text,
    "2 of 3 free device previews left.",
  );
  const used = logic.describePlan({
    state: "UPGRADE_REQUIRED",
    freeCreditsIncluded: 1,
    freeCreditsRemaining: 0,
    upgradeUrl: "https://app.mailslurp.com/account/billing",
  });
  assert.equal(used.state, "upgrade");
  assert.match(used.text, /used your free device previews/);
  assert.equal(used.upgradeUrl, "https://app.mailslurp.com/account/billing");
  const none = logic.describePlan({ state: "UPGRADE_REQUIRED", freeCreditsIncluded: null, upgradeUrl: "https://evil.example/" });
  assert.match(none.text, /not included in your plan/);
  assert.equal(none.upgradeUrl, logic.BILLING_URL);
  assert.deepEqual(logic.describePlan({ state: "ACTIVE" }), { state: "active", text: "", upgradeUrl: null });
  assert.equal(logic.describePlan(null).text, "");
  const monthly = { freeCreditsPeriod: "MONTHLY", freeCreditsResetAt: "2027-01-01T00:00:00Z" };
  assert.equal(
    logic.describePlan({ state: "FREE_CREDITS_AVAILABLE", freeCreditsIncluded: 1, freeCreditsRemaining: 1, ...monthly }).text,
    "1 free device preview left this month.",
  );
  assert.equal(
    logic.describePlan({ state: "UPGRADE_REQUIRED", freeCreditsIncluded: 1, freeCreditsRemaining: 0, ...monthly }).text,
    "You have used this month's free device previews. Upgrade to keep previewing.",
  );
  assert.equal(logic.describePlan({ state: "FEATURE_DISABLED" }).state, "disabled");
});

test("normalizeRun accepts extension API runs and device preview runs", () => {
  assert.deepEqual(logic.normalizeRun({ id: "r1", status: "ready", subject: "Hi", targetCount: 3, screenshotCount: 3 }), {
    runId: "r1",
    status: "COMPLETE",
    sourceSubject: "Hi",
    thumbnailUrl: null,
    createdAt: null,
    targetCount: 3,
    screenshotCount: 3,
    latestError: null,
  });
  assert.equal(logic.normalizeRun({ runId: "r2", status: "CAPTURING" }).status, "CAPTURING");
  assert.equal(logic.normalizeRun({ id: "r3", status: "blocked" }).status, "FAILED");
  assert.equal(logic.describeRun(logic.normalizeRun({ id: "r4", status: "rendering", targetCount: 17, screenshotCount: 5 })).text,
    "Rendering: 5 of 17 screenshots ready");
});

test("compareVersions orders dotted versions", () => {
  assert.ok(logic.compareVersions("0.2.0", "0.1.0") > 0);
  assert.equal(logic.compareVersions("0.2", "0.2.0"), 0);
  assert.ok(logic.compareVersions("0.9.9", "0.10.0") < 0);
});

test("pairingPageUrl only opens the MailSlurp app", () => {
  assert.equal(
    logic.pairingPageUrl({ pairingId: "pair_1", pairingUrl: "https://app.mailslurp.com/extensions/connect/?pairingId=pair_1&native=0" }),
    "https://app.mailslurp.com/extensions/connect/?pairingId=pair_1&native=0",
  );
  assert.equal(
    logic.pairingPageUrl({ pairingId: "pair_1", pairingUrl: "https://app.mailslurp.com.evil.example/x" }),
    "https://app.mailslurp.com/extensions/connect/?pairingId=pair_1&native=0",
  );
  assert.equal(logic.isAppUrl("http://app.mailslurp.com/"), false);
  assert.equal(logic.isAppUrl(logic.SIGNUP_URL), true);
});

test("the sign-up link carries the device preview onboarding request", () => {
  const url = new URL(logic.SIGNUP_URL);
  assert.equal(url.searchParams.get("onboardingRequest"), "devicePreview");
  assert.equal(url.searchParams.get("source"), "chrome-extension");
});

test("profileOptions lists all devices first, then saved profiles, and keeps an unknown saved name", () => {
  const profiles = [
    { localPart: "all", displayName: "All targets", targetCount: 17 },
    { localPart: "marketing", displayName: "Marketing", targetCount: 5 },
    { localPart: "dark", displayName: "Dark mode", targetCount: null },
  ];
  assert.deepEqual(logic.profileOptions(profiles, "all", 17), [
    { localPart: "all", label: "All devices (17)" },
    { localPart: "marketing", label: "Marketing (5)" },
    { localPart: "dark", label: "Dark mode" },
  ]);
  assert.deepEqual(logic.profileOptions([], "qa-team", 12), [
    { localPart: "all", label: "All devices (12)" },
    { localPart: "qa-team", label: "qa-team" },
  ]);
  assert.deepEqual(logic.profileOptions(undefined, "", null), [{ localPart: "all", label: "All devices" }]);
});

test("domainFromAddress and platformLabel", () => {
  assert.equal(logic.domainFromAddress("all@Acme.EmailOnDevice.com"), "acme.emailondevice.com");
  assert.equal(logic.domainFromAddress(""), "");
  assert.equal(logic.platformLabel("mac"), "macOS");
  assert.equal(logic.platformLabel("other"), "unknown");
});

test("preview images use only HTTPS service or signed storage URLs", () => {
  for (const url of ["javascript:void(0)", "data:text/html,no", "https://mailslurp.com.invalid/", "http://api.mailslurp.com/test", "https://user@api.mailslurp.com/", "https://badexample.com/"]) {
    assert.equal(logic.captureUrl(url), null);
  }
  const first = "https://api.mailslurp.com/preview";
  const second = "https://example.s3.us-west-2.amazonaws.com/example.png";
  assert.equal(logic.normalizeRun({ thumbnail: { accessUrl: first }, thumbnailUrl: second }).thumbnailUrl, first);
  assert.equal(logic.normalizeRun({ thumbnailUrl: second }).thumbnailUrl, second);
});

test("signup only carries a local approval path and a safely encoded pairing ID", () => {
  const url = new URL(logic.signupPageUrl("pair_a&returnTo=https://invalid.example/"));
  assert.equal(url.origin + url.pathname, "https://app.mailslurp.com/sign-up/");
  const approval = new URL(url.searchParams.get("returnTo"), url.origin);
  assert.equal(approval.origin + approval.pathname, "https://app.mailslurp.com/extensions/connect/");
  assert.deepEqual([...approval.searchParams.keys()], ["pairingId", "native"]);
  assert.equal(approval.searchParams.get("native"), "0");
});

test("gallery captions use the actual target and distinguish variants, dark mode and fallback titles", () => {
  const label = logic.screenshotLabel;
  assert.equal(label({title: "Opened Email"}, { clientProfile: "ios_mail_physical_device_dark" }, 0), "Apple Mail · iPhone · Dark mode");
  assert.equal(label({variant: "inbox_list"}, { clientProfile: "ipados_mail_physical_device" }, 0), "Apple Mail · iPad · Inbox list");
  assert.equal(label({title: "Opened Email"}, {clientProfile: "future_client", colorScheme: "DARK"}, 1), "future client · Dark mode");
  assert.equal(label({title: "Outlook"}, null, 1), "Outlook");
  assert.equal(label({}, null, 2), "Screenshot 3");
});
