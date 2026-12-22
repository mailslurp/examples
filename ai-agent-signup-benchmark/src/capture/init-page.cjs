// Optional observer for capture runs. Playwright MCP loads this file with --init-page (through the
// capture config) and calls it with each page the agent opens. It saves a 2x screenshot whenever the
// visible form changes, plus the boxes of filled inputs so a later step can mask addresses. It only
// reads the page; it never clicks or types. Benchmark statistics exclude capture runs.
const fs = require("node:fs");
const path = require("node:path");

module.exports.default = async ({ page }) => {
  const dir = process.env.BENCH_CAPTURE_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  let last = "";
  let busy = false;
  let count = 0;
  const timer = setInterval(async () => {
    if (busy || page.isClosed() || count >= 40) return;
    busy = true;
    try {
      const state = await page.evaluate(() => {
        const tests = Array.from(document.querySelectorAll("[data-test]"))
          .map((element) => element.getAttribute("data-test"))
          .filter((name) => /sign-up|sign-in|confirm|greetings|error|reset|totp|magic/.test(name || ""));
        const filled = Array.from(document.querySelectorAll("input")).map((input) => (input.value ? input.value.length : 0));
        return `${location.pathname}|${tests.sort().join(",")}|${filled.join(",")}`;
      });
      if (state === last) return;
      last = state;
      await new Promise((resolve) => setTimeout(resolve, 300));
      count += 1;
      const file = path.join(dir, `${String(count).padStart(2, "0")}.png`);
      const boxes = await page.evaluate(() =>
        Array.from(document.querySelectorAll("input"))
          .filter((input) => input.value && input.type !== "password")
          .map((input) => {
            const rect = input.getBoundingClientRect();
            return { name: input.name || input.getAttribute("data-test") || "", x: rect.x, y: rect.y, width: rect.width, height: rect.height };
          }),
      );
      await page.screenshot({ path: file });
      fs.appendFileSync(path.join(dir, "frames.jsonl"), `${JSON.stringify({ file: path.basename(file), at: new Date().toISOString(), url: page.url(), state, boxes })}\n`);
    } catch {
      // The page may be navigating; try again on the next tick.
    } finally {
      busy = false;
    }
  }, 600);
  page.on("close", () => clearInterval(timer));
};
