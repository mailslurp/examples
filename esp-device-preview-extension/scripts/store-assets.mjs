// Captures the Chrome Web Store images from the real extension running against stand-in pages
// and the mocked MailSlurp API (the same harness as the end-to-end tests): four 1280x800
// screenshots and the 440x280 small promo tile, written to store/. No account, no email.
//
//   npm run store-assets
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADDRESS, INSTALLATION_KEY, launch, root } from "../test/e2e/harness.mjs";

const out = (name) => join(root, "store", name);
const harness = await launch({ viewport: { width: 1280, height: 800 } });
const { context, api, worker } = harness;

async function capturePopup(popup) {
  const height = await popup.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  const png = await popup.screenshot({ clip: { x: 0, y: 0, width: 360, height } });
  return `data:image/png;base64,${png.toString("base64")}`;
}

// Shows the popup where Chrome draws it: under the toolbar button, at the top right of the page.
async function overlayPopup(page, dataUrl) {
  await page.evaluate(async (src) => {
    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    Object.assign(image.style, {
      position: "fixed",
      top: "8px",
      right: "16px",
      width: "360px",
      border: "1px solid #cbd5e1",
      borderRadius: "8px",
      boxShadow: "0 12px 32px rgba(15, 23, 42, 0.22)",
      background: "#fff",
      zIndex: "2147483647",
    });
    document.body.appendChild(image);
    await image.decode();
  }, dataUrl);
}

// Chrome draws the popup over the top right of the page, so move the field it filled into view.
async function layoutForPopup(page, css) {
  await page.addStyleTag({ content: css });
}

async function insertWithPopup(page, urlPattern) {
  const popup = await harness.openPopup(urlPattern);
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await popup.getByText("[Test] Shipping dates").waitFor();
  await popup.click("#insert");
  await popup.locator("#insert-status").getByText(/Added your preview address/).waitFor();
  await popup.locator("#watch-text").waitFor();
  const dataUrl = await capturePopup(popup);
  await worker.evaluate(() => chrome.storage.session.remove("watch"));
  await popup.close();
  await page.bringToFront();
  await overlayPopup(page, dataUrl);
}

try {
  await context.route("https://us12.admin.mailchimp.com/store/**", (route) =>
    route.fulfill({ contentType: "text/html", body: readFileSync(join(root, "store/source/campaign-editor.html"), "utf8") }),
  );
  // Signed in, results stay in the editor for the screenshots.
  await worker.evaluate(
    (key) => chrome.storage.local.set({ installationKey: key, openResults: false }),
    INSTALLATION_KEY,
  );
  for (const page of context.pages()) if (page.url().includes("options.html")) await page.close();

  // 1. The editor button fills the platform's own test dialog.
  api.sent = false;
  const editor = await context.newPage();
  await editor.goto("https://us12.admin.mailchimp.com/store/editor");
  await editor.locator('[data-msdp-own="header"] button').click();
  await editor.waitForFunction((address) => document.querySelector('input[name="sendToEmails"]')?.value === address, ADDRESS);
  await editor.getByText("1 free device preview left.").waitFor();
  await editor.waitForTimeout(600);
  await editor.screenshot({ path: out("screenshot-1-editor-button.png") });

  // 3. The test is sent; the panel follows the preview until the screenshots are ready.
  api.runId = "run-store";
  api.runStatus = "rendering";
  await editor.locator('[role="dialog"] button[type="submit"]').click();
  api.sent = true;
  await editor.getByText("Your preview has started.").waitFor({ timeout: 30000 });
  api.runStatus = "ready";
  await editor.getByText("Ready: 17 of 17 screenshots").waitFor({ timeout: 30000 });
  await editor.screenshot({ path: out("screenshot-3-results-ready.png") });
  await editor.close();

  // 2. Gmail-style compose: the popup puts the address in To.
  const gmail = await context.newPage();
  await gmail.goto("https://mail.google.com/mail/u/0/#inbox?compose=new");
  await layoutForPopup(gmail, ".compose { right: 420px !important; }");
  await insertWithPopup(gmail, "https://mail.google.com/*");
  await gmail.screenshot({ path: out("screenshot-2-any-page-insert.png") });
  await gmail.close();

  // 4. Any email platform's test-send field.
  const esp = await context.newPage();
  await esp.goto("https://app.example-esp.test/campaigns/42/edit");
  await layoutForPopup(esp, 'main { grid-template-columns: 420px 1fr 380px !important; } [role="dialog"] { grid-column: 1; grid-row: 1; } .canvas { grid-column: 2; grid-row: 1; }');
  await insertWithPopup(esp, "https://app.example-esp.test/*");
  await esp.screenshot({ path: out("screenshot-4-test-send-field.png") });
  await esp.close();

  // Small promo tile, 440 x 280.
  const icon = readFileSync(join(root, "icons/icon-128.png")).toString("base64");
  const tile = await context.newPage();
  await tile.setViewportSize({ width: 440, height: 280 });
  await tile.setContent(`<!doctype html><html><body style="margin:0">
    <div style="box-sizing:border-box;width:440px;height:280px;padding:36px 36px;background:#ffffff;
      font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;
      display:flex;flex-direction:column;justify-content:center;gap:18px">
      <img src="data:image/png;base64,${icon}" width="72" height="72" alt="">
      <div style="font-size:30px;font-weight:700;line-height:1.15">MailSlurp Email Preview</div>
      <div style="font-size:18px;line-height:1.35;color:#334155">Real device screenshots of your email, from any email platform.</div>
    </div></body></html>`);
  await tile.screenshot({ path: out("promo-small-440x280.png") });
  await tile.close();

  console.log("Wrote store/screenshot-1..4 (1280x800) and store/promo-small-440x280.png");
} finally {
  await harness.close();
}
