// Render each email on real clients and devices, wait for the screenshots, rerun clients that
// failed once, save the screenshots, create a share link and run Email Audit. The steps are the
// ones in email-rendering-ci/src/run.ts, run for several files at once with one time limit.
import fs from 'node:fs';
import path from 'node:path';
import { Configuration, DevicePreviewsControllerApi, EmailAuditControllerApi } from 'mailslurp-client';
import type { CreateDevicePreviewOptions, DevicePreviewRunDto, DevicePreviewRunResultsDto } from 'mailslurp-client';
import { decide, summarizeAudit, toTargetRow } from './report.ts';
import type { AuditSummary, FilePreview, ShareLink, TargetRow } from './report.ts';

export interface EmailFile {
  // Path as shown in reports, relative to the working directory.
  file: string;
  kind: 'html' | 'eml';
}

export interface PreviewOptions {
  apiKey: string;
  // Target IDs such as gmail_chromium_web. Empty renders every client the plan includes.
  targets: string[];
  timeoutSeconds: number;
  retry: boolean;
  shareLink: boolean;
  // Days until the share link expires; 0 for no expiry.
  shareLinkDays: number;
  audit: boolean;
  failOnAudit: boolean;
  failOnIncomplete: boolean;
  outputDir: string;
  from?: string;
  // Added to share link labels, such as the commit.
  label: string;
  sourceAlias: string;
  log: (message: string) => void;
  // Folder the file paths are relative to. Defaults to the current directory.
  cwd?: string;
  // Replaces fetch for the MailSlurp API and screenshot downloads; the tests use a fake one.
  fetch?: typeof fetch;
}

interface Started {
  email: EmailFile;
  subject: string;
  html: string | null;
  run: DevicePreviewRunDto;
  startedAt: number;
}

const RETRYABLE = new Set(['FAILED', 'TIMED_OUT']);
const IN_PROGRESS = new Set(['WAITING', 'READY_TO_CAPTURE', 'CAPTURING']);

export async function previewEmails(emails: EmailFile[], options: PreviewOptions): Promise<FilePreview[]> {
  const configuration = new Configuration({ apiKey: options.apiKey, fetchApi: options.fetch });
  const previews = new DevicePreviewsControllerApi(configuration);
  const audits = new EmailAuditControllerApi(configuration);
  const apiBase = configuration.basePath.replace(/\/$/, '');
  const deadline = Date.now() + options.timeoutSeconds * 1000;
  const folders = outputFolders(emails);

  // Start every render first, so the clients capture the emails in parallel.
  const started = await Promise.all(emails.map(email => startRender(previews, email, options).catch(async error => ({ email, error: await describeError(error) }))));

  return Promise.all(started.map(async (start): Promise<FilePreview> => {
    if ('error' in start) {
      options.log(`${start.email.file}: could not start the render: ${start.error}`);
      return failedPreview(start.email, start.email.file, null, [], `Could not start the render: ${start.error}`);
    }
    const reportUrl = `https://app.mailslurp.com/device-previews/${start.run.runId}`;
    let rows: TargetRow[] = [];
    try {
      const results = await waitForResults(previews, start, deadline, options);

      const folder = path.join(options.outputDir, folders.get(start.email.file)!);
      const files = await downloadScreenshots(results, folder, options.fetch ?? fetch);
      const share = options.shareLink ? await createShareLink(previews, start, options) : null;
      const shareToken = share ? tokenFromShareUrl(share.url) : null;
      rows = results.targets.map(target => {
        const screenshotId = target.primaryScreenshotId ?? results.screenshots.find(shot => shot.targetId === target.id)?.screenshotId ?? null;
        return toTargetRow(target, {
          screenshotId,
          screenshotFile: files.get(target.id) ?? null,
          // The share link serves each screenshot without a login until the link expires. The
          // screenshots' own accessUrls are signed for minutes, so they are not used in reports.
          imageUrl: shareToken && screenshotId && target.status === 'READY'
            ? `${apiBase}/emails/device-previews/share/${shareToken}/screenshots/${screenshotId}/image`
            : null,
        });
      });

      const audit = options.audit ? await auditEmail(previews, audits, start, options) : null;
      return {
        file: start.email.file,
        kind: start.email.kind,
        subject: start.subject,
        runId: start.run.runId,
        runStatus: results.run.status,
        reportUrl,
        share,
        rows,
        audit,
        decision: decide(rows, audit, options),
      };
    } catch (error) {
      const message = await describeError(error);
      options.log(`${start.email.file}: ${message}`);
      return failedPreview(start.email, start.subject, start.run, rows, message, reportUrl);
    }
  }));
}

