// MailSlurp's public demo apps: playground.mailslurp.com signs users up with Amazon Cognito, which
// emails a verification code; playground-sms.mailslurp.com does the same with a phone number and
// sends the code by SMS through Amazon SNS. The trigger is the moment Cognito's SignUp call returns
// in the browser.
import { chromium } from 'playwright';
import { missingSettings } from '../env.js';
import { createInbox, deleteInbox, findPhone } from '../mailbox.js';
import { timed } from '../timing.js';

const EMAIL_PLAYGROUND = 'https://playground.mailslurp.com';
const SMS_PLAYGROUND = 'https://playground-sms.mailslurp.com';
const PASSWORD = 'test-password-123';
const isSignUp = response => response.url().includes('cognito-idp')
  && /\.SignUp$/.test(response.request().headers()['x-amz-target'] ?? '');

let browser;
async function newPage(ctx) {
  if (!browser) {
    browser = await chromium.launch();
    ctx.cleanup.push(() => browser.close());
  }
  const context = await browser.newContext();
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  return { context, page };
}

async function submitSignUp(page) {
  const [response] = await Promise.all([
    page.waitForResponse(isSignUp),
    page.click('[data-test="sign-up-create-account-button"]')
  ]);
  if (!response.ok()) throw new Error(`Cognito SignUp ${response.status()}`);
}

export const cognito = {
  provider: 'Amazon Cognito',
  key: 'cognito',
  unavailable: () => '',
  flows: {
    'signup-code': {
      channel: 'email',
      label: 'Sign-up code',
      codePattern: /(?<!\d)\d{6}(?!\d)/g,
      async trigger(ctx) {
        const inbox = await createInbox(ctx.mailslurp, 'benchmark cognito signup');
        const { context, page } = await newPage(ctx);
        try {
          await page.goto(EMAIL_PLAYGROUND);
          await page.click('[data-test="sign-in-create-account-link"]');
          await page.fill('input[name=email]', inbox.emailAddress);
          await page.fill('input[name=password]', PASSWORD);
          const call = await timed(() => submitSignUp(page));
          return { inboxId: inbox.id, ...call, cleanup: () => deleteInbox(ctx.mailslurp, inbox.id) };
        } finally {
          await context.close();
        }
      }
    }
  }
};

// The phone number is the Cognito username, so each attempt confirms the account, signs in and
// deletes the user again so the same number can sign up on the next attempt.
export const sns = {
  provider: 'Amazon SNS',
  key: 'sns',
  unavailable: () => missingSettings(['MAILSLURP_SMS_API_KEY']),
  flows: {
    'signup-sms': {
      channel: 'sms',
      label: 'Sign-up SMS code',
      codePattern: /(?<!\d)\d{6}(?!\d)/g,
      async trigger(ctx) {
        const phone = await findPhone(ctx.sms, 'US');
        if (phone.phoneCountry !== 'US') throw new Error('The SMS playground form expects a US (+1) number.');
        const { context, page } = await newPage(ctx);
        await page.goto(SMS_PLAYGROUND);
        await page.click('[data-test="sign-in-create-account-link"]');
        await page.fill('[data-test="phone-number-input"]', phone.phoneNumber.replace(/^\+1/, ''));
        await page.fill('[data-test="sign-up-non-phone-number-input"]', PASSWORD);
        const call = await timed(() => submitSignUp(page));
        return {
          phoneNumberId: phone.id, country: phone.phoneCountry, ...call,
          // Runs after the SMS arrives (or times out), with the code when there is one.
          after: async code => {
            try {
              if (code) {
                await page.fill('[data-test="confirm-sign-up-confirmation-code-input"]', code);
                await page.click('[data-test="confirm-sign-up-confirm-button"]');
                await page.fill('[data-test="username-input"]', phone.phoneNumber);
                await page.fill('[data-test="sign-in-password-input"]', PASSWORD);
                await page.click('[data-test="sign-in-sign-in-button"]');
                await page.locator('[data-test="greetings-nav"]').waitFor();
                await deleteSignedInUser(page);
              }
            } finally {
              await context.close();
            }
          }
        };
      }
    }
  }
};

async function deleteSignedInUser(page) {
  const accessToken = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('CognitoIdentityServiceProvider.') && k.endsWith('.accessToken'));
    return key ? localStorage.getItem(key) : null;
  });
  if (!accessToken) throw new Error('No signed-in playground session to delete.');
  const { iss } = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString());
  const response = await page.request.post(`${new URL(iss).origin}/`, {
    headers: { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': 'AWSCognitoIdentityProviderService.DeleteUser' },
    data: JSON.stringify({ AccessToken: accessToken })
  });
  if (!response.ok()) throw new Error('Cognito DeleteUser failed: ' + response.status());
}
