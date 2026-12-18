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

// The popup drawn at 1.5x with CSS zoom, so its text stays sharp in a 1280x800 image.
const POPUP_ZOOM = 1.5;
async function capturePopup(popup) {
  await popup.evaluate((zoom) => {
    document.body.style.zoom = String(zoom);
  }, POPUP_ZOOM);
  await popup.setViewportSize({ width: Math.ceil(360 * POPUP_ZOOM), height: 1000 });
  // Chrome reports the zoomed size, so this is already in screenshot pixels.
  const height = await popup.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  if (height > 760) throw new Error(`the popup is ${height}px tall and would not fit a 1280x800 image`);
  const png = await popup.screenshot({ clip: { x: 0, y: 0, width: Math.ceil(360 * POPUP_ZOOM), height } });
  return `data:image/png;base64,${png.toString("base64")}`;
}

// A store image: one line of text on the left, the real popup on the right.
async function popupImage(dataUrl, title, line, file) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <div style="box-sizing:border-box;width:1280px;height:800px;padding:0 72px;background:#f8fafc;display:flex;
      align-items:center;gap:72px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
      <div style="flex:1">
        <div style="font-size:40px;font-weight:700;line-height:1.15">${title}</div>
        <div style="margin-top:18px;font-size:22px;line-height:1.45;color:#475569">${line}</div>
      </div>
      <img src="${dataUrl}" alt="" style="width:${Math.ceil(360 * POPUP_ZOOM)}px;border:1px solid #cbd5e1;border-radius:12px;
        box-shadow:0 18px 40px rgba(15,23,42,0.16);background:#fff">
    </div></body></html>`);
  await page.locator("img").evaluate((image) => image.decode());
  await page.screenshot({ path: out(file) });
  await page.close();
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

  // 2. The popup: choose devices, send to the address, and it waits for the email.
  api.sent = false;
  api.history = [];
  let popup = await harness.openPopup();
  await popup.locator("#address").getByText(ADDRESS).waitFor();
  await harness.captureClipboard(popup);
  await popup.click("#copy-address");
  await popup.locator("#watch-text").getByText("Waiting for your email").waitFor();
  await popup.locator("#copy-address").evaluate((button) => button.classList.remove("done"));
  await popupImage(
    await capturePopup(popup),
    "Send your email to your preview address",
    "Use the test send in your email platform, Gmail or Outlook. MailSlurp captures it on real phones and email apps.",
    "screenshot-2-popup-steps.png",
  );
  await worker.evaluate(() => chrome.storage.session.remove("watch"));
  await popup.close();

  // 4. Recent previews, ready to open or share.
  api.sent = true;
  api.runId = "run-store";
  api.runStatus = "ready";
  api.history = [
    { id: "run-store-2", subject: "[Test] November newsletter", minutesAgo: 95, status: "ready" },
    { id: "run-store-3", subject: "[Test] Welcome series, email 2", minutesAgo: 26 * 60, status: "ready" },
  ];
  popup = await harness.openPopup();
  await popup.locator('#runs-body tr[data-run-id="run-store-3"]').waitFor();
  await popupImage(
    await capturePopup(popup),
    "Open or share every preview",
    "Your recent previews stay in the toolbar. Share a link with your team, no MailSlurp login needed.",
    "screenshot-4-recent-previews.png",
  );
  await popup.close();
  api.history = [];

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
