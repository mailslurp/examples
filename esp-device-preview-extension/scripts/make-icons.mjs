// Renders the extension icons from MailSlurp's own logo mark.
// Source: icons/mailslurp-icon-source.svg, copied from Landing's
// public/assets/branding/mailslurp-logo-icon-transparent.svg (served at
// https://www.mailslurp.com/assets/branding/mailslurp-logo-icon-transparent.svg).
// The mark is cropped to a square around its own bounds; colors and proportions are unchanged.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = await readFile(`${root}icons/mailslurp-icon-source.svg`, "utf8");
// The mark spans x 26-249 and y 81-246 of a 301 x 301 canvas. Centre it in a 240 x 240 square.
const squared = source
  .replace(/width="301"/, 'width="100%"')
  .replace(/height="301"/, 'height="100%"')
  .replace(/viewBox="0 0 301 301"/, 'viewBox="17.5 43.7 240 240"');

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const size of [16, 32, 48, 128]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(
      `<html><body style="margin:0;background:transparent"><div style="width:${size}px;height:${size}px">${squared}</div></body></html>`,
    );
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
    await writeFile(`${root}icons/icon-${size}.png`, png);
    console.log(`icons/icon-${size}.png`);
  }
} finally {
  await browser.close();
}
