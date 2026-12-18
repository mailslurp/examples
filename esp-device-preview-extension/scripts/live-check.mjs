// Calls the real MailSlurp API with the same client the extension uses. It never prints a key.
//
//   MAILSLURP_API_KEY=... npm run live-check                  # address, plan and recent runs
//   MAILSLURP_API_KEY=... npm run live-check -- --watch       # wait for the next test email, follow it
//   MAILSLURP_API_KEY=... npm run live-check -- --pair        # the full "Sign in with MailSlurp" flow
//   MAILSLURP_API_KEY=... npm run live-check -- --pair --send-test
//
// --pair starts a pairing like the extension, approves it as the dashboard would (with the API key
// on /account/extension/pairings/{id}/approve), exchanges it for an installation credential, calls
// the extension endpoints with that credential, then revokes the installation again.
// --send-test sends ONE email from one of the account's inboxes to the preview address and follows
// the preview run through the extension endpoints. It uses a device preview (or a free credit).
// LOCAL_PART chooses the address name (default "all").
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const logic = require("../src/shared/logic.js");
const { createClient, createPublicClient } = require("../src/shared/api.js");
const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

const apiKey = process.env.MAILSLURP_API_KEY;
if (!apiKey) {
  console.error("Set MAILSLURP_API_KEY first.");
  process.exit(3);
}
const args = new Set(process.argv.slice(2));
const localPart = logic.normalizeLocalPart(process.env.LOCAL_PART || "all");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Account-side calls the dashboard makes; used here only to approve and revoke the test pairing
// and to send the one test email.
async function accountCall(method, path, { key = apiKey, body } = {}) {
  const response = await fetch(`${logic.API_BASE_URL}${path}`, {
    method,
    headers: { "x-api-key": key, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = null;
  }
  return { status: response.status, data };
}

function maskEmail(email) {
  const [name, domain] = String(email || "").split("@");
  return domain ? `${name.slice(0, 2)}***@${domain}` : "(none)";
}

async function summarize(client, label) {
  const bootstrap = await client.getBootstrap();
  const address = logic.buildPreviewAddress(localPart, bootstrap.fullDomain);
  const plan = logic.describePlan(bootstrap.plan);
  console.log(`[${label}] account ${maskEmail(bootstrap.account && bootstrap.account.email)}`);
  console.log(`[${label}] preview address ${address}`);
  console.log(`[${label}] profiles ${bootstrap.profiles.length}, default targets ${bootstrap.targetCount}`);
  console.log(`[${label}] plan ${bootstrap.plan && bootstrap.plan.state}: ${plan.text || "(nothing shown)"}`);
  return { bootstrap, address };
}

async function followNewRun(client, { since, knownRunIds, label }) {
  const deadline = Date.now() + 10 * 60 * 1000;
  let run = null;
  while (!run && Date.now() < deadline) {
    run = logic.selectNewRun(await client.waitForRuns({ since, localPart, timeoutMillis: 15000 }), knownRunIds);
  }
  if (!run) {
    console.log(`[${label}] no new run arrived within 10 minutes`);
    return null;
  }
  console.log(`[${label}] new run ${run.runId} "${run.sourceSubject}" -> ${logic.resultsUrl(run.runId)}`);
  let current = run;
  while (!logic.describeRun(current).done && Date.now() < deadline) {
    console.log(`[${label}]   ${logic.describeRun(current).text}`);
    await sleep(10000);
    current = await client.getRun(run.runId);
  }
  console.log(`[${label}]   ${logic.describeRun(current).text}`);
  return current;
}

// ---------- Default: the account as an API-key user sees it ----------

const config = await createPublicClient().getConfig();
const compatible = config.compatible !== false && logic.compareVersions(manifest.version, config.minimumSupportedVersion) >= 0;
console.log(
  `Extension config: compatible=${config.compatible}, minimum ${config.minimumSupportedVersion}, this version ${manifest.version} -> ${compatible ? "allowed" : "BLOCKED"}`,
);

const keyClient = createClient({ apiKey, authType: "apiKey" });
const { address } = await summarize(keyClient, "api key");
const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
const recent = await keyClient.listRecentRuns({ since: weekAgo, localPart, limit: 5 });
console.log(`[api key] runs sent to ${localPart}@ in the last 7 days: ${recent.length}`);
for (const run of recent) console.log(`  ${run.createdAt}  ${run.runId}  ${run.status}  ${run.sourceSubject}`);

if (args.has("--watch")) {
  const { serverTime } = await keyClient.getBootstrap();
  const since = logic.watchSince(serverTime, Date.now());
  const knownRunIds = (await keyClient.listRecentRuns({ since, localPart, limit: 50 })).map((run) => run.runId);
  console.log(`Waiting up to 10 minutes for a new test email to ${address} ...`);
  const run = await followNewRun(keyClient, { since, knownRunIds, label: "api key" });
  if (!run) process.exit(2);
}

// ---------- --pair: Sign in with MailSlurp, end to end ----------

if (args.has("--pair")) {
  const publicClient = createPublicClient();
  const start = await publicClient.startPairing({
    installId: `live-check-${randomUUID()}`,
    browser: "Chrome",
    platform: "live-check",
    extensionVersion: manifest.version,
  });
  console.log(`[pair] started ${start.pairingId.slice(0, 9)}..., code ${start.verificationCode}, expires ${start.expiresAt}`);
  console.log(`[pair] approval page ${logic.pairingPageUrl(start).replace(start.pairingId, "<pairingId>")}`);
  const pending = await publicClient.getPairingStatus(start.pairingId);
  console.log(`[pair] status before approval: ${pending.status}, exchange code present: ${Boolean(pending.exchangeCode)}`);

  const approval = await accountCall("POST", `/account/extension/pairings/${encodeURIComponent(start.pairingId)}/approve`);
  console.log(`[pair] dashboard approve with the API key: HTTP ${approval.status}, status ${approval.data && approval.data.status}`);
  if (approval.status !== 200) process.exit(4);

  const approved = await publicClient.getPairingStatus(start.pairingId);
  console.log(`[pair] status after approval: ${approved.status}, exchange code present: ${Boolean(approved.exchangeCode)}`);
  const exchange = await publicClient.exchangePairing(approved.exchangeCode);
  const installationKey = exchange.extensionKey;
  console.log(`[pair] exchanged: credential prefix ${installationKey.slice(0, 4)}, length ${installationKey.length}`);
  const reuse = await publicClient.exchangePairing(approved.exchangeCode).then(
    () => "accepted (unexpected)",
    (error) => `rejected HTTP ${error.status}`,
  );
  console.log(`[pair] second exchange of the same code: ${reuse}`);

  const installClient = createClient({ apiKey: installationKey, authType: "installation" });
  const me = await installClient.getMe();
  console.log(`[pair] /me installation ${me.installationId}, account ${maskEmail(me.account && me.account.email)}`);
  const signedIn = await summarize(installClient, "signed in");

  if (args.has("--send-test")) {
    const { serverTime } = await installClient.getBootstrap();
    const since = logic.watchSince(serverTime, Date.now());
    const knownRunIds = (await installClient.listRecentRuns({ since, localPart, limit: 50 })).map((run) => run.runId);
    const inboxes = await accountCall("GET", "/inboxes/paginated?size=1&sort=DESC");
    let inboxId = inboxes.data && inboxes.data.content && inboxes.data.content[0] && inboxes.data.content[0].id;
    if (!inboxId) {
      const created = await accountCall("POST", "/inboxes?name=Extension%20live%20check");
      inboxId = created.data && created.data.id;
    }
    const subject = `Extension live check ${new Date().toISOString().slice(0, 16)}`;
    const sent = await accountCall("POST", `/inboxes/${inboxId}`, {
      body: {
        to: [signedIn.address],
        subject,
        isHTML: true,
        body:
          '<!doctype html><html><body style="margin:0;background:#f4f4f5"><table role="presentation" width="100%"><tr><td align="center" style="padding:24px">' +
          '<table role="presentation" width="600" style="max-width:600px;background:#ffffff;font-family:Arial,sans-serif;color:#111827">' +
          '<tr><td style="padding:32px"><h1 style="margin:0 0 12px;font-size:24px">Your December update</h1>' +
          '<p style="margin:0 0 16px;font-size:16px;line-height:24px">A short test email sent by the extension live check to confirm that previews arrive.</p>' +
          '<a href="https://www.mailslurp.com/" style="display:inline-block;padding:12px 20px;background:#15803d;color:#ffffff;text-decoration:none;border-radius:6px">Read more</a>' +
          "</td></tr></table></td></tr></table></body></html>",
      },
    });
    console.log(`[send] sent one email from one of the account's inboxes to ${signedIn.address}: HTTP ${sent.status}`);
    if (sent.status >= 200 && sent.status < 300) {
      const run = await followNewRun(installClient, { since, knownRunIds, label: "signed in" });
      if (run) {
        const link = await installClient.createShareLink(run.runId, { label: "Extension live check", expiresInDays: 1 });
        console.log(`[signed in] share link created: ${Boolean(link && link.shareUrl)} (${link && link.shareUrl ? new URL(link.shareUrl).host : "none"})`);
        const after = await installClient.getBootstrap();
        console.log(`[signed in] plan after the run: ${after.plan && after.plan.state}: ${logic.describePlan(after.plan).text || "(nothing shown)"}`);
      }
    }
  }

  // Sign out. Try revoking with the installation credential itself first (what the extension's
  // Sign out would do), then fall back to the account key so the test installation never lingers.
  const installationId = me.installationId;
  const selfRevoke = await accountCall("DELETE", `/account/extension/installations/${installationId}`, { key: installationKey });
  console.log(`[revoke] with the installation credential: HTTP ${selfRevoke.status}`);
  if (selfRevoke.status !== 200) {
    const accountRevoke = await accountCall("DELETE", `/account/extension/installations/${installationId}`);
    console.log(`[revoke] with the account API key: HTTP ${accountRevoke.status}, deleted ${accountRevoke.data && accountRevoke.data.deleted}`);
  }
  const afterRevoke = await installClient.getMe().then(
    () => "still accepted",
    (error) => `rejected HTTP ${error.status}`,
  );
  console.log(`[revoke] installation credential afterwards: ${afterRevoke}`);
}
