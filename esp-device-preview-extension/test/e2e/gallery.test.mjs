import { chromium } from "playwright";
import { test } from "node:test";
import assert from "node:assert/strict";
import { API_KEY, fixture, launch, optionsPage } from "./harness.mjs";

test("the email used by both live checks changes its text and palette in a dark CSS reader", async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(fixture("appearance.html"));
    for (const dark of [false, true, false]) {
      await page.emulateMedia({ colorScheme: dark ? "dark" : "light" });
      assert.equal(await page.locator("strong").innerText().then(value => value.trim()),
        dark ? "Dark CSS applied" : "Default styles");
      assert.equal(await page.locator(".panel").evaluate(el => getComputedStyle(el).backgroundColor),
        dark ? "rgb(21, 24, 55)" : "rgb(239, 250, 247)");
    }
  } finally {
    await browser.close();
  }
});

test("private gallery weaves masonry, fits grid tiles, remembers layout and expands without sharing", async () => {
  const h = await launch({ viewport: { width: 820, height: 800 } });
  try {
    assert.ok(await optionsPage(h, { waitForInstallPage: true }));
    await h.worker.evaluate(key => chrome.storage.local.set({ apiKey: key }), API_KEY);
    const types = ["desktop", "desktop", "mobile", "tablet", "desktop", "mobile"];
    const targets = types.map((deviceType, i) => ({
      id: String(i), clientProfile: "client_" + i, deviceType: i === 2 ? "desktop" : deviceType,
    }));
    const screenshots = targets.map(({ id }) => ({
      screenshotId: id, targetId: id, width: 300, height: types[id] === "desktop" ? 180 : 620, title: "Opened Email", accessUrl: "https://api.mailslurp.com/fixture/" + id + ".svg",
    }));
    await h.context.route("https://api.mailslurp.com/fixture/*.svg", route => {
      const id = new URL(route.request().url()).pathname.split("/").pop().split(".")[0];
      const height = screenshots[id].height;
      return route.fulfill({ contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="' + height + '"><rect width="300" height="100%" fill="#234"/></svg>' });
    });
    await h.context.route("https://api.mailslurp.com/extensions/v1/device-previews/runs/layout", route =>
      route.fulfill({ json: { run: { id: "layout", status: "ready", subject: "Layout test" }, results: { targets, screenshots } } }));
    const page = await h.context.newPage();
    await page.goto("chrome-extension://" + h.extensionId + "/src/viewer/viewer.html#layout");
    const grid = page.getByRole("radio", { name: "Grid view" });
    const masonry = page.getByRole("radio", { name: "Masonry view" });
    const images = page.locator("figure img");
    const order = () => images.evaluateAll(all => all.map(img => img.dataset.id));
    await page.waitForFunction(() => document.querySelectorAll("figure img").length === 6 &&
      [...document.querySelectorAll("figure img")].every(img => img.naturalWidth));
    assert.ok(await masonry.isChecked());
    assert.deepEqual(await order(), ["0","2","1","3","4","5"]);
    const boxes = await images.evaluateAll(all => all.map(img => img.getBoundingClientRect()));
    assert.ok(boxes[1].height > boxes[0].height * 3);
    assert.equal(boxes[0].x, boxes[1].x);
    assert.ok(boxes[3].x > boxes[0].x);
    await images.nth(1).press("Enter");
    assert.ok((await images.nth(1).boundingBox()).width > 720);
    await images.nth(1).press("Space");
    assert.equal(await page.locator(".large").count(), 0);
    await grid.check();
    assert.deepEqual(await order(), ["0","1","2","3","4","5"]);
    assert.ok(await images.evaluateAll(all => all.every(img =>
      img.clientHeight === 224 && getComputedStyle(img).objectFit === "contain")));
    await images.nth(2).click();
    const oldImage = await images.nth(2).elementHandle();
    await page.click("#refresh");
    await page.waitForFunction(img => !img.isConnected, oldImage);
    await page.locator('img.large[data-id="2"]').waitFor();
    assert.ok((await images.nth(2).boundingBox()).width > 720);
    await page.reload();
    await images.first().waitFor();
    assert.ok(await grid.isChecked());
    await masonry.check();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector("#images")).columnCount === "1");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.ok(!h.api.calls.some(c => c.endsWith("/share-link")));
    assert.deepEqual(h.errors, []);
  } finally {
    await h.close();
  }
});
