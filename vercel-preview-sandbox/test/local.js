import { MailSlurp } from 'mailslurp-client';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import nodemailer from 'nodemailer';
import { sendReceipt, settings } from '../api/receipt.js';
import { check } from './check.js';

async function local() {
  const apiKey = process.env.MAILSLURP_API_KEY;
  if (!apiKey) throw new Error('Set MAILSLURP_API_KEY');
  const mail = new MailSlurp({ apiKey });
  const name = 'preview-' + randomUUID();
  const inbox = await mail.createInboxWithOptions({ virtualInbox: true, expiresIn: 3600000, name });
  if (inbox.name !== name || !inbox.virtualInbox) throw new Error('Sandbox setup failed');
  const endpoint = 'https://api.mailslurp.com/inboxes/' + inbox.id + '/smtp-capture-credentials';
  const options = { headers: { 'x-api-key': apiKey }, redirect: 'error' };
  try {
    const res = await fetch(endpoint + '?label=' + name, { ...options, method: 'POST' });
    if (!res.ok) throw new Error('Capture login creation failed');
    const { credential, password } = await res.json();
    if (credential.inboxId !== inbox.id || credential.username !== 'mscap_' + credential.id)
      throw new Error('Unexpected login');
    const env = { VERCEL_ENV: 'preview', PREVIEW_ORIGIN: 'https://coffee-preview.vercel.app',
      SMTP_USER: credential.username, SMTP_PASSWORD: password, SMTP_HOST: credential.host,
      SMTP_PORT: credential.port, PREVIEW_TEST_KEY: randomUUID() };
    try {
      const page = await readFile(new URL('../index.html', import.meta.url), 'utf8');
      await check({ ...env, MAILSLURP_API_KEY: apiKey, SANDBOX_ID: inbox.id,
        EXAMPLE_SCREENSHOT_DIR: process.env.EXAMPLE_SCREENSHOT_DIR },
        () => sendReceipt(env, 'Bearer ' + env.PREVIEW_TEST_KEY), page);
    } finally {
      const revoked = await fetch(endpoint + '/' + credential.id, { ...options, method: 'DELETE' });
      if (!revoked.ok) throw new Error('Revocation failed');
      try {
        await nodemailer.createTransport(settings(env)).verify();
        throw new Error('Revoked SMTP login still accepted');
      } catch (error) {
        if (error.responseCode !== 535) throw error;
        console.log('SMTP rejected the revoked login with 535');
      }
    }
  } finally {
    await mail.deleteInbox(inbox.id);
    console.log('Temporary inbox removed');
  }
}
await local().catch(error => {
  console.error('Local check failed', error.code || error.status || error.name);
  process.exitCode = 1;
});
