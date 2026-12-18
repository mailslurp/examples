// Runs the action in-process with the inputs GitHub would set, a pull request event and a fake
// fetch that answers for the MailSlurp API, the screenshot storage and the GitHub API. Nothing is
// sent over the network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runAction } from '../src/action.ts';
import { commentMarker } from '../src/comment.ts';

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: any;
}

const PNG = Buffer.from('89504e470d0a1a0a', 'hex');
const now = new Date().toISOString();

function run(runId: string, status = 'CAPTURING') {
  return { runId, sourceType: 'RAW_UPLOAD', status, targetCount: 2, screenshotCount: status === 'COMPLETE' ? 1 : 0, createdAt: now, updatedAt: now };
}

function analysis(brokenLinks: object[]) {
  return {
    status: brokenLinks.length > 0 ? 'FAILED' : 'HEALTHY', healthScore: brokenLinks.length > 0 ? 60 : 95, totalChecks: 10, passingChecks: 9, failingChecks: 1,
    detectedLinks: 2, checkedLinks: 2, detectedImages: 0, checkedImages: 0, linkIssueCount: brokenLinks.length, imageIssueCount: 0,
    spellingIssueCount: 0, brokenLinks, brokenImages: [], spellingIssues: [], compatibilityWarningCount: 0, compatibilityNotSupportedCount: 0,
    compatibilityUnknownCount: 0, htmlErrorCount: 0, htmlWarningCount: 0, htmlInfoCount: 0, reputationFailureCount: 0,
    attachmentMentionIssueCount: 0, externalCheckSkippedCount: 0, insights: ['No broken links detected in checked URLs.'],
  };
}

// A fake fetch for one action run. Each import gets its own run; the HTML whose name contains
// "broken" gets a broken link from the audit. GitHub holds the comments passed in.
function fakeServices(existingComments: { id: number; body: string }[] = []) {
  const calls: Call[] = [];
  const comments = [...existingComments];
  let runs = 0;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method ?? 'GET', url: url.toString(), headers, body });
    const route = `${init.method ?? 'GET'} ${url.host}${url.pathname}`;
    let match: RegExpMatchArray | null;

    if (route === 'POST api.mailslurp.com/emails/device-previews/import/html' || route === 'POST api.mailslurp.com/emails/device-previews/import') {
      runs += 1;
      return json({ created: true, run: run(`run-${runs}`) }, 201);
    }
    if ((match = route.match(/^GET api\.mailslurp\.com\/emails\/device-previews\/(run-\d)\/wait$/))) {
      return json({ timedOut: false, run: run(match[1], 'PARTIAL_COMPLETE') });
    }
    if ((match = route.match(/^GET api\.mailslurp\.com\/emails\/device-previews\/(run-\d)\/results$/))) {
      const runId = match[1];
      return json({
        run: run(runId, 'PARTIAL_COMPLETE'),
        targets: [
          { id: `${runId}-t1`, runId, creditCost: 1, clientProfile: 'ios_mail_physical_device_dark', status: 'READY', primaryScreenshotId: `${runId}-s1`, createdAt: now, updatedAt: now },
          { id: `${runId}-t2`, runId, creditCost: 1, clientProfile: 'gmail_android_emulator', status: 'TIMED_OUT', failureCode: 'CAPTURE_TIMEOUT', createdAt: now, updatedAt: now },
        ],
        screenshots: [{
          screenshotId: `${runId}-s1`, runId, targetId: `${runId}-t1`, isPrimary: true, displayOrder: 0,
          accessUrl: `https://storage.example/${runId}.png?X-Amz-Expires=1800`, createdAt: now, updatedAt: now,
        }],
      });
    }
    if ((match = route.match(/^POST api\.mailslurp\.com\/emails\/device-previews\/(run-\d)\/share-links$/))) {
      const token = `dpsh_${match[1].replace('-', '')}`;
      return json({
        id: `share-${match[1]}`, runId: match[1], tokenPrefix: token.slice(0, 8), token, accessCount: 0, createdAt: now, updatedAt: now,
        shareUrl: `https://api.mailslurp.com/emails/device-previews/share/${token}/preview`, expiresAt: body.expiresAt,
      }, 201);
    }
    if ((match = route.match(/^GET api\.mailslurp\.com\/emails\/device-previews\/(run-\d)\/source-email$/))) {
      return json({ subject: 'Your receipt', from: 'receipts@example.com', to: ['a@example.com'], cc: [], bcc: [], html: '<p>Receipt</p>', text: 'Receipt' });
    }
    if (route === 'POST api.mailslurp.com/email-audits') {
      const broken = String(body.subject).includes('broken') ? [{ url: 'https://example.com/missing', statusCode: 404, message: 'Not found' }] : [];
      return json({ id: `audit-${calls.length}`, userId: 'u1', analysis: analysis(broken), createdAt: now, updatedAt: now }, 201);
    }
    if (url.host === 'storage.example') return new Response(PNG, { status: 200, headers: { 'Content-Type': 'image/png' } });

    if (route === 'GET github.test/repos/acme/app/issues/12/comments') return json(comments);
    if (route === 'POST github.test/repos/acme/app/issues/12/comments') {
      const comment = { id: 700 + comments.length, body: body.body, html_url: `https://github.com/acme/app/pull/12#issuecomment-${700 + comments.length}` };
      comments.push(comment);
      return json(comment, 201);
    }
    if ((match = route.match(/^PATCH github\.test\/repos\/acme\/app\/issues\/comments\/(\d+)$/))) {
      const comment = comments.find(item => item.id === Number(match![1]))!;
      comment.body = body.body;
      return json({ ...comment, html_url: `https://github.com/acme/app/pull/12#issuecomment-${comment.id}` });
    }
    return json({ message: `No fake for ${route}` }, 404);
  }) as typeof fetch;

  return { fetchImpl, calls, comments };
}

