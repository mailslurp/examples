// Offline checks of the target summary, the gate and the text report. Run with: npm test
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DevicePreviewTargetDto } from 'mailslurp-client';
import { decide, formatAudit, formatFileReport, formatTable, overall, resourceHintUrls, summarizeAudit, toTargetRow } from '../src/report.ts';
import type { FilePreview } from '../src/report.ts';
import { analysis, target } from './fixtures.ts';

const gate = { failOnIncomplete: false, failOnAudit: true };
const ready = toTargetRow(target({ id: 'a' }), { screenshotFile: 'outlook_classic.png' });
const darkReady = toTargetRow(target({ id: 'b', clientProfile: 'ios_mail', platform: 'ios', colorScheme: 'dark' }), { screenshotFile: 'ios_mail_dark.png' });
const failed = toTargetRow(target({ id: 'c', clientProfile: 'gmail_android', platform: 'android', status: 'TIMED_OUT' as DevicePreviewTargetDto['status'], failureCode: 'CAPTURE_TIMEOUT', primaryScreenshotId: null }));
const healthy = summarizeAudit(analysis({}));
const brokenLink = summarizeAudit(analysis({ brokenLinks: [{ url: 'https://example.com/missing', statusCode: 404, message: 'Not found' }] }));

function preview(overrides: Partial<FilePreview>): FilePreview {
  return {
    file: 'out/confirm-email.html', kind: 'html', subject: 'Confirm your email address', runId: 'r1', runStatus: 'COMPLETE',
    reportUrl: 'https://app.mailslurp.com/device-previews/r1', share: null, rows: [ready], audit: healthy,
    decision: decide([ready], healthy, gate), ...overrides,
  };
}

test('names real client profiles and reads dark mode from the suffix', () => {
  const iphoneDark = toTargetRow(target({ clientProfile: 'ios_mail_physical_device_dark', platform: null, colorScheme: null }));
  assert.deepEqual([iphoneDark.client, iphoneDark.platform, iphoneDark.appearance], ['Apple Mail', 'iPhone', 'dark']);
  const classic = toTargetRow(target({ clientProfile: 'outlook_classic_windows', platform: null, colorScheme: null }));
  assert.deepEqual([classic.client, classic.platform, classic.appearance], ['Outlook (classic)', 'Windows', 'light']);
});

test('summarizes a target into a readable row and keeps the screenshot references', () => {
  assert.equal(ready.client, 'outlook classic');
  assert.equal(ready.screenshotId, 's1');
  assert.equal(darkReady.appearance, 'dark');
  assert.equal(failed.status, 'TIMED_OUT');
  assert.equal(failed.screenshotFile, null);
  assert.equal(failed.screenshotId, null);
  const shared = toTargetRow(target({}), { screenshotId: 's9', imageUrl: 'https://api.example/share/t/screenshots/s9/image' });
  assert.equal(shared.screenshotId, 's9');
  assert.equal(shared.imageUrl, 'https://api.example/share/t/screenshots/s9/image');
});

test('fails with exit 1 when Email Audit finds a broken link', () => {
  const decision = decide([ready, darkReady], brokenLink, gate);
  assert.equal(decision.exitCode, 1);
  assert.match(decision.message, /1 broken link\./);
});

test('reports broken links without failing when fail-on-audit is off', () => {
  const decision = decide([ready], brokenLink, { ...gate, failOnAudit: false });
  assert.equal(decision.exitCode, 0);
  assert.match(decision.message, /Email Audit found 1 broken link; fail-on-audit is off/);
});

