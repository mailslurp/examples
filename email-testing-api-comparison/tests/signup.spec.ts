// One signup test, run unchanged against every email testing service.
// Choose the service with EMAIL_SERVICE=mailslurp|mailpit|mailosaur|mailtrap|testmail|mailinator.
import { expect, test } from '@playwright/test';
import { MissingConfigError, type EmailTestingAdapter } from '../src/adapter.js';
import { createAdapter, selectedService } from '../src/adapters/index.js';
import { northwind, playground } from '../src/apps.js';
import { extractCode } from '../src/code.js';
import { hash, record, type RunRecord } from '../src/results.js';

const serviceName = selectedService();

function adapterOrSkip(): EmailTestingAdapter {
  try {
    return createAdapter(serviceName);
  } catch (error) {
    test.skip(error instanceof MissingConfigError, String((error as Error).message));
    throw error;
  }
}

test('a new user confirms their signup with the code from the email', async ({ page }, testInfo) => {
  const service = adapterOrSkip();
  const app = service.receives === 'internet' ? playground() : northwind();
  const started = Date.now();
  const row: RunRecord = {
    service: service.name, app: app.name, run: process.env.RUN_LABEL || 'adhoc',
    worker: testInfo.parallelIndex, repeat: testInfo.repeatEachIndex, passed: false,
  };

  // 1. A fresh address for this test only.
  const inbox = await service.createAddress();
  try {
    // 2. Sign up with it. The app sends a confirmation code by email.
    const submittedAt = await app.submitSignup(page, inbox.address);

    // 3. Wait for that email: our recipient, the expected subject, sent after we submitted.
    const email = await service.waitForEmail(inbox, {
      subjectIncludes: app.subject,
      since: new Date(submittedAt.getTime() - 5_000),
      timeoutMs: 90_000,
    });
    row.msToEmail = Date.now() - submittedAt.getTime();
    if (email.receivedAt) row.msToServiceReceipt = email.receivedAt.getTime() - submittedAt.getTime();
    row.messageHash = hash(`${service.name}:${email.id}`);
    row.recipientMatched = email.to.some((to) => to.toLowerCase() === inbox.address.toLowerCase());
    expect(row.recipientMatched, 'the email was sent to this test\'s address').toBe(true);

    // 4. Read the code and finish signing up.
    const body = (await service.getText(email, inbox)) || (await service.getHtml(email, inbox));
    const code = extractCode(body, app.codeLabel);
    await app.confirm(page, inbox.address, code);
    row.passed = true;
  } catch (error) {
    row.error = String((error as Error).message).split('\n')[0].slice(0, 200);
    throw error;
  } finally {
    await app.cleanup?.(page).catch(() => {});
    await service.cleanup(inbox).catch(() => {});
    row.msTest = Date.now() - started;
    record(row);
  }
});
