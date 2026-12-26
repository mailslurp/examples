import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hostedPair, requireSeparate } from './previews.js';
const env = {
  PREVIEW_A: 'https://feature-a.vercel.app', PREVIEW_B: 'https://feature-b.vercel.app',
  SUPABASE_A: 'https://first.supabase.co', SUPABASE_B: 'https://second.supabase.co',
  INBOX_A: 'first', INBOX_B: 'second', SENDER_A: 'a@example.test', SENDER_B: 'b@example.test'
};

test('accepts two distinct preview origins and projects', () => requireSeparate(hostedPair(env)));
for (const key of ['PREVIEW', 'SUPABASE', 'INBOX', 'SENDER']) {
  test('rejects a shared ' + key, () => {
    assert.throws(() => requireSeparate(hostedPair({ ...env, [key + '_B']: env[key + '_A'] })));
  });
}
for (const origin of ['http://a.vercel.app', 'https://a.vercel.app.example.com', 'https://a.vercel.app/callback']) {
  test('rejects ' + origin, () => assert.throws(() => hostedPair({ ...env, PREVIEW_A: origin })));
}
