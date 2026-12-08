import { test, expect } from './fixtures';

test('signs in with the magic link sent to a fresh inbox', async ({ page, inbox, signInLink }) => {
  await page.goto('magic-link');
  await page.getByTestId('emailAddress').fill(inbox.emailAddress);
  await page.getByTestId('submit').click();
  await page.goto(await signInLink());
  await expect(page.getByTestId('dashboard-success')).toBeVisible();
});
