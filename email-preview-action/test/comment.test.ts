// The Markdown report and the pull request comment. The create and update tests run the real
// GitHub client against a local server that stands in for the GitHub API.
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import type { DevicePreviewTargetDto } from 'mailslurp-client';
import { buildComment, commentMarker, createGitHubClient, formatMarkdown, pullRequestNumber, upsertComment } from '../src/comment.ts';
import { decide, overall, summarizeAudit, toTargetRow } from '../src/report.ts';
import type { FilePreview } from '../src/report.ts';
import { analysis, target } from './fixtures.ts';

const gate = { failOnIncomplete: false, failOnAudit: true };
const image = (id: string) => `https://api.mailslurp.com/emails/device-previews/share/dpsh_abc/screenshots/${id}/image`;
const rows = [
  toTargetRow(target({ id: 'a', clientProfile: 'ios_mail_physical_device_dark', primaryScreenshotId: 's1' }), { screenshotFile: 'ios_mail_physical_device_dark.png', imageUrl: image('s1') }),
  toTargetRow(target({ id: 'b', clientProfile: 'outlook_classic_windows', primaryScreenshotId: 's2' }), { screenshotFile: 'outlook_classic_windows.png', imageUrl: image('s2') }),
  toTargetRow(target({ id: 'c', clientProfile: 'gmail_android_emulator', status: 'TIMED_OUT' as DevicePreviewTargetDto['status'], failureCode: 'CAPTURE_TIMEOUT', primaryScreenshotId: null })),
];
const healthy = summarizeAudit(analysis({}));
const broken = summarizeAudit(analysis({ status: 'FAILED' as never, brokenLinks: [{ url: 'https://example.com/404', statusCode: 404, message: 'Not found' }] }));

function preview(overrides: Partial<FilePreview>): FilePreview {
  return {
    file: 'out/confirm-email.html', kind: 'html', subject: 'Confirm your email address', runId: 'r1', runStatus: 'COMPLETE',
    reportUrl: 'https://app.mailslurp.com/device-previews/r1',
    share: { url: 'https://api.mailslurp.com/emails/device-previews/share/dpsh_abc/preview', expiresAt: '2027-03-18T01:02:03.000Z' },
    rows, audit: healthy, decision: decide(rows, healthy, gate), ...overrides,
  };
}

