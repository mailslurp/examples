import { test, expect } from './fixtures';

// Three users sign up at the same time. Each test has its own inbox, so each one
// receives exactly its own link, even with fullyParallel enabled.
for (const user of ['ana', 'ben', 'chloe']) {
  test(`${user} receives only their own magic link`, async ({ page, inbox, signInLink }) => {
    await page.goto('magic-link');
    await page.getByTestId('emailAddress').fill(inbox.emailAddress);
    await page.getByTestId('submit').click();

    await page.goto(await signInLink());
    await expect(page.locator('[data-el="dashboard-success"]')).toBeVisible();
  });
}
