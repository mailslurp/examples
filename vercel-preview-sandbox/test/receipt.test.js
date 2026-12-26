import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settings, sendReceipt } from '../api/receipt.js';
import { randomUUID } from 'node:crypto';

const env = { VERCEL_ENV: 'preview', PREVIEW_ORIGIN: 'https://my-branch.vercel.app',
  SMTP_HOST: 'mailslurp.mx', SMTP_USER: 'mscap_' + randomUUID(),
  SMTP_PASSWORD: randomUUID(), SMTP_PORT: '465', PREVIEW_TEST_KEY: randomUUID() };

for (const port of ['465', '2465']) {
  test('uses implicit TLS on ' + port, () => {
    assert.ok(settings({ ...env, SMTP_PORT: port }).secure);
  });
}
for (const change of [
  { VERCEL_ENV: 'production' }, { VERCEL_BRANCH_URL: 'other.vercel.app' }, { SMTP_PORT: '25' }, { SMTP_HOST: 'smtp.example.test' },
  { SMTP_PASSWORD: '' }, { SMTP_USER: 'ordinary' }, { PREVIEW_TEST_KEY: '' },
  { PREVIEW_ORIGIN: 'https://my-branch.vercel.app.attacker.test' }
]) {
  test('rejects unsafe ' + Object.keys(change)[0], () => {
    assert.throws(() => settings({ ...env, ...change }));
  });
}
test('rejects requests without the runner key', async () => {
  await assert.rejects(sendReceipt(env, ''), /Invalid test key/);
});
