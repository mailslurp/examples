import { test, expect } from './fixtures';

//<gen>agent_magic_link_seed
test('seed', async ({ page }) => {
  await page.goto('magic-link');
  await expect(page.getByRole('button', { name: 'Send magic link' })).toBeVisible();
});
//</gen>
