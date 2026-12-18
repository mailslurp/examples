// Calls the real MailSlurp API with the same client the extension uses.
//
//   MAILSLURP_API_KEY=... npm run live-check              # preview address and recent runs
//   MAILSLURP_API_KEY=... npm run live-check -- --watch   # wait for the next test email, follow it
//
// LOCAL_PART chooses the address name (default "all"). The API key is never printed.
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const logic = require("../src/shared/logic.js");
const { createClient } = require("../src/shared/api.js");

const apiKey = process.env.MAILSLURP_API_KEY;
if (!apiKey) {
  console.error("Set MAILSLURP_API_KEY first.");
  process.exit(3);
}
const localPart = logic.normalizeLocalPart(process.env.LOCAL_PART || "all");
const watch = process.argv.includes("--watch");
const client = createClient({ apiKey });

const settings = await client.getPreviewSettings();
const address = logic.buildPreviewAddress(localPart, settings.fullDomain);
console.log(`Preview address: ${address}`);
console.log(`Saved profiles: ${settings.profiles.length}`);

const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
const recent = await client.listEmailRuns({ since: weekAgo, localPart, limit: 5 });
console.log(`Runs sent to ${localPart}@ in the last 7 days: ${recent.length}`);
for (const run of recent) {
  console.log(`  ${run.createdAt}  ${run.runId}  ${run.status}  ${run.sourceSubject || ""}`);
}

if (watch) {
  const since = logic.watchSince(settings.serverDate, Date.now());
  const knownRunIds = (await client.listEmailRuns({ since, localPart, limit: 50 })).map((run) => run.runId);
  const knownSubmissionIds = (await client.listEmailSubmissions({ since, localPart, limit: 50 })).map((s) => s.id);
  console.log(`Waiting up to 10 minutes for a new test email to ${address} ...`);
  const deadline = Date.now() + 10 * 60 * 1000;
  let run = null;
  while (!run && Date.now() < deadline) {
    run = logic.selectNewRun(await client.waitForEmailRuns({ since, localPart, timeoutMillis: 20000 }), knownRunIds);
    if (!run) {
      const submission = logic.selectNewSubmission(
        await client.listEmailSubmissions({ since, localPart, limit: 20 }),
        knownSubmissionIds,
      );
      if (submission) console.log(`  submission ${submission.id}: ${logic.describeSubmission(submission).text}`);
    }
  }
  if (!run) {
    console.log("No new run arrived.");
    process.exit(2);
  }
  console.log(`New run ${run.runId} for "${run.sourceSubject || ""}"`);
  console.log(`Results: ${logic.resultsUrl(run.runId)}`);
  let current = run;
  while (!logic.describeRun(current).done && Date.now() < deadline) {
    console.log(`  ${logic.describeRun(current).text}`);
    await new Promise((resolve) => setTimeout(resolve, 10000));
    current = await client.getRun(run.runId);
  }
  console.log(`  ${logic.describeRun(current).text}`);
}
