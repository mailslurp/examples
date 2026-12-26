import { chromium, expect } from '@playwright/test';
import { MailSlurp } from 'mailslurp-client';
import { pathToFileURL } from 'node:url';
import { parseFragment } from 'parse5';

export async function check(env, request, localPage) {
  const { PREVIEW_ORIGIN: origin, MAILSLURP_API_KEY: apiKey, SANDBOX_ID: inboxId } = env;
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(origin) || !apiKey ||
      !/^[a-f0-9-]{36}$/.test(inboxId) || !(env.PREVIEW_TEST_KEY?.length >= 32))
    throw new Error('Check preview test settings');
  const protection = env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const mail = new MailSlurp({ apiKey });
  const inbox = await mail.inboxController.getInbox({ inboxId });
  if (!inbox.virtualInbox) throw new Error('A sandbox is required');
  const since = new Date();
  const { order, to } = await request();
  if (!/^[a-f0-9]{8}$/.test(order) || to !== 'order-' + order + '@example.test')
    throw new Error('Unexpected receipt');
  const timeout = 30000;
  let sent;
  if (typeof mail.inboxController.waitForCapturedEmail === 'function') {
    sent = await mail.inboxController.waitForCapturedEmail({ inboxId, to, since, timeout });
  } else {
    const query = new URLSearchParams({ to, since: since.toISOString(), timeout });
    const response = await fetch('https://api.mailslurp.com/inboxes/' + inboxId + '/sent/wait-for-captured?' + query,
      { headers: { 'x-api-key': apiKey }, redirect: 'error', signal: AbortSignal.timeout(40000) });
    if (!response.ok) throw new Error('Capture wait HTTP ' + response.status);
    sent = await response.json();
  }
  if (sent.inboxId !== inboxId || sent.virtualSend !== true || sent.transport === 'SANDBOX_LOCAL' ||
      sent.to?.length !== 1 || sent.to[0] !== to || sent.subject !== 'Order confirmation #' + order)
    throw new Error('Wrong receipt');
  const { content } = await mail.sentController.getRawSentEmailJson({ emailId: sent.id });
  const main = parseFragment(content).childNodes.find(node => node.tagName === 'main');
  const links = main?.childNodes.filter(node => node.tagName === 'a') ?? [];
  const href = links[0]?.attrs.find(attr => attr.name === 'href')?.value;
  if (links.length !== 1 || href !== origin + '/?order=' + order) throw new Error('Wrong order link');
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2, serviceWorkers: 'block' });
    await page.route('**/*', async route => {
      if (route.request().url() !== href) return route.abort();
      if (localPage) return route.fulfill({ contentType: 'text/html', body: localPage });
      if (!protection) return route.continue();
      const response = await route.fetch({ maxRedirects: 0,
        headers: { 'x-vercel-protection-bypass': protection } });
      return route.fulfill({ response });
    });
    if (env.EXAMPLE_SCREENSHOT_DIR && localPage) {
      // The local template contains only a synthetic order ID and a public test URL.
      const email = await browser.newPage({ deviceScaleFactor: 2, javaScriptEnabled: false });
      await email.route('**/*', route => route.abort());
      await email.setContent(content);
      await expect(email.locator('main')).toContainText('#' + order);
      await email.locator('main').screenshot({ path: env.EXAMPLE_SCREENSHOT_DIR + '/receipt.png' });
      await email.close();
    }
    await page.goto(href);
    await expect(page.getByRole('heading')).toHaveText('Order #' + order);
    if (env.EXAMPLE_SCREENSHOT_DIR)
      await page.locator('main').screenshot({ path: env.EXAMPLE_SCREENSHOT_DIR + '/order.png' });
    console.log('Receipt captured and preview order verified');
  } finally { await browser.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await check(process.env, async () => {
    const headers = { Authorization: 'Bearer ' + process.env.PREVIEW_TEST_KEY };
    if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET)
      headers['x-vercel-protection-bypass'] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
    const response = await fetch(process.env.PREVIEW_ORIGIN + '/api/receipt', {
      method: 'POST', headers,
      redirect: 'error', signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new Error('Preview rejected receipt request');
    return response.json();
  }).catch(() => { console.error('Check preview access, settings and latest capture.'); process.exitCode = 1; });
}
