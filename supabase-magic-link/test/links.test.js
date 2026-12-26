import { test } from 'node:test';
import assert from 'node:assert/strict';
import { verificationLink, messageLinks } from './links.js';
const project = 'https://example.supabase.co';
const callback = 'http://localhost:3000/';
const good = new URL('/auth/v1/verify', project);
good.search = new URLSearchParams({type:'signup',token:'example',redirect_to:callback});
test('selects the unique verification link from the signup email', () => {
  assert.equal(verificationLink(['mailto:help@example.org', good.href, good.href],project,callback), good.href);
});
for (const [name, change] of Object.entries({
  'wrong provider': url => { url.hostname = 'other.example'; },
  'wrong callback': url => url.searchParams.set('redirect_to','https://another.example/'),
  'wrong action': url => url.searchParams.set('type','recovery'),
  'missing token': url => url.searchParams.delete('token')
})) {
  test('rejects ' + name, () => {
    const url = new URL(good);
    change(url);
    assert.throws(() => verificationLink([url.href],project,callback));
  });
}

test('rejects ambiguous tokens, duplicate redirects and mixed actions', () => {
  for (const key of ['token', 'redirect_to', 'type']) {
    const link = new URL(good);
    link.searchParams.append(key, 'other');
    assert.throws(() => verificationLink([link.href], project, callback));
  }
  assert.throws(() => verificationLink([good.href], project, callback, ['magiclink']));
});

test('only follows a recovery action when explicitly requested', () => {
  const recovery = new URL(good);
  recovery.searchParams.set('type', 'recovery');
  assert.equal(verificationLink([recovery.href], project, callback, ['recovery']), recovery.href);
});

test('parses escaped hrefs and ignores non-links', () => {
  const html = '<p>https://example.org</p><a href="https://example.org/verify?a=1&amp;b=2">Open</a>';
  assert.deepEqual(messageLinks(html), ['https://example.org/verify?a=1&b=2']);
});

test('two different matching links are ambiguous', () => {
  const other = new URL(good);
  other.searchParams.set('token', 'another');
  assert.throws(() => verificationLink([good.href, other.href], project, callback));
});
