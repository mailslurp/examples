#!/usr/bin/env node
// Render saved sample messages (results/<run>/samples/*.json) to PNG at 2x device pixel ratio, with
// the code, recipient address, raw action links and any requester IP or location covered by a
// solid bar. The message HTML is rendered as delivered; nothing else on the page is changed.
//
//   node scripts/render-samples.mjs results/wave1-a/samples out-dir
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const [samplesDir, outDir] = process.argv.slice(2);
if (!samplesDir || !outDir) { console.error('Usage: node scripts/render-samples.mjs <samples dir> <out dir>'); process.exit(1); }
mkdirSync(outDir, { recursive: true });

const MASK_COLOR = '#d9dde3';
const browser = await chromium.launch();
const WIDTH = 640;
const MONTHS = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const page = await browser.newPage({ viewport: { width: WIDTH, height: 200 }, deviceScaleFactor: 2 });
// Remote images (logos) load normally; scripts never run in email HTML.
await page.route('**/*', route => (route.request().resourceType() === 'script' ? route.abort() : route.continue()));

for (const file of readdirSync(samplesDir).filter(name => name.endsWith('.json'))) {
  const sample = JSON.parse(readFileSync(join(samplesDir, file), 'utf8'));
  const html = sample.isHTML === false ? `<pre style="font: 14px/1.5 sans-serif; white-space: pre-wrap; padding: 16px">${escape(sample.html)}</pre>` : sample.html;
  await page.setContent(html, { waitUntil: 'networkidle' });
  const secrets = [sample.code].filter(Boolean);
  await page.evaluate(({ secrets, maskColor, MONTHS }) => {
    const patterns = [
      ...secrets.map(s => new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')),
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,      // addresses
      /https?:\/\/\S+/g,                             // raw links with one-time tokens
      /\b\d{1,3}(?:\.\d{1,3}){3}\b/g,                // requester IP
      /\b[A-Z][a-z]+, (?:New Zealand|Australia|United States|United Kingdom|Canada)\b/g, // requester location
      new RegExp(`\\b\\d{1,2} ${MONTHS} \\d{4},? \\d{1,2}:\\d{2}(?: UTC)?`, 'g'), // request time: 21 December 2026, 23:37 UTC
      new RegExp(`\\b\\d{4} ${MONTHS} \\d{1,2},? \\d{1,2}:\\d{2}(?: UTC)?`, 'g')  // request time: 2026 December 21 23:50 UTC
    ];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const ranges = [];
      for (const pattern of patterns) for (const m of node.data.matchAll(pattern)) ranges.push([m.index, m.index + m[0].length]);
      if (!ranges.length) continue;
      // Merge overlapping matches (a code inside an address, say) so each bar covers the whole run.
      ranges.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const range of ranges) {
        const last = merged.at(-1);
        if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]); else merged.push([...range]);
      }
      merged.reverse();
      for (const [start, end] of merged) {
        const target = node.splitText(start);
        target.splitText(end - start);
        const span = document.createElement('span');
        span.dataset.mask = '1';
        target.replaceWith(span);
        span.append(target);
      }
    }
    // Cover each line box of a masked run separately, so a wrapped address hides only its own text.
    for (const span of document.querySelectorAll('[data-mask]')) {
      for (const rect of span.getClientRects()) {
        const bar = document.createElement('div');
        Object.assign(bar.style, {
          position: 'absolute', left: rect.left + scrollX + 'px', top: rect.top + scrollY + 'px',
          width: rect.width + 'px', height: rect.height + 'px', background: maskColor, zIndex: 2147483647
        });
        document.body.append(bar);
      }
    }
  }, { secrets, maskColor: MASK_COLOR, MONTHS });
  const name = file.replace(/\.json$/, '.png');
  // Long unbroken links can widen the page; keep the reading width and the content's own height.
  const height = await page.evaluate(() => {
    const bottoms = [...document.body.querySelectorAll('*')].map(el => el.getBoundingClientRect().bottom);
    return Math.ceil(Math.min(document.documentElement.scrollHeight, Math.max(0, ...bottoms) + 16));
  });
  await page.screenshot({
    path: join(outDir, name), fullPage: true, clip: { x: 0, y: 0, width: WIDTH, height }
  });
  console.log('wrote', join(outDir, name));
}
await browser.close();

function escape(text) {
  return String(text ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
}
