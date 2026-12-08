// Plan: specs/email-sign-in.md
// Seed: tests/seed.spec.ts
import { test, expect } from './fixtures';

//<gen>agent_magic_link_new_browser
test('the emailed link signs in a fresh browser', async ({ page, browser, inbox, signInLink }) => {
  await page.goto('magic-link');
  await page.getByLabel('Email address').fill(inbox.emailAddress);
  await page.getByRole('button', { name: 'Send magic link' }).click();
  await expect(page.getByTestId('magic-link-sent')).toBeVisible();

  const link = await signInLink();
  const reader = await browser.newPage();
  try {
    await reader.goto(link);
    await expect(reader.getByTestId('dashboard-success')).toBeVisible();
    await expect(reader.getByTestId('logout-link')).toBeVisible();
  } finally {
    await reader.close();
  }
});
//</gen>
