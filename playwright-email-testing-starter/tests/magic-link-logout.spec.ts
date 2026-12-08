// Generated from specs/magic-link-logout.md using tests/seed.spec.ts.
import { test, expect } from './fixtures';

test.describe('Email sign-in and logout', () => {
  test('Signing out ends the emailed session', async ({ page, inbox, signInLink }) => {
    await page.goto('magic-link');
    await page.getByLabel('Email address').fill(inbox.emailAddress);
    await page.getByRole('button', { name: 'Send magic link' }).click();
    await expect(page.getByTestId('magic-link-sent')).toBeVisible();

    await page.goto(await signInLink());
    await expect(page.getByTestId('dashboard-success')).toBeVisible();
    await page.getByTestId('logout-link').click();
    await expect(page.getByTestId('password')).toBeVisible();

    await page.goto('./');
    await expect(page.getByTestId('home-signup')).toBeVisible();
    await expect(page.getByTestId('dashboard-success')).toHaveCount(0);
  });
});
