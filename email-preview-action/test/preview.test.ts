// Checks the render loop against a scripted fake of the MailSlurp API: a client that fails is rerun
// once while slower clients are still capturing. Nothing is sent over the network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { previewEmails } from '../src/preview.ts';

const T0 = '2026-12-18T00:00:00.000Z';
const T1 = '2026-12-18T00:01:00.000Z';
const T2 = '2026-12-18T00:02:00.000Z';

function target(id: string, clientProfile: string, status: string, updatedAt: string, extra: object = {}) {
  return { id, runId: 'run-1', creditCost: 1, clientProfile, status, createdAt: T0, updatedAt, ...extra };
}

function results(runStatus: string, targets: object[]) {
  const ready = targets.filter(item => (item as { status: string }).status === 'READY') as { id: string }[];
  return {
    run: { runId: 'run-1', sourceType: 'RAW_UPLOAD', status: runStatus, targetCount: targets.length, screenshotCount: ready.length, createdAt: T0, updatedAt: T0 },
    targets: targets.map(item => (item as { status: string }).status === 'READY' ? { ...item, primaryScreenshotId: `${(item as { id: string }).id}-shot` } : item),
    screenshots: ready.map(item => ({ screenshotId: `${item.id}-shot`, runId: 'run-1', targetId: item.id, isPrimary: true, displayOrder: 0, accessUrl: `https://storage.example/${item.id}.png`, createdAt: T0, updatedAt: T0 })),
  };
}

// Each round of waiting returns the next scripted state of the run.
const rounds = [
  { timedOut: true, results: results('CAPTURING', [
    target('t1', 'apple_mail_macos', 'READY', T0),
    target('t2', 'gmail_android_emulator_dark', 'FAILED', T1, { failureCode: 'android_gmail_inbox_identity_stalled' }),
    target('t3', 'outlook_ios_physical_device', 'WAITING', T0, { failureCode: 'native_waiting_capacity' }),
  ]) },
  { timedOut: true, results: results('CAPTURING', [
    target('t1', 'apple_mail_macos', 'READY', T0),
    target('t2', 'gmail_android_emulator_dark', 'CAPTURING', T2),
    target('t3', 'outlook_ios_physical_device', 'WAITING', T0, { failureCode: 'native_waiting_capacity' }),
  ]) },
  { timedOut: false, results: results('COMPLETE', [
    target('t1', 'apple_mail_macos', 'READY', T0),
    target('t2', 'gmail_android_emulator_dark', 'READY', T2),
    target('t3', 'outlook_ios_physical_device', 'READY', T2),
  ]) },
];

test('reruns a failed client once, as soon as it fails, while other clients are still waiting', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'email-preview-retry-'));
  fs.writeFileSync(path.join(dir, 'confirm-email.html'), '<html><head><title>Confirm your email address</title></head><body>Hi</body></html>');
  const reruns: unknown[] = [];
  let round = -1;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const route = `${init.method ?? 'GET'} ${url.pathname}`;
    if (url.host === 'storage.example') return new Response(new Uint8Array([137, 80, 78, 71]));
    if (route === 'POST /emails/device-previews/import/html') return json({ created: true, run: results('CAPTURING', []).run }, 201);
    if (route === 'GET /emails/device-previews/run-1/wait') {
      round = Math.min(round + 1, rounds.length - 1);
      return json({ timedOut: rounds[round].timedOut, run: rounds[round].results.run });
    }
    if (route === 'GET /emails/device-previews/run-1/results') return json(rounds[round].results);
    if (route === 'POST /emails/device-previews/run-1/targets/rerun') {
      reruns.push(JSON.parse(String(init.body)));
      return json({ results: rounds[round].results, remoteRerunAttempted: true, remoteRerunAccepted: true, affectedTargets: 1, affectedTasks: 1, warnings: [] });
    }
    return json({ message: `No fake for ${route}` }, 404);
  }) as typeof fetch;

  const log: string[] = [];
  const [preview] = await previewEmails([{ file: 'confirm-email.html', kind: 'html' }], {
    apiKey: 'test-api-key', targets: [], timeoutSeconds: 600, retry: true, shareLink: false, shareLinkDays: 0, audit: false,
    failOnAudit: true, failOnIncomplete: true, outputDir: path.join(dir, 'email-previews'), label: 'test', sourceAlias: 'test',
    log: message => log.push(message), cwd: dir, fetch: fetchImpl,
  });

  assert.deepEqual(reruns, [{ targetIds: ['t2'], failedOnly: true }]);
  assert.ok(log.includes('confirm-email.html: retrying gmail_android_emulator_dark (android_gmail_inbox_identity_stalled)'));
  assert.equal(round, 2);
  assert.deepEqual(preview.rows.map(row => row.status), ['READY', 'READY', 'READY']);
  assert.equal(preview.decision.exitCode, 0);
  assert.ok(fs.existsSync(path.join(dir, 'email-previews/confirm-email/gmail_android_emulator_dark.png')));
});
