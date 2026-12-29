import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

// Run the actual example statements with no network, account or SMTP server.
function run(name, mocks) {
  const source = readFileSync(new URL(name + ".mjs", import.meta.url), "utf8");
  const body = source.replace(/^import .*$/gm, "");
  return runInNewContext("(async () => {" + body + "})()", {
    crypto, AbortSignal, URL, URLSearchParams, console: { log() {} },
    process: { env: { MAILSLURP_API_KEY: "example" } }, ...mocks,
  });
}

function capture({ sdk = false, extra = {}, status = 200, result = {}, virtual = true } = {}) {
  let sent;
  const setup = { password: "example", credential: {
    id: "test", inboxId: "box", username: "mscap_test", host: "mailslurp.mx", port: 465, ...extra,
  }};
  const wait = args => {
    assert.equal(args.to, sent.to);
    assert.ok(args.since);
    assert.equal(args.subjectContains, sent.subject);
    return { id: "mail", inboxId: "box", to: [sent.to], subject: sent.subject, virtualSend: true, ...result };
  };
  const done = run("sandbox", {
    MailSlurp: class {
      createInboxWithOptions(opts) {
        assert.equal(opts.virtualInbox, true);
        return { id: "box", virtualInbox: virtual };
      }
      inboxController = sdk ? {
        getOrCreateSandboxSmtpAccess: () => setup, waitForCapturedEmail: wait,
      } : {};
      sentController = { getRawSentEmailJson: ({ emailId }) => {
        assert.equal(emailId, "mail");
        return { content: sent.text };
      }};
    },
    nodemailer: { createTransport(opts) {
      assert.equal(opts.auth.user, "mscap_test");
      assert.equal(opts.secure, true);
      return { verify() {}, sendMail(message) {
        assert.equal(sent, undefined);
        assert.match(message.to, /@example\.test$/);
        sent = message;
      }};
    }},
    fetch(url, opts) {
      const { origin, pathname, searchParams } = new URL(url);
      assert.equal(origin, "https://api.mailslurp.com");
      assert.equal(opts.redirect, "error");
      if (opts.method === "POST") {
        assert.equal(pathname, "/inboxes/box/smtp-capture-credentials/setup");
        return { ok: true, json: () => setup };
      }
      assert.equal(pathname, "/inboxes/box/sent/wait-for-captured");
      return { ok: status === 200, status, json: () => wait(Object.fromEntries(searchParams)) };
    },
  });
  return { done, sent: () => sent };
}
for (const sdk of [false, true]) test(sdk ? "SDK" : "HTTP fallback", () => capture({ sdk }).done);
for (const options of [{ virtual: false }, ...[
  { username: "ordinary" }, { host: "wrong.test" }, { port: 25 }, { inboxId: "other" },
].map(extra => ({ extra }))]) {
  test("refuse unsafe setup " + JSON.stringify(options), async () => {
    const flow = capture(options);
    await assert.rejects(flow.done, /Expected/);
    assert.equal(flow.sent(), undefined);
  });
}
for (const status of [408, 429]) test("surface HTTP " + status, () =>
  assert.rejects(capture({ status }).done, new RegExp(String(status))));
for (const result of [{ virtualSend: false }, { transport: "SANDBOX_LOCAL" }, { to: ["other"] }, { inboxId: "other" }]) {
  test("reject " + JSON.stringify(result), () => assert.rejects(capture({ result }).done, /Unexpected/));
}

function proof(link, subject = "Order QA-42") {
  return run("provider", {
    process: { env: { MAILSLURP_API_KEY: "sample", INBOX_ID: "box", SUBJECT_MARKER: "QA-42",
      EXPECTED_TEXT: "Receipt", EXPECTED_HOST: "shop.example" } },
    MailSlurp: class {
      waitController = { waitForLatestEmail: ({ inboxId, since }) => {
        assert.ok(since);
        return { id: "mail", inboxId, subject, body: "Receipt" };
      }};
      emailController = { getEmailLinks: () => ({ links: ["mailto:help@example.test", link] }) };
    },
  });
}
test("verify inbound proof", () => proof("https://shop.example/order"));
test("reject other proof", () => assert.rejects(proof("https://shop.example/", "wrong"), /subject/));
for (const link of ["http://shop.example", "https://shop.example.invalid", "https://shop.example@other.example"]) {
  test("reject link " + link, () => assert.rejects(proof(link), /HTTPS/));
}
