import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const framework of ['react-email', 'mjml', 'maizzle']) {
  const dir = framework + '-device-previews/' + (framework === 'maizzle' ? 'dist' : 'out');
  for (const template of ['reset-password', 'confirm-email']) {
    const path = dir + '/' + template + '.html';
    const html = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    const body = html.split(/<body[^>]*>/i).at(-1).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    assert.doesNotMatch(body, /\bundefined\b|\{\{.*?\}\}/, path);
    assert.match(body, /Hi Alex/, path);
    assert.match(html, /href=["']https:\/\/example\.com/i, path);
    if (template === 'reset-password') {
      assert.match(body, /Choose a new password/, path);
      assert.match(body, /expires in 30 minutes/, path);
    } else {
      assert.match(body, /Confirm your email address/, path);
    }
    console.log('PASS', path);
  }
}