async function startRender(previews: DevicePreviewsControllerApi, email: EmailFile, options: PreviewOptions): Promise<Started> {
  // With no targets listed, MailSlurp renders every client the plan includes, in light and dark
  // mode where the client supports it.
  const targetOptions: CreateDevicePreviewOptions = options.targets.length > 0 ? { targets: options.targets } : { allTargets: true };
  if (email.kind === 'eml') {
    // An EML file carries its own subject, sender and parts, so import it as it is.
    const raw = fs.readFileSync(path.resolve(options.cwd ?? '.', email.file));
    const { run } = await previews.createDevicePreviewRunFromImport({
      createDevicePreviewImportOptions: { rawEmailBase64: raw.toString('base64'), sourceAlias: options.sourceAlias, options: targetOptions },
    });
    options.log(`${email.file}: started render ${run.runId}`);
    return { email, subject: run.sourceSubject || subjectFromEml(raw.toString('utf8')) || path.basename(email.file), html: null, run, startedAt: Date.now() };
  }
  const html = fs.readFileSync(path.resolve(options.cwd ?? '.', email.file), 'utf8');
  const subject = titleFromHtml(html) || subjectFromFileName(email.file);
  const { run } = await previews.createDevicePreviewRunFromHtmlImport({
    createDevicePreviewHtmlImportOptions: { html, subject, from: options.from || undefined, sourceAlias: options.sourceAlias, options: targetOptions },
  });
  options.log(`${email.file}: started render ${run.runId}`);
  return { email, subject, html, run, startedAt: Date.now() };
}

// Wait in rounds of up to 60 seconds (each wait call holds on the server) until the run finishes or
// the time limit passes. A client can miss its capture window, for example when the Gmail app is
// slow to show a new message. With retry on, each client that fails is rerun once as soon as it
// fails, so its retry doesn't wait for slower clients. Clients that haven't rendered by the time
// limit are reported, not hidden.
async function waitForResults(previews: DevicePreviewsControllerApi, start: Started, deadline: number, options: PreviewOptions): Promise<DevicePreviewRunResultsDto> {
  const runId = start.run.runId;
  // Target ID to its updatedAt when it was rerun, from the server's clock.
  const retried = new Map<string, number>();
  let results: DevicePreviewRunResultsDto | null = null;
  while (Date.now() < deadline) {
    const waited = await previews.waitForDevicePreviewRun({
      runId,
      timeoutMillis: Math.min(60_000, Math.max(1_000, deadline - Date.now())),
      pollIntervalMillis: 5_000,
    });
    results = await previews.getDevicePreviewRunResults({ runId });
    const seconds = Math.round((Date.now() - start.startedAt) / 1000);
    options.log(`${start.email.file}: ${waited.run.status}, ${waited.run.screenshotCount} of ${waited.run.targetCount} screenshots after ${seconds}s`);

    const failed = options.retry && deadline - Date.now() >= 30_000
      ? results.targets.filter(target => RETRYABLE.has(target.status ?? '') && !retried.has(target.id))
      : [];
    if (failed.length > 0) {
      options.log(`${start.email.file}: retrying ${failed.map(target => `${target.clientProfile} (${target.failureCode ?? target.status})`).join(', ')}`);
      await previews.rerunDevicePreviewTargets({ runId, rerunDevicePreviewTargetsOptions: { targetIds: failed.map(target => target.id), failedOnly: true } });
      for (const target of failed) retried.set(target.id, new Date(target.updatedAt).getTime());
      continue;
    }
    // A rerun client has finished when it is READY, or has stopped again since it was rerun.
    const retrying = results.targets.filter(target => retried.has(target.id) && target.status !== 'READY'
      && (IN_PROGRESS.has(target.status ?? '') || new Date(target.updatedAt).getTime() <= retried.get(target.id)!));
    if (!waited.timedOut && retrying.length === 0) break;
    // Just after a rerun starts the run can still read as finished, so pause instead of spinning.
    if (!waited.timedOut) await new Promise(resolve => setTimeout(resolve, Math.min(10_000, Math.max(0, deadline - Date.now()))));
  }
  return results ?? previews.getDevicePreviewRunResults({ runId });
}

