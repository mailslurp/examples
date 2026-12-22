// The two signup flows the test can drive. Both send a six-digit code by email.
//
// - playground: MailSlurp's public demo app at playground.mailslurp.com. Amazon Cognito sends the
//   confirmation email over the internet, so it reaches any service with public MX records.
// - northwind: the Northwind Tickets demo app in ../auth-test-app, started locally and pointed at the
//   service's SMTP server. Used for services that only accept mail through their own SMTP endpoint.
import { expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export interface SignupApp {
  name: string;
  /** Text the confirmation email's subject contains. */
  subject: string;
  /** Text that comes right before the code in the email. */
  codeLabel: RegExp;
  /** Fill in the signup form for `email` and submit it. Resolves with the moment the form was submitted. */
  submitSignup(page: Page, email: string): Promise<Date>;
  /** Enter the emailed code and check the new account is signed in. */
  confirm(page: Page, email: string, code: string): Promise<void>;
  /** Remove the account the test created, where the app allows it. */
  cleanup?(page: Page): Promise<void>;
}

export function playground(): SignupApp {
  const url = process.env.PLAYGROUND_URL || 'https://playground.mailslurp.com';
  const password = `${randomUUID()}Aa1!`;
  return {
    name: 'MailSlurp Playground (Amazon Cognito)',
    subject: 'confirm your email',
    codeLabel: /your (?:demo )?verification code is/i,

    async submitSignup(page, email) {
      await page.goto(url);
      await page.click('[data-test="sign-in-create-account-link"]');
      await page.fill('input[name=email]', email);
      await page.fill('input[name=password]', password);
      const submittedAt = new Date();
      await page.click('[data-test="sign-up-create-account-button"]');
      await expect(page.locator('[data-test="confirm-sign-up-confirmation-code-input"]')).toBeVisible({ timeout: 15_000 });
      return submittedAt;
    },

    async confirm(page, email, code) {
      await page.fill('[data-test="confirm-sign-up-confirmation-code-input"]', code);
      await page.click('[data-test="confirm-sign-up-confirm-button"]');
      await page.fill('[data-test="username-input"]', email);
      await page.fill('[data-test="sign-in-password-input"]', password);
      await page.click('[data-test="sign-in-sign-in-button"]');
      await expect(page.locator('[data-test="greetings-nav"]')).toBeVisible({ timeout: 15_000 });
    },

    // Delete the Cognito user with the access token the signed-in app keeps in localStorage.
    async cleanup(page) {
      const token = await page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));
        return key ? localStorage.getItem(key) : null;
      });
      if (!token) return;
      const { iss } = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
      await page.request.post(`${new URL(iss).origin}/`, {
        headers: { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': 'AWSCognitoIdentityProviderService.DeleteUser' },
        data: JSON.stringify({ AccessToken: token }),
      });
    },
  };
}

export function northwind(): SignupApp {
  const url = process.env.NORTHWIND_URL || `http://localhost:${process.env.NORTHWIND_PORT || 4319}`;
  return {
    name: 'Northwind Tickets demo app (SMTP)',
    subject: 'Verify your email for Northwind Tickets',
    codeLabel: /Northwind Tickets verification code is/i,

    async submitSignup(page, email) {
      await page.goto(`${url}/sign-up`);
      await page.getByLabel('Full name').fill('Comparison Test');
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(`${randomUUID()}Aa1!`);
      const submittedAt = new Date();
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByTestId('pending-email')).toHaveText(email);
      return submittedAt;
    },

    async confirm(page, _email, code) {
      await page.getByLabel('Verification code').fill(code);
      await page.getByRole('button', { name: 'Verify email' }).click();
      await expect(page.getByText('Your email is verified and you are signed in.')).toBeVisible();
    },
  };
}