function workspace(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-preview-action-'));
  for (const [file, content] of Object.entries(files)) {
    fs.mkdirSync(path.join(dir, path.dirname(file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), content);
  }
  fs.writeFileSync(path.join(dir, 'event.json'), JSON.stringify({ pull_request: { number: 12, head: { sha: 'feedfacecafebeef0000' } } }));
  return dir;
}

function actionEnv(dir: string, inputs: Record<string, string>) {
  return {
    'INPUT_API-KEY': 'test-api-key',
    'INPUT_GITHUB-TOKEN': 'test-github-token',
    'INPUT_TIMEOUT-SECONDS': '60',
    INPUT_RETRY: 'false',
    ...Object.fromEntries(Object.entries(inputs).map(([name, value]) => [`INPUT_${name.toUpperCase()}`, value])),
    GITHUB_REPOSITORY: 'acme/app',
    GITHUB_SHA: '1111111111111111111111111111111111111111',
    GITHUB_RUN_ID: '42',
    GITHUB_API_URL: 'http://github.test',
    GITHUB_EVENT_PATH: path.join(dir, 'event.json'),
    GITHUB_OUTPUT: path.join(dir, 'outputs.txt'),
    GITHUB_STEP_SUMMARY: path.join(dir, 'summary.md'),
  };
}

function readOutputs(file: string): Record<string, string> {
  const outputs: Record<string, string> = {};
  const pattern = /^([\w-]+)<<(EOF_\w+)\n([\s\S]*?)\n\2\n/gm;
  for (const match of fs.readFileSync(file, 'utf8').matchAll(pattern)) outputs[match[1]] = match[3];
  return outputs;
}

test('renders HTML and EML files, writes outputs and the summary, and creates the pull request comment', async t => {
  t.mock.method(console, 'log', () => {});
  const dir = workspace({
    'emails/out/confirm-email.html': '<html><head><title>Confirm your email address</title></head><body><a href="https://example.com/">Confirm</a></body></html>',
    'emails/out/receipt.eml': 'Subject: Your receipt\r\nFrom: receipts@example.com\r\n\r\nReceipt',
  });
  const services = fakeServices([{ id: 1, body: 'Please check dark mode' }]);
  const code = await runAction(actionEnv(dir, { files: 'emails/out/*.html\nemails/out/*.eml' }), { fetch: services.fetchImpl, cwd: dir });

  assert.equal(code, 0);
  const imports = services.calls.filter(call => call.url.includes('/emails/device-previews/import'));
  assert.equal(imports.length, 2);
  assert.ok(imports.every(call => call.headers['x-api-key'] === 'test-api-key'));
  const htmlImport = imports.find(call => call.url.endsWith('/import/html'))!;
  assert.equal(htmlImport.body.subject, 'Confirm your email address');
  assert.deepEqual(htmlImport.body.options, { allTargets: true });
  const emlImport = imports.find(call => call.url.endsWith('/import'))!;
  assert.equal(Buffer.from(emlImport.body.rawEmailBase64, 'base64').toString(), 'Subject: Your receipt\r\nFrom: receipts@example.com\r\n\r\nReceipt');
  // The EML file is audited with the HTML that MailSlurp read from it.
  assert.ok(services.calls.some(call => call.url.endsWith('/source-email')));

  const outputs = readOutputs(path.join(dir, 'outputs.txt'));
  assert.equal(outputs.passed, 'true');
  assert.deepEqual(outputs['run-ids'].split('\n').sort(), ['run-1', 'run-2']);
  assert.equal(outputs['share-urls'].split('\n').length, 2);
  assert.equal(outputs['report-file'], 'email-previews/report.json');
  assert.deepEqual(JSON.parse(outputs.results).map((result: { file: string }) => result.file), ['emails/out/confirm-email.html', 'emails/out/receipt.eml']);

  const report = JSON.parse(fs.readFileSync(path.join(dir, 'email-previews/report.json'), 'utf8'));
  assert.equal(report.emails.length, 2);
  assert.ok(fs.existsSync(path.join(dir, 'email-previews/confirm-email/ios_mail_physical_device_dark.png')));
  assert.ok(fs.existsSync(path.join(dir, 'email-previews/receipt/results.json')));
  assert.match(fs.readFileSync(path.join(dir, 'summary.md'), 'utf8'), /^## Email device previews/);

  // The share link is labelled with the pull request's head commit, not the merge commit.
  const share = services.calls.find(call => call.url.endsWith('/share-links'))!;
  assert.match(share.body.label, /^CI feedfac /);

  assert.equal(services.comments.length, 2);
  const comment = services.comments[1].body;
  assert.ok(comment.startsWith(`${commentMarker('')}\n## Email device previews`));
  assert.match(comment, /<img src="https:\/\/api\.mailslurp\.com\/emails\/device-previews\/share\/dpsh_run1\/screenshots\/run-1-s1\/image"/);
  assert.match(comment, /\| Gmail \| Android \| light \| TIMED_OUT \(CAPTURE_TIMEOUT\) \| - \|/);
  assert.match(comment, /Rendered from commit feedfac\./);
  assert.match(comment, /\[workflow run\]\(https:\/\/github\.com\/acme\/app\/actions\/runs\/42\)/);
  assert.doesNotMatch(comment, /storage\.example|X-Amz/);
  const post = services.calls.find(call => call.method === 'POST' && call.url.startsWith('http://github.test'))!;
  assert.equal(post.headers.authorization, 'Bearer test-github-token');
});

test('fails on a broken link, sets passed to false and updates the existing comment', async t => {
  t.mock.method(console, 'log', () => {});
  const dir = workspace({ 'out/broken-reset.html': '<html><head><title>broken reset</title></head><body>Reset</body></html>' });
  const marker = commentMarker('');
  const services = fakeServices([{ id: 5, body: `${marker}\nprevious run` }]);
  const code = await runAction(actionEnv(dir, { files: 'out', 'share-link': 'false' }), { fetch: services.fetchImpl, cwd: dir });

  assert.equal(code, 1);
  assert.equal(readOutputs(path.join(dir, 'outputs.txt')).passed, 'false');
  assert.ok(!services.calls.some(call => call.url.endsWith('/share-links')));
  assert.equal(services.comments.length, 1);
  assert.ok(services.calls.some(call => call.method === 'PATCH' && call.url === 'http://github.test/repos/acme/app/issues/comments/5'));
  assert.match(services.comments[0].body, /\*\*Failed:\*\* out\/broken-reset\.html: Email Audit found 1 broken link\./);
  assert.match(services.comments[0].body, /Share links are off/);
  assert.doesNotMatch(services.comments[0].body, /<img/);
});

test('does not comment outside pull requests, and fails clearly without an API key or files', async t => {
  t.mock.method(console, 'log', () => {});
  const dir = workspace({ 'out/confirm-email.html': '<html><head><title>Confirm</title></head></html>' });
  fs.writeFileSync(path.join(dir, 'event.json'), JSON.stringify({ ref: 'refs/heads/master' }));
  const services = fakeServices();
  assert.equal(await runAction(actionEnv(dir, { files: 'out/*.html' }), { fetch: services.fetchImpl, cwd: dir }), 0);
  assert.ok(!services.calls.some(call => call.url.startsWith('http://github.test')));

  assert.equal(await runAction({ ...actionEnv(dir, { files: 'out/*.html' }), 'INPUT_API-KEY': '' }, { fetch: services.fetchImpl, cwd: dir }), 1);
  assert.equal(await runAction(actionEnv(dir, { files: 'dist/*.html' }), { fetch: services.fetchImpl, cwd: dir }), 1);
});
