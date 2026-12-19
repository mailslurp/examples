// Captures the Chrome Web Store images from the real extension running against stand-in pages
// and the mocked MailSlurp API (the same harness as the end-to-end tests): five 1280x800
// screenshots and the 440x280 small promo tile, written to store/. No account, no email.
//
//   npm run store-assets
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADDRESS, INSTALLATION_KEY, launch, root } from "../test/e2e/harness.mjs";

const out = (name) => join(root, "store", name);
// The Landing wordmark, Device Previews hero and two real renders of the sample reset email.
const sourceImage = (file) => {
  const mime = file.endsWith(".svg") ? "image/svg+xml" : "image/png";
  return "data:" + mime + ";base64," + readFileSync(out("source/" + file)).toString("base64");
};
const wordmark = sourceImage("wordmark.svg");
const devices = sourceImage("devices.png");
const harness = await launch({ viewport: { width: 1280, height: 800 } });
const { context, api, worker } = harness;

// The popup drawn at 1.5x with CSS zoom, so its text stays sharp in a 1280x800 image.
const POPUP_ZOOM = 1.35;
async function capturePopup(popup) {
  await popup.evaluate((zoom) => {
    document.body.style.zoom = String(zoom);
  }, POPUP_ZOOM);
  await popup.setViewportSize({ width: Math.ceil(400 * POPUP_ZOOM), height: 1000 });
  // Chrome reports the zoomed size, so this is already in screenshot pixels.
  const height = await popup.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
  if (height > 760) throw new Error(`the popup is ${height}px tall and would not fit a 1280x800 image`);
  const png = await popup.screenshot({ clip: { x: 0, y: 0, width: Math.ceil(400 * POPUP_ZOOM), height } });
  return `data:image/png;base64,${png.toString("base64")}`;
}

// A store image: one line of text on the left, the real popup on the right.
async function popupImage(dataUrl, title, line, file) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.setContent(`<!doctype html><html><body style="margin:0">
    <div style="box-sizing:border-box;width:1280px;height:800px;padding:0 72px;background:linear-gradient(120deg,#fff 28%,#edf5ff 100%);display:flex;
      align-items:center;gap:72px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
      <div style="flex:1">
        <img src="${wordmark}" style="width:212px;margin-left:-12px" alt="MailSlurp">
        <div style="font-size:48px;letter-spacing:-1.8px;font-weight:700;line-height:1.08;margin-top:18px">${title}</div>
        <div style="margin-top:18px;font-size:25px;line-height:1.42;color:#475569">${line}</div>
        <img src="${devices}" style="width:405px;display:block;margin-top:30px;mix-blend-mode:multiply" alt="">
      </div>
      <img src="${dataUrl}" alt="" style="width:${Math.ceil(400 * POPUP_ZOOM)}px;border:1px solid #cbd5e1;border-radius:12px;
        box-shadow:0 18px 40px rgba(15,23,42,0.16);background:#fff">
    </div></body></html>`);
  await page.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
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
    "Preview your next send",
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
    { id: "run-store-2", subject: "[Test] November newsletter", minutesAgo: 95, status: "ready", thumbnailUrl: "https://api.mailslurp.com/fixture/outlook_classic_windows.png" },
    { id: "run-store-3", subject: "[Test] Welcome series, email 2", minutesAgo: 26 * 60, status: "ready", thumbnail: { accessUrl: "https://api.mailslurp.com/fixture/gmail_chromium_web.png" } },
  ];
  popup = await harness.openPopup();
  await popup.locator('#runs-body tr[data-run-id="run-store-3"]').waitFor();
  await popup.waitForFunction(() => [...document.querySelectorAll(".thumb img")].every(i => i.naturalWidth > 0), null, { timeout: 8000 });
  await popupImage(
    await capturePopup(popup),
    "Share the version you checked",
    "Click a thumbnail for a private view. Copy a link when you want your team to review it.",
    "screenshot-4-recent-previews.png",
  );
  await popup.close();
  api.history = [];

  // Keep the visuals in the store only. The packaged extension contains no marketing assets.
  async function artwork(file, width, height, content) {
    const page = await context.newPage();
    await page.setViewportSize({ width, height });
    await page.setContent(`<!doctype html><style>
      *{box-sizing:border-box}body{margin:0;color:#0f172a;background:linear-gradient(120deg,white,#eaf4ff);
      font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;width:100vw;height:100vh;overflow:hidden}
      h1{margin:0;letter-spacing:-.04em;line-height:1.07}img{display:block}
      .screens{display:flex;align-items:start;gap:56px;margin-top:36px}
      .screens img{width:100%;border-radius:12px;box-shadow:0 12px 38px #223b5a24}
      h2{font-size:25px;letter-spacing:-.5px}
    </style><body>${content}</body>`);
    await page.locator("img").evaluateAll(images => Promise.all(images.map(image => image.decode())));
    await page.screenshot({ path: out(file) });
    await page.close();
  }
  await artwork("screenshot-5-client-results.png", 1280, 800, `
    <div style="padding:38px 74px">
      <img src="${wordmark}" width="180" style="margin-left:-10px">
      <h1 style="font-size:50px;margin-top:10px">One email, two real inboxes</h1>
      <div class="screens">
        <div style="width:632px"><h2>Gmail on the web</h2><img src="${sourceImage("gmail_chromium_web.png")}">
          <p style="font-size:25px;line-height:1.4;color:#43536b">Check the button, expiry text and fallback link before your customers see them.</p></div>
        <div style="width:416px"><h2>Classic Outlook on Windows</h2><img src="${sourceImage("outlook_classic_windows.png")}"></div>
      </div>
    </div>`);
  await artwork("promo-small-440x280.png", 440, 280, `
    <img src="${wordmark}" width="146" style="margin:6px auto 0">
    <h1 style="font-size:29px;text-align:center">Email previews in Chrome</h1>
    <img src="${devices}" width="310" style="margin:10px auto;mix-blend-mode:multiply">`);
  await artwork("promo-marquee-1400x560.png", 1400, 560, `
    <div style="display:flex;align-items:center;height:100%;padding:0 82px;gap:40px">
      <div style="width:540px"><img src="${wordmark}" width="244" style="margin-left:-14px">
        <h1 style="font-size:67px;margin-top:20px">See your email before you send</h1>
        <p style="font-size:29px;line-height:1.4;color:#43536b">Preview Gmail, Outlook and iPhone Mail from your Chrome toolbar.</p>
      </div>
      <img src="${devices}" width="650" style="mix-blend-mode:multiply">
    </div>`);
  console.log("Wrote five store screenshots and both promotional tiles");
} finally {
  await harness.close();
}
