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
  assert.equal(logic.friendlyApiError(403, JSON.stringify({ message: "Upgrade to use device previews" })), "Upgrade to use device previews");
  assert.match(logic.friendlyApiError(503, "<html>"), /not responding/);
  assert.equal(logic.friendlyApiError(400, "{}"), "MailSlurp returned HTTP 400.");
});

test("resultsUrl and maskApiKey", () => {
  assert.equal(logic.resultsUrl("abc-123"), "https://app.mailslurp.com/device-previews/abc-123");
  assert.equal(logic.maskApiKey("1234567890abcdef"), "****cdef");
  assert.equal(logic.maskApiKey(""), "");
});