test('one email: results table with thumbnails served through the share link, and when they stop loading', () => {
  const previews = [preview({})];
  const markdown = formatMarkdown(previews, { decision: overall(previews), commitSha: 'abcdef1234567', runUrl: 'https://github.com/o/r/actions/runs/1' });
  assert.match(markdown, /^## Email device previews/);
  assert.match(markdown, /\*\*Passed:\*\* 1 email rendered and passed\./);
  assert.match(markdown, /<details open><summary><code>out\/confirm-email\.html<\/code>: Confirm your email address<\/summary>/);
  assert.match(markdown, /\| Apple Mail \| iPhone \| dark \| READY \| <a href="https:\/\/api\.mailslurp\.com\/emails\/device-previews\/share\/dpsh_abc\/screenshots\/s1\/image"><img src="[^"]+s1\/image" width="100" alt="Apple Mail on iPhone, dark mode"><\/a> \|/);
  assert.match(markdown, /\| Gmail \| Android \| light \| TIMED_OUT \(CAPTURE_TIMEOUT\) \| - \|/);
  assert.match(markdown, /\[Open every screenshot\]\(https:\/\/api\.mailslurp\.com\/emails\/device-previews\/share\/dpsh_abc\/preview\) \(no login needed\)/);
  assert.match(markdown, /Rendered from commit abcdef1\. Screenshots load through the share link until 2027-03-18\./);
  // The signed S3 URLs expire within the hour, so they must never end up in the comment.
  assert.doesNotMatch(markdown, /X-Amz-|amazonaws/);
  // No overview table for a single email.
  assert.doesNotMatch(markdown, /\| Email \| Result \|/);
});

test('several emails: an overview table, failed emails open and passed emails collapsed', () => {
  const previews = [
    preview({}),
    preview({ file: 'out/reset-password.html', subject: 'Reset your password', audit: broken, decision: decide(rows, broken, gate) }),
  ];
  const markdown = formatMarkdown(previews, { decision: overall(previews) });
  assert.match(markdown, /\*\*Failed:\*\* out\/reset-password\.html: Email Audit found 1 broken link\./);
  assert.match(markdown, /\| `out\/confirm-email\.html` \| Passed \| 2 of 3 \| 0 \| \[Open\]\(/);
  assert.match(markdown, /\| `out\/reset-password\.html` \| Failed \| 2 of 3 \| 1 \| \[Open\]\(/);
  assert.match(markdown, /<details><summary><code>out\/confirm-email\.html<\/code>/);
  assert.match(markdown, /<details open><summary><code>out\/reset-password\.html<\/code>/);
  assert.match(markdown, /- `https:\/\/example\.com\/404 \(404\)`/);
});

test('without share links the comment lists the saved files instead of thumbnails', () => {
  const plain = rows.map(row => ({ ...row, imageUrl: null }));
  const previews = [preview({ share: null, rows: plain })];
  const markdown = formatMarkdown(previews, { decision: overall(previews) });
  assert.match(markdown, /\| Apple Mail \| iPhone \| dark \| READY \| `ios_mail_physical_device_dark\.png` \|/);
  assert.match(markdown, /Share links are off, so screenshots are only in the workflow artifact and in MailSlurp\./);
  assert.doesNotMatch(markdown, /<img/);
});

test('an email that could not be rendered still gets a section', () => {
  const previews = [preview({ runId: null, reportUrl: null, share: null, rows: [], audit: null, decision: { exitCode: 3, message: 'Could not start the render: MailSlurp API error 401: Unauthorized' } })];
  const markdown = formatMarkdown(previews, { decision: overall(previews) });
  assert.match(markdown, /\*\*Failed:\*\* out\/confirm-email\.html: Could not start the render: MailSlurp API error 401: Unauthorized/);
  assert.doesNotMatch(markdown, /\| Client \|/);
});

test('escapes HTML and table characters from file names and subjects', () => {
  const previews = [preview({ subject: 'Your <b>receipt</b> | order 42' })];
  const markdown = formatMarkdown(previews, { decision: overall(previews) });
  assert.match(markdown, /Your &lt;b&gt;receipt&lt;\/b&gt; \| order 42<\/summary>/);
});

test('the comment starts with the marker and drops thumbnails when it would be too long', () => {
  const marker = commentMarker('');
  assert.equal(marker, '<!-- mailslurp-email-preview -->');
  assert.equal(commentMarker('react email'), '<!-- mailslurp-email-preview:react-email -->');
  const short = buildComment([preview({})], { decision: { exitCode: 0, message: 'ok' } }, marker);
  assert.ok(short.startsWith(`${marker}\n## Email device previews`));
  assert.match(short, /<img /);
  const many = Array.from({ length: 120 }, (_, n) => preview({ file: `out/email-${n}.html` }));
  const long = buildComment(many, { decision: overall(many) }, marker);
  assert.ok(long.length <= 65_536);
  assert.ok(long.startsWith(marker));
  assert.doesNotMatch(long, /<img /);
});

test('reads the pull request number from pull_request and issue_comment events', () => {
  assert.equal(pullRequestNumber({ pull_request: { number: 7 } }), 7);
  assert.equal(pullRequestNumber({ issue: { number: 9, pull_request: { url: 'x' } } }), 9);
  assert.equal(pullRequestNumber({ issue: { number: 9 } }), null);
  assert.equal(pullRequestNumber({ ref: 'refs/heads/master' }), null);
  assert.equal(pullRequestNumber(null), null);
});

interface Recorded {
  method: string;
  url: string;
  authorization: string | undefined;
  body: unknown;
}

// A stand-in for the GitHub issue comments API, holding comments for pull request 12.
async function mockGitHub(existing: { id: number; body: string }[]) {
  const comments = [...existing];
  const requests: Recorded[] = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : undefined;
      requests.push({ method: req.method!, url: req.url!, authorization: req.headers.authorization, body });
      const url = new URL(req.url!, 'http://localhost');
      const send = (status: number, payload: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(payload));
      };
      if (req.method === 'GET' && url.pathname === '/repos/acme/app/issues/12/comments') {
        const page = Number(url.searchParams.get('page') ?? 1);
        const perPage = Number(url.searchParams.get('per_page') ?? 30);
        return send(200, comments.slice((page - 1) * perPage, page * perPage));
      }
      if (req.method === 'POST' && url.pathname === '/repos/acme/app/issues/12/comments') {
        const comment = { id: 1000 + comments.length, body: body.body, html_url: `https://github.com/acme/app/pull/12#issuecomment-${1000 + comments.length}` };
        comments.push(comment);
        return send(201, comment);
      }
      const match = url.pathname.match(/^\/repos\/acme\/app\/issues\/comments\/(\d+)$/);
      if (req.method === 'PATCH' && match) {
        const comment = comments.find(item => item.id === Number(match[1]));
        if (!comment) return send(404, { message: 'Not Found' });
        comment.body = body.body;
        return send(200, { ...comment, html_url: `https://github.com/acme/app/pull/12#issuecomment-${comment.id}` });
      }
      send(404, { message: 'Not Found' });
    });
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return { apiUrl: `http://127.0.0.1:${port}`, comments, requests, close: () => new Promise(resolve => server.close(resolve)) };
}

