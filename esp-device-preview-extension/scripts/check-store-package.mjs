// Exercise the actual Web Store ZIP after building it. No account or test send required.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const zip = join(root, "dist", pkg.name + "-" + pkg.version + ".zip");
const files = execFileSync("unzip", ["-Z1", zip], { encoding: "utf8" }).trim().split("\n");
for (const file of files) {
  assert.match(file, /^(manifest\.json|icons\/(icon-(16|32|48|128)\.png)?|src\/(?:[a-z-]+\/)*(?:[a-z-]+\.(?:html|js|css))?)$/, file);
  if (!file.endsWith("/")) {
    assert.deepEqual(execFileSync("unzip", ["-p", zip, file]), readFileSync(join(root, file)), file);
  }
}
const dir = mkdtempSync(join(tmpdir(), "ms-preview-store-"));
let browser;
try {
  execFileSync("unzip", ["-q", zip, "-d", dir]);
  const manifest = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
  assert.equal(manifest.version, pkg.version);
  const editors = ["https://*.admin.mailchimp.com/*", "https://www.klaviyo.com/*"];
  assert.deepEqual(manifest.content_scripts.flatMap(s => s.matches), editors);
  assert.deepEqual(manifest.web_accessible_resources.flatMap(s => s.matches), editors);
  assert.deepEqual(manifest.host_permissions, ["https://api.mailslurp.com/*"]);
  assert.deepEqual(manifest.permissions, ["storage"]);
  browser = await chromium.launchPersistentContext("", {
    channel: "chromium", headless: true,
    args: ["--disable-extensions-except=" + dir, "--load-extension=" + dir],
  });
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent("serviceworker", { timeout: 10000 });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("/" + manifest.action.default_popup, worker.url()).href);
  await page.getByRole("button", { name: "Sign in with MailSlurp" }).waitFor({ timeout: 10000 });
  assert.deepEqual(errors, []);
  console.log("Verified ZIP, permissions and sign-in screen", pkg.version,
    createHash("sha256").update(readFileSync(zip)).digest("hex"));
} finally {
  await browser?.close();
  rmSync(dir, { recursive: true, force: true });
}
