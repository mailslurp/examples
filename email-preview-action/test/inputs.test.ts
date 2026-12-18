// Inputs, file matching and the small parsing helpers.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { parseBoolean, parseNumber, resolveEmailFiles, splitList } from '../src/inputs.ts';
import { outputFolders, subjectFromEml, subjectFromFileName, titleFromHtml, tokenFromShareUrl } from '../src/preview.ts';

function project(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-preview-'));
  for (const file of ['out/confirm-email.html', 'out/reset-password.html', 'out/notes.txt', 'out/nested/receipt.html', 'mail/welcome.eml', 'node_modules/pkg/out/x.html']) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), 'x');
  }
  return dir;
}

test('splits newline and comma separated lists', () => {
  assert.deepEqual(splitList('out/*.html\n mail/*.eml ,  \n'), ['out/*.html', 'mail/*.eml']);
  assert.deepEqual(splitList(''), []);
});

test('parses booleans and numbers strictly', () => {
  assert.equal(parseBoolean('', true), true);
  assert.equal(parseBoolean('FALSE', true), false);
  assert.equal(parseBoolean('yes', false), true);
  assert.throws(() => parseBoolean('maybe', true), /Expected true or false/);
  assert.equal(parseNumber('', 600, 'timeout-seconds'), 600);
  assert.equal(parseNumber('120', 600, 'timeout-seconds'), 120);
  assert.throws(() => parseNumber('0', 600, 'timeout-seconds', 1), /timeout-seconds must be a number of at least 1/);
  assert.throws(() => parseNumber('ten', 600, 'timeout-seconds'), /must be a number/);
});

test('matches globs, folders and files, keeping only email files outside node_modules', () => {
  const dir = project();
  assert.deepEqual(resolveEmailFiles(['out/*.html'], dir).map(email => email.file), ['out/confirm-email.html', 'out/reset-password.html']);
  assert.deepEqual(resolveEmailFiles(['out'], dir).map(email => email.file), ['out/confirm-email.html', 'out/reset-password.html']);
  assert.deepEqual(resolveEmailFiles(['**/*.html'], dir).map(email => email.file), ['out/confirm-email.html', 'out/nested/receipt.html', 'out/reset-password.html']);
  assert.deepEqual(resolveEmailFiles(['mail/welcome.eml', 'out/confirm-email.html', 'out/*.html'], dir), [
    { file: 'mail/welcome.eml', kind: 'eml' },
    { file: 'out/confirm-email.html', kind: 'html' },
    { file: 'out/reset-password.html', kind: 'html' },
  ]);
  assert.deepEqual(resolveEmailFiles(['dist/*.html', 'out/notes.txt'], dir), []);
});

test('reads the subject from the HTML title, the EML headers or the file name', () => {
  assert.equal(titleFromHtml('<html><head><title>\n  Reset your password &amp; sign in\n</title></head></html>'), 'Reset your password & sign in');
  assert.equal(titleFromHtml('<html><body>No title</body></html>'), null);
  assert.equal(subjectFromEml('From: a@example.com\r\nSubject: Your receipt\r\n  for order 42\r\n\r\nSubject: not this'), 'Your receipt for order 42');
  assert.equal(subjectFromFileName('out/reset-password.html'), 'Reset password');
});

test('names one output folder per email and keeps the names unique', () => {
  const folders = outputFolders([
    { file: 'out/confirm-email.html', kind: 'html' },
    { file: 'legacy/confirm-email.html', kind: 'html' },
    { file: 'mail/Welcome Back.eml', kind: 'eml' },
  ]);
  assert.deepEqual([...folders.values()], ['confirm-email', 'confirm-email-2', 'welcome-back']);
});

test('reads the token from a share URL', () => {
  assert.equal(tokenFromShareUrl('https://api.mailslurp.com/emails/device-previews/share/dpsh_abc123/preview'), 'dpsh_abc123');
  assert.equal(tokenFromShareUrl('https://example.com/'), null);
});
