// Builds dist/esp-device-preview-extension-<version>.zip for the Chrome Web Store.
// It checks that every file the manifest names exists, copies only the runtime files and zips them.
// Needs the `zip` command (preinstalled on macOS and most Linux distributions).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const runtimeEntries = ["manifest.json", "src", "icons/icon-16.png", "icons/icon-32.png", "icons/icon-48.png", "icons/icon-128.png"];

function fail(message) {
  console.error(`build: ${message}`);
  process.exit(1);
}

// Every path the manifest references.
const referenced = new Set([
  ...Object.values(manifest.icons || {}),
  ...Object.values((manifest.action && manifest.action.default_icon) || {}),
  manifest.action && manifest.action.default_popup,
  manifest.options_ui && manifest.options_ui.page,
  manifest.background && manifest.background.service_worker,
  ...(manifest.content_scripts || []).flatMap((script) => [...(script.js || []), ...(script.css || [])]),
  ...(manifest.web_accessible_resources || []).flatMap((entry) => entry.resources || []),
]);
for (const path of referenced) {
  if (path && !existsSync(join(root, path))) fail(`manifest references a missing file: ${path}`);
}
if (!/^\d+(\.\d+){0,3}$/.test(manifest.version)) fail(`invalid version ${manifest.version}`);
if ((manifest.description || "").length > 132) fail("description is longer than 132 characters");
if ((manifest.name || "").length > 75) fail("name is longer than 75 characters");

// Scripts loaded with importScripts or <script src> must also exist.
function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}
for (const file of filesUnder(join(root, "src"))) {
  const text = readFileSync(file, "utf8");
  const refs = [
    ...text.matchAll(/importScripts\(([^)]*)\)/g),
    ...text.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g),
  ].flatMap((match) => match[1].split(",").map((part) => part.trim().replace(/^["']|["']$/g, "")));
  for (const ref of refs) {
    if (!ref || /^https?:/.test(ref)) continue;
    const target = join(file, "..", ref);
    if (!existsSync(target)) fail(`${relative(root, file)} loads a missing file: ${ref}`);
  }
  // chrome.scripting.executeScript({ files: [...] }) paths are relative to the extension root.
  const injected = [...text.matchAll(/files:\s*\[([^\]]*)\]/g)].flatMap((match) =>
    match[1].split(",").map((part) => part.trim().replace(/^["']|["']$/g, "")),
  );
  for (const ref of injected) {
    if (ref && !existsSync(join(root, ref))) fail(`${relative(root, file)} injects a missing file: ${ref}`);
  }
}

// Every permission must be one the README and store listing explain.
const expectedPermissions = ["activeTab", "scripting", "storage"];
const permissions = [...(manifest.permissions || [])].sort();
if (JSON.stringify(permissions) !== JSON.stringify(expectedPermissions)) {
  fail(`unexpected permissions ${permissions.join(", ")}; update the README and store listing first`);
}
const hosts = manifest.host_permissions || [];
if (hosts.length !== 1 || hosts[0] !== "https://api.mailslurp.com/*") {
  fail(`unexpected host permissions ${hosts.join(", ")}`);
}

const dist = join(root, "dist");
const stage = join(dist, "package");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
for (const entry of runtimeEntries) {
  cpSync(join(root, entry), join(stage, entry), { recursive: true });
}

const zipName = `esp-device-preview-extension-${manifest.version}.zip`;
const zipPath = join(dist, zipName);
rmSync(zipPath, { force: true });
execFileSync("zip", ["-r", "-X", "-q", zipPath, "."], { cwd: stage, stdio: "inherit" });
const files = filesUnder(stage).map((file) => relative(stage, file)).sort();
console.log(`Built dist/${zipName} (${statSync(zipPath).size} bytes, ${files.length} files)`);
for (const file of files) console.log(`  ${file}`);