test('creates the comment when the pull request has none from this action', async () => {
  const github = await mockGitHub([{ id: 1, body: 'Looks good to me' }]);
  try {
    const marker = commentMarker('');
    const result = await upsertComment(createGitHubClient('test-token', github.apiUrl), { repository: 'acme/app', issueNumber: 12 }, marker, `${marker}\nfirst run`);
    assert.equal(result.action, 'created');
    assert.equal(result.url, 'https://github.com/acme/app/pull/12#issuecomment-1001');
    assert.deepEqual(github.requests.map(request => `${request.method} ${request.url}`), [
      'GET /repos/acme/app/issues/12/comments?per_page=100&page=1',
      'POST /repos/acme/app/issues/12/comments',
    ]);
    assert.equal(github.requests[1].authorization, 'Bearer test-token');
    assert.deepEqual(github.comments.map(comment => comment.body), ['Looks good to me', `${marker}\nfirst run`]);
  } finally {
    await github.close();
  }
});

test('updates the existing comment, found on a later page, and leaves other comments alone', async () => {
  const marker = commentMarker('');
  const others = Array.from({ length: 100 }, (_, n) => ({ id: n + 1, body: `review comment ${n + 1}` }));
  const github = await mockGitHub([...others, { id: 500, body: `${marker}\nfirst run` }, { id: 501, body: 'another comment' }]);
  try {
    const result = await upsertComment(createGitHubClient('test-token', github.apiUrl), { repository: 'acme/app', issueNumber: 12 }, marker, `${marker}\nsecond run`);
    assert.equal(result.action, 'updated');
    assert.equal(result.url, 'https://github.com/acme/app/pull/12#issuecomment-500');
    assert.deepEqual(github.requests.map(request => `${request.method} ${request.url}`), [
      'GET /repos/acme/app/issues/12/comments?per_page=100&page=1',
      'GET /repos/acme/app/issues/12/comments?per_page=100&page=2',
      'PATCH /repos/acme/app/issues/comments/500',
    ]);
    assert.equal(github.comments.length, 102);
    assert.equal(github.comments.find(comment => comment.id === 500)?.body, `${marker}\nsecond run`);
    assert.equal(github.comments.find(comment => comment.id === 501)?.body, 'another comment');
  } finally {
    await github.close();
  }
});

test('a comment with a different tag is a different comment', async () => {
  const github = await mockGitHub([{ id: 1, body: `${commentMarker('mjml')}\nmjml results` }]);
  try {
    const marker = commentMarker('react-email');
    const result = await upsertComment(createGitHubClient('t', github.apiUrl), { repository: 'acme/app', issueNumber: 12 }, marker, `${marker}\nreact results`);
    assert.equal(result.action, 'created');
    assert.equal(github.comments.length, 2);
    assert.equal(github.comments[0].body, `${commentMarker('mjml')}\nmjml results`);
  } finally {
    await github.close();
  }
});

test('reports GitHub API errors with the status', async () => {
  const github = await mockGitHub([]);
  try {
    await assert.rejects(
      upsertComment(createGitHubClient('t', github.apiUrl), { repository: 'acme/other', issueNumber: 12 }, '<!-- m -->', 'body'),
      /GitHub API GET \/repos\/acme\/other\/issues\/12\/comments\?per_page=100&page=1 returned 404/,
    );
  } finally {
    await github.close();
  }
});

test('links the audit could not check are listed apart from broken links', () => {
  const refused = summarizeAudit(analysis({
    uncheckedLinks: [{ url: 'https://www.linkedin.com/company/shop', statusCode: 999, message: "The site refused an automated check (999), so it couldn't be checked.", kind: 'NOT_VERIFIED' }],
  } as never));
  const previews = [preview({ audit: refused, decision: decide(rows, refused, gate) })];
  const markdown = formatMarkdown(previews, { decision: overall(previews) });
  assert.match(markdown, /\*\*Passed:\*\*/);
  assert.match(markdown, /Broken links: 0\./);
  assert.match(markdown, /Not checked, so not counted as broken\. Open it yourself to confirm it loads:\n- `https:\/\/www\.linkedin\.com\/company\/shop: The site refused an automated check \(999\), so it couldn't be checked\.`/);
});