test('passes when clients rendered and the audit is clean, and reports clients that did not render', () => {
  assert.equal(decide([ready, darkReady], healthy, gate).exitCode, 0);
  const partial = decide([ready, failed], healthy, gate);
  assert.equal(partial.exitCode, 0);
  assert.match(partial.message, /1 didn't render/);
  assert.equal(decide([ready, failed], healthy, { ...gate, failOnIncomplete: true }).exitCode, 2);
});

test('exits 2 when nothing rendered', () => {
  assert.equal(decide([failed], healthy, gate).exitCode, 2);
  assert.equal(decide([], null, gate).exitCode, 2);
});

test('skipping the audit leaves the render result', () => {
  assert.equal(decide([ready], null, gate).exitCode, 0);
});

test('the overall result is the worst file result and names the failing files', () => {
  assert.equal(overall([]).exitCode, 3);
  assert.equal(overall([preview({}), preview({ file: 'out/reset-password.html' })]).exitCode, 0);
  const mixed = overall([
    preview({}),
    preview({ file: 'out/reset-password.html', decision: decide([ready], brokenLink, gate) }),
    preview({ file: 'out/receipt.html', decision: decide([failed], healthy, gate) }),
  ]);
  assert.equal(mixed.exitCode, 2);
  assert.match(mixed.message, /out\/reset-password\.html: Email Audit found 1 broken link\./);
  assert.match(mixed.message, /out\/receipt\.html: None of the 1 clients rendered/);
});

test('formats the table and the text report', () => {
  const table = formatTable([failed, ready, darkReady]);
  assert.match(table, /gmail android\s+android\s+light\s+TIMED_OUT \(CAPTURE_TIMEOUT\)\s+-/);
  assert.match(table, /ios mail\s+ios\s+dark\s+READY\s+ios_mail_dark\.png/);
  const report = formatFileReport(preview({ share: { url: 'https://share.example/x', expiresAt: null } }));
  assert.match(report, /^out\/confirm-email\.html \(Confirm your email address\)/);
  assert.match(report, /PASS: 1 of 1 clients rendered\. Email Audit found no broken links or images\./);
  assert.match(report, /Screenshots for review \(no login needed\): https:\/\/share\.example\/x/);
});

// The head of Maizzle's default layout, which Email Audit reports as two broken links.
const maizzleHead = `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous">
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&amp;display=swap" rel="stylesheet" media="screen">`;

test('finds preconnect and dns-prefetch hints, but not links, images or stylesheets', () => {
  const html = `${maizzleHead}<link rel='dns-prefetch' href='https://cdn.example.com/'>
    <link rel="preconnect" href="https://example.com"><a href="https://example.com/">Home</a>
    <link rel="preload" href="https://cdn.example.com/hero.png">`;
  assert.deepEqual([...resourceHintUrls(html)].sort(), ['https://cdn.example.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com']);
});

test('does not count a 404 on a preconnect hint as a broken link', () => {
  const audit = summarizeAudit(analysis({
    status: 'WARNING' as never,
    brokenLinks: [
      { url: 'https://fonts.googleapis.com', statusCode: 404, message: 'Not found' },
      { url: 'https://fonts.gstatic.com', statusCode: 404, message: 'Not found' },
    ],
  }), `<html><head>${maizzleHead}</head><body><a href="https://example.com/">Confirm</a></body></html>`);
  assert.deepEqual(audit.brokenLinks, []);
  assert.deepEqual(audit.ignoredLinks, ['https://fonts.googleapis.com (404)', 'https://fonts.gstatic.com (404)']);
  assert.equal(decide([ready], audit, gate).exitCode, 0);
  assert.match(formatAudit(audit), /not counted: https:\/\/fonts\.googleapis\.com \(404\) is a preconnect or dns-prefetch hint, not a link/);

  // A real link to the same address still counts, and so does every link when no HTML is given.
  const linked = summarizeAudit(analysis({ brokenLinks: [{ url: 'https://fonts.googleapis.com', statusCode: 404, message: 'Not found' }] }),
    `${maizzleHead}<a href="https://fonts.googleapis.com">Fonts</a>`);
  assert.equal(linked.brokenLinks.length, 1);
  assert.equal(summarizeAudit(analysis({ brokenLinks: [{ url: 'https://fonts.googleapis.com', statusCode: 404, message: 'Not found' }] })).brokenLinks.length, 1);
});

test('lists links the audit did not check, with its reason, without counting them as broken', () => {
  const audit = summarizeAudit(analysis({
    brokenLinks: [{ url: '#', statusCode: null, message: "Placeholder link (#). It doesn't go anywhere until you add the real address.", kind: 'PLACEHOLDER' }],
    uncheckedLinks: [
      { url: 'https://www.instagram.com/shop', statusCode: 429, message: "The site limited automated requests (429), so it couldn't be checked.", kind: 'NOT_VERIFIED' },
      { url: '{{unsubscribe_url}}', statusCode: null, message: 'Contains a personalization tag that your email platform fills in when it sends.', kind: 'NOT_CHECKED' },
    ],
  } as never));
  assert.deepEqual(audit.brokenLinks, ["#: Placeholder link (#). It doesn't go anywhere until you add the real address."]);
  assert.deepEqual(audit.uncheckedLinks, [
    "https://www.instagram.com/shop: The site limited automated requests (429), so it couldn't be checked.",
    '{{unsubscribe_url}}: Contains a personalization tag that your email platform fills in when it sends.',
  ]);
  assert.deepEqual(audit.uncheckedImages, []);
  assert.match(formatAudit(audit), /not checked: https:\/\/www\.instagram\.com\/shop: The site limited/);
});

test('an audit from an API without unchecked lists reports none', () => {
  assert.deepEqual(healthy.uncheckedLinks, []);
  assert.deepEqual(healthy.uncheckedImages, []);
});

