import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticationResults, codeFormat, dkimDomains, sendingHost, domainOf, expiryText, findCode, maskHost, percentile,
  smsSegments, subjectPattern, verificationLink
} from '../src/inspect.js';

test('finds one six-digit code and ignores the year in a footer', () => {
  const text = 'Your verification code is 042317.\n\nCopyright 2026 Example Inc.';
  assert.deepEqual(findCode('Verify your email', text), { code: '042317', candidates: 1 });
  assert.equal(codeFormat('042317'), 'numeric');
});

test('reports ambiguity instead of guessing between two codes', () => {
  assert.equal(findCode('', 'Code 123456 or 654321', /(?<!\d)\d{6}(?!\d)/g).code, null);
});

test('a code in the subject is masked in the subject pattern', () => {
  const subject = '123456 is your verification code for jo@example.com';
  assert.equal(subjectPattern(subject, '123456'), '###### is your verification code for <address>');
});

test('reads expiry sentences in common wordings', () => {
  assert.deepEqual(expiryText('Hi. This code will expire in 10 minutes. Thanks'), { text: 'This code will expire in 10 minutes.', minutes: 10 });
  assert.equal(expiryText('The link is valid for one hour.').minutes, 60);
  assert.equal(expiryText('Use it within 24 hours').minutes, 1440);
  assert.equal(expiryText('No expiry is mentioned here.').minutes, null);
});

test('masks project hosts but keeps provider hosts', () => {
  assert.equal(maskHost('abcdefgh.supabase.co'), '*.supabase.co');
  assert.equal(maskHost('my-app-123.firebaseapp.com'), '*.firebaseapp.com');
  assert.equal(maskHost('accounts.google.com'), 'accounts.google.com');
});

test('chooses the verification link over logos and policy links', () => {
  const links = ['https://example.com/logo.png', 'mailto:help@example.com', 'https://x.supabase.co/auth/v1/verify?token=abc&type=magiclink'];
  assert.match(verificationLink(links), /verify/);
  assert.equal(verificationLink(links, l => l.includes('policy')), '');
});

test('extracts the sender domain and DKIM signing domains', () => {
  assert.equal(domainOf('Clerk <notifications@accounts.dev>'), 'accounts.dev');
  assert.equal(dkimDomains({ 'DKIM-Signature': ['v=1; a=rsa-sha256; d=clerk.dev; s=s1', 'v=1; d=amazonses.com; s=x'] }), 'amazonses.com clerk.dev');
});

test('counts SMS segments for GSM-7 and Unicode text', () => {
  assert.equal(smsSegments('Your code is 123456'), 1);
  assert.equal(smsSegments('x'.repeat(161)), 2);
  assert.equal(smsSegments('Code 123456 ✅'), 1);
  assert.equal(smsSegments('✅'.repeat(71)), 2);
});

test('nearest-rank percentiles', () => {
  const ten = [10, 1, 9, 2, 8, 3, 7, 4, 6, 5];
  assert.equal(percentile(ten, 50), 5);
  assert.equal(percentile(ten, 90), 9);
  assert.equal(percentile([], 50), null);
});

test('reads Authentication-Results and the sending host', () => {
  const headers = {
    'Authentication-Results': 'amazonses.com;\n spf=pass (spfCheck: ok) client-ip=1.2.3.4; envelope-from=x@bounces.example.com;\n dkim=pass header.i=@example.com;\n dkim=pass header.i=@amazonses.com;\n dmarc=pass header.from=example.com;',
    'Received-SPF': 'pass (spfCheck: ok) client-ip=1.2.3.4; helo=a27-1.smtp-out.us-west-2.amazonses.com;'
  };
  assert.deepEqual(authenticationResults(headers), { spf: 'pass', dkim: 'pass:example.com pass:amazonses.com', dmarc: 'pass:example.com' });
  assert.equal(sendingHost(headers), 'amazonses.com');
});

test('ignores digits inside addresses and links, and masks timestamps in subjects', () => {
  const text = 'Sign in as abc1234@example.com at 2026 December 21 23:35 UTC: https://x.example.com/a?oobCode=12345678';
  assert.equal(findCode('', text).code, null);
  assert.equal(findCode('', 'Your code is 123456', false).code, null);
  assert.equal(subjectPattern('Sign in to Demo requested at 2026 December 21 23:35 UTC'), 'Sign in to Demo requested at <date and time>');
});
