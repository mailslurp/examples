import { chromium, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { api, capture, checkIsolation, checkSandbox } from './capture.js';

export function hostedPair(env) {
  return ['A', 'B'].map(label => {
    const preview = env['PREVIEW_' + label];
    const project = env['SUPABASE_' + label];
    if (!/^https:\/\/[a-z0-9-]+\.vercel\.app$/.test(preview) ||
        !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project))
      throw new Error('Set both HTTPS preview and project origins without trailing slashes.');
    return { label, preview, project, protection: env.VERCEL_AUTOMATION_BYPASS_SECRET, inboxId: env['INBOX_' + label], sender: env['SENDER_' + label] };
  });
}

export function requireSeparate(pair) {
  for (const key of ['project', 'preview', 'inboxId', 'sender']) {
    if (pair.length !== 2 || !pair[0][key] || !pair[1][key] || pair[0][key] === pair[1][key])
      throw new Error('Use two distinct values for ' + key);
  }
}

async function screenshot(page, target, name) {
  if (target.label !== 'A' || !process.env.EXAMPLE_SCREENSHOT_DIR) return;
  await page.locator('main').screenshot({
    path: process.env.EXAMPLE_SCREENSHOT_DIR + '/' + name + '.png',
    mask: [page.locator('input[type=password]:visible')],
    maskColor: '#c6d4cc'
  });
}

async function exercise(browser, target, cooldown, expiry) {
  const { label, preview, project, to } = target;
  const context = await browser.newContext({ deviceScaleFactor: 2, serviceWorkers: 'block' });
  // A stale build pointing at another Auth project must never trigger an email.
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const allowed = url.origin === project && url.pathname.startsWith('/auth/v1/') ||
      url.origin === preview && !url.pathname.startsWith('/auth/v1/');
    if (!allowed) return route.abort();
    if (target.protection && url.origin === preview) {
      // Send the project automation credential only to this preview, never to Auth.
      const response = await route.fetch({ maxRedirects: 0,
        headers: { 'x-vercel-protection-bypass': target.protection } });
      return route.fulfill({ response });
    }
    return route.continue();
  });
  try {
    const page = await context.newPage();
    const status = page.locator('p[role=status]');
    await page.goto(preview);
    await expect(status).toHaveText('Signed out');
    const steps = expiry ? ['signup', 'expired', 'magiclink', 'recovery'] : ['signup', 'magiclink', 'recovery'];
    for (const step of steps) {
      const action = step === 'expired' ? 'magiclink' : step;
      await page.getByLabel('Email address').fill(to);
      if (step === 'signup') await screenshot(page, target, 'request-link');
      const since = new Date();
      const button = action === 'recovery' ? 'Reset password' : 'Send sign-in link';
      await page.getByRole('button', { name: button }).click();
      await expect(status).toHaveText('Check your email', { timeout: 20000 });
      const { id, url } = await capture(target, since, action);
      target.ids.push(id);
      if (step === 'expired') await sleep(expiry + 1000);
      // Stay in the browser that created the PKCE verifier. Never print a one-time URL.
      try { await page.goto(url); } catch { throw new Error('Verification navigation failed'); }
      if (step === 'expired') {
        await expect(status).toHaveText('Could not verify this session');
        await page.reload();
        await expect(status).toHaveText('Signed out');
        console.log(label, 'expired link rejected, requesting a fresh link');
        continue;
      }
      if (action === 'recovery') {
        await expect(status).toHaveText('Recovery link verified');
        await screenshot(page, target, 'recovery');
        await page.getByLabel('New password').fill(randomUUID() + 'aB1!');
        await page.getByRole('button', { name: 'Save password' }).click();
      }
      await expect(status).toHaveText('Signed in');
      if (page.url() !== preview + '/') throw new Error('Unexpected redirect');
      await page.reload();
      await expect(page.getByLabel('Signed-in email')).toHaveText(to);
      if (action === 'magiclink') await screenshot(page, target, 'verified-session');
      await page.getByRole('button', { name: 'Sign out' }).click();
      await expect(status).toHaveText('Signed out');
      console.log(label, action, 'verified after reload and signed out');
      if (action !== 'recovery') await sleep(cooldown);
    }
  } finally { await context.close(); }
}

export async function run(pair, cooldown = 65000, expiry = 0) {
  requireSeparate(pair);
  await Promise.all(pair.map(checkSandbox));
  const start = new Date().toISOString();
  const browser = await chromium.launch();
  const targets = pair.map(item => ({ ...item, ids: [], to: 'alex+' + randomUUID().slice(0, 8) + '@example.test' }));
  try {
    const results = await Promise.allSettled(targets.map(t => exercise(browser, t, cooldown, expiry)));
    for (const result of results) if (result.status === 'rejected') throw result.reason;
    for (const [index, target] of targets.entries()) {
      await checkIsolation(target, target.to, target.ids);
      const other = targets[1 - index];
      await checkIsolation(target, other.to, []);
      const query = new URLSearchParams({ to: other.to, since: start, timeout: 500 });
      try {
        await api('/inboxes/' + target.inboxId + '/sent/wait-for-captured?' + query);
        throw new Error('Unexpected cross-preview capture');
      } catch (error) {
        if (error.status !== 408) throw error;
      }
    }
    console.log('Both previews passed capture isolation checks');
  } finally { await browser.close(); }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await run(hostedPair(process.env)).catch(error => {
    console.error('Preview run failed.', error.message?.split('\n')[0]?.replace(/https?:\S+/g, '[URL]'));
    process.exitCode = 1;
  });
}