// Save each target's primary screenshot. The access URLs are signed, so no API key is sent.
async function downloadScreenshots(results: DevicePreviewRunResultsDto, dir: string, fetchImpl: typeof fetch): Promise<Map<string, string>> {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'results.json'), JSON.stringify(results, null, 2));
  const files = new Map<string, string>();
  for (const target of results.targets) {
    const shot = results.screenshots.find(s => s.screenshotId === target.primaryScreenshotId)
      ?? results.screenshots.find(s => s.targetId === target.id);
    if (!shot?.accessUrl) continue;
    const response = await fetchImpl(shot.accessUrl, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) continue;
    // Client profiles are unique within a run and already include _dark for dark mode.
    const name = `${(target.clientProfile || target.id).replace(/[^a-z0-9_-]+/gi, '_').toLowerCase()}.png`;
    fs.writeFileSync(path.join(dir, name), Buffer.from(await response.arrayBuffer()));
    files.set(target.id, name);
  }
  return files;
}

// A share link shows the screenshots without a MailSlurp login. Anyone with the link can see them
// until it expires, so turn it off if the rendered emails contain anything private.
async function createShareLink(previews: DevicePreviewsControllerApi, start: Started, options: PreviewOptions): Promise<ShareLink | null> {
  const link = await previews.createDevicePreviewShareLink({
    runId: start.run.runId,
    createDevicePreviewShareLinkOptions: {
      label: `${options.label} ${start.email.file}`.trim().slice(0, 200),
      expiresAt: options.shareLinkDays > 0 ? new Date(Date.now() + options.shareLinkDays * 24 * 60 * 60 * 1000) : undefined,
    },
  });
  if (!link.shareUrl) return null;
  return { url: link.shareUrl, expiresAt: link.expiresAt ? new Date(link.expiresAt).toISOString() : null };
}

// Email Audit checks every link and image, plus HTML validity and content. For an EML file, audit
// the HTML part MailSlurp read from the message.
async function auditEmail(previews: DevicePreviewsControllerApi, audits: EmailAuditControllerApi, start: Started, options: PreviewOptions): Promise<AuditSummary> {
  let html = start.html;
  let text: string | undefined;
  let from = options.from || undefined;
  if (html === null) {
    const source = await previews.getDevicePreviewRunSourceEmail({ runId: start.run.runId });
    html = source.html ?? null;
    text = source.text ?? undefined;
    from = from ?? source.from ?? undefined;
  }
  const created = await audits.createEmailAudit({
    createEmailAuditOptions: { subject: start.subject, fromAddress: from, htmlBody: html ?? undefined, textBody: text },
  });
  return summarizeAudit(created.analysis, html);
}

function failedPreview(email: EmailFile, subject: string, run: DevicePreviewRunDto | null, rows: TargetRow[], message: string, reportUrl: string | null = null): FilePreview {
  return {
    file: email.file,
    kind: email.kind,
    subject,
    runId: run?.runId ?? null,
    runStatus: run?.status ?? null,
    reportUrl,
    share: null,
    rows,
    audit: null,
    decision: { exitCode: 3, message },
  };
}

// One output folder per file, named after the file, such as email-previews/confirm-email/.
export function outputFolders(emails: EmailFile[]): Map<string, string> {
  const used = new Set<string>();
  const folders = new Map<string, string>();
  for (const email of emails) {
    const base = path.basename(email.file).replace(/\.[^.]+$/, '').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || 'email';
    let name = base;
    for (let n = 2; used.has(name); n++) name = `${base}-${n}`;
    used.add(name);
    folders.set(email.file, name);
  }
  return folders;
}

export function titleFromHtml(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = match?.[1].replace(/\s+/g, ' ').trim();
  return title ? decodeEntities(title) : null;
}

export function subjectFromEml(raw: string): string | null {
  const headers = raw.split(/\r?\n\r?\n/, 1)[0].replace(/\r?\n[ \t]+/g, ' ');
  return headers.match(/^Subject:\s*(.*)$/im)?.[1].trim() || null;
}

export function subjectFromFileName(file: string): string {
  const words = path.basename(file).replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : 'Email preview';
}

function decodeEntities(value: string): string {
  return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
}

export function tokenFromShareUrl(url: string): string | null {
  return url.match(/\/share\/([^/?#]+)/)?.[1] ?? null;
}

// mailslurp-client throws the HTTP Response for API errors.
export async function describeError(error: unknown): Promise<string> {
  if (error instanceof Response) {
    const body = await error.text().catch(() => '');
    return `MailSlurp API error ${error.status}: ${body.slice(0, 500)}`;
  }
  return error instanceof Error ? error.message : String(error);
}
