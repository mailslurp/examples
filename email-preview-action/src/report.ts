// Pure helpers: summarize each render target, decide the result for each email and format the
// table, the job summary and the pull request comment. Nothing here calls the network, so
// test/report.test.ts checks it with recorded result shapes.
//
// The target summary and the gate are the same as email-rendering-ci/src/report.ts, extended for
// several files, a switch for the audit gate and screenshot links that outlive the signed URLs.
import type { DevicePreviewTargetDto, EmailAuditAnalysisResult } from 'mailslurp-client';

export interface TargetRow {
  targetId: string;
  client: string;
  platform: string;
  appearance: string;
  status: string;
  failureCode: string | null;
  screenshotId: string | null;
  // Saved PNG, relative to the file's output folder.
  screenshotFile: string | null;
  // Image served through the share link: no login needed, valid until the share link expires.
  imageUrl: string | null;
}

export interface AuditSummary {
  status: string;
  healthScore: number;
  brokenLinks: string[];
  brokenImages: string[];
  // Broken links that are only connection hints, such as <link rel="preconnect">, so not counted.
  // The API stopped reporting these in December 2026; this covers results from earlier releases.
  ignoredLinks: string[];
  // Links and images the audit didn't request, or whose site refused or didn't answer the check,
  // with the reason. The audit doesn't count them as broken.
  uncheckedLinks: string[];
  uncheckedImages: string[];
  insights: string[];
}

// Fields the API added in December 2026, before mailslurp-client 17.6.0 has them.
interface UrlIssue {
  url: string;
  statusCode?: number | null;
  message?: string | null;
  kind?: string | null;
}
interface UncheckedUrls {
  uncheckedLinks?: UrlIssue[];
  uncheckedImages?: UrlIssue[];
}

export interface GateOptions {
  failOnIncomplete: boolean;
  failOnAudit: boolean;
}

export interface GateDecision {
  exitCode: 0 | 1 | 2 | 3;
  message: string;
}

export interface ShareLink {
  url: string;
  expiresAt: string | null;
}

export interface FilePreview {
  file: string;
  kind: 'html' | 'eml';
  subject: string;
  runId: string | null;
  runStatus: string | null;
  reportUrl: string | null;
  share: ShareLink | null;
  rows: TargetRow[];
  audit: AuditSummary | null;
  decision: GateDecision;
}

// Client profiles name the app and the device, with a _dark suffix for dark mode.
const CLIENTS: Record<string, [string, string]> = {
  apple_mail_macos: ['Apple Mail', 'macOS'],
  ios_mail_physical_device: ['Apple Mail', 'iPhone'],
  ipados_mail_physical_device: ['Apple Mail', 'iPad'],
  gmail_chromium_web: ['Gmail', 'web'],
  gmail_android_emulator: ['Gmail', 'Android'],
  gmail_ios_physical_device: ['Gmail', 'iPhone'],
  outlook_classic_windows: ['Outlook (classic)', 'Windows'],
  outlook_new_windows: ['Outlook (new)', 'Windows'],
  outlook_macos: ['Outlook', 'macOS'],
  outlook_chromium_web: ['Outlook', 'web'],
  outlook_android_emulator: ['Outlook', 'Android'],
  outlook_ios_physical_device: ['Outlook', 'iPhone'],
  yahoo_chromium_web: ['Yahoo Mail', 'web'],
  gmx_chromium_web: ['GMX', 'web'],
};

// Each target is one email client on one device, in light or dark mode, for example
// ios_mail_physical_device_dark. A target is READY when its screenshot was captured; FAILED,
// TIMED_OUT and the other statuses mean there is nothing to review.
export function toTargetRow(
  target: DevicePreviewTargetDto,
  screenshot: { screenshotId?: string | null; screenshotFile?: string | null; imageUrl?: string | null } = {},
): TargetRow {
  const profile = target.clientProfile ?? '';
  const dark = /_dark$/.test(profile) || Boolean(target.colorScheme?.toLowerCase().includes('dark'));
  const base = profile.replace(/_dark$/, '');
  const [client, platform] = CLIENTS[base] ?? [readable(base || target.provider || 'unknown client'), readable(target.platform ?? '')];
  return {
    targetId: target.id,
    client,
    platform,
    appearance: dark ? 'dark' : 'light',
    status: target.status ?? 'UNKNOWN',
    failureCode: target.failureCode ?? null,
    screenshotId: screenshot.screenshotId ?? target.primaryScreenshotId ?? null,
    screenshotFile: screenshot.screenshotFile ?? null,
    imageUrl: screenshot.imageUrl ?? null,
  };
}

export function readable(value: string): string {
  return value.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

// Pass the email's HTML so that broken links which are only connection hints aren't counted.
export function summarizeAudit(analysis: EmailAuditAnalysisResult, html: string | null = null): AuditSummary {
  const hints = html ? resourceHintUrls(html) : new Set<string>();
  // Findings with a kind carry a full explanation, such as "Page not found (404)."
  const describe = (issue: UrlIssue) => issue.kind && issue.message ? `${issue.url}: ${issue.message}` : `${issue.url} (${issue.statusCode ?? issue.message})`;
  const unchecked = analysis as EmailAuditAnalysisResult & UncheckedUrls;
  const isHint = (issue: { url: string }) => hints.has(normalizeUrl(issue.url));
  return {
    status: analysis.status,
    healthScore: analysis.healthScore,
    brokenLinks: analysis.brokenLinks.filter(issue => !isHint(issue)).map(describe),
    brokenImages: analysis.brokenImages.map(describe),
    ignoredLinks: analysis.brokenLinks.filter(isHint).map(describe),
    uncheckedLinks: (unchecked.uncheckedLinks ?? []).map(describe),
    uncheckedImages: (unchecked.uncheckedImages ?? []).map(describe),
    insights: analysis.insights ?? [],
  };
}

// <link rel="preconnect"> and <link rel="dns-prefetch"> name a server for the client to connect to
// early, often a bare origin such as https://fonts.googleapis.com that returns 404 on its own.
// Nothing is loaded from them and nobody can click them, so a 404 there isn't a broken link.
// Maizzle's default layout adds two for Google Fonts. A URL that is also an <a> link, an image or a
// stylesheet still counts.
export function resourceHintUrls(html: string): Set<string> {
  const hints = new Set<string>();
  const used = new Set<string>();
  for (const tag of html.match(/<(?:link|a|img)\b[^>]*>/gi) ?? []) {
    const url = /\s(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const value = url ? normalizeUrl(url[1] ?? url[2] ?? url[3]) : '';
    if (!value) continue;
    const rel = /\srel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    const rels = (rel ? rel[1] ?? rel[2] ?? rel[3] : '').toLowerCase().split(/\s+/);
    if (/^<link\b/i.test(tag) && rels.some(item => item === 'preconnect' || item === 'dns-prefetch')) hints.add(value);
    else used.add(value);
  }
  for (const value of used) hints.delete(value);
  return hints;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/&amp;/g, '&').replace(/\/+$/, '');
}

// Exit 1 when Email Audit finds a broken link or image (unless failOnAudit is off): a reviewer can't
// see that in a screenshot. Exit 2 when no client rendered, or when any client didn't render and
// failOnIncomplete is on. Otherwise pass and leave the visual review to a person.
export function decide(rows: TargetRow[], audit: AuditSummary | null, options: GateOptions): GateDecision {
  const ready = rows.filter(row => row.status === 'READY');
  const notReady = rows.length - ready.length;
  const broken = audit ? describeBroken(audit) : null;
  if (broken && options.failOnAudit) {
    return { exitCode: 1, message: `Email Audit found ${broken}.` };
  }
  if (ready.length === 0) {
    return { exitCode: 2, message: `None of the ${rows.length} clients rendered, so there is nothing to review.` };
  }
  if (notReady > 0 && options.failOnIncomplete) {
    return { exitCode: 2, message: `${notReady} of ${rows.length} clients didn't render, and fail-on-incomplete is on.` };
  }
  const auditNote = broken
    ? ` Email Audit found ${broken}; fail-on-audit is off.`
    : audit ? ' Email Audit found no broken links or images.' : '';
  const incompleteNote = notReady > 0 ? ` ${notReady} didn't render; see the status column.` : '';
  return { exitCode: 0, message: `${ready.length} of ${rows.length} clients rendered.${auditNote}${incompleteNote}` };
}

function describeBroken(audit: AuditSummary): string | null {
  const parts = [];
  if (audit.brokenLinks.length > 0) parts.push(`${audit.brokenLinks.length} broken link${audit.brokenLinks.length === 1 ? '' : 's'}`);
  if (audit.brokenImages.length > 0) parts.push(`${audit.brokenImages.length} broken image${audit.brokenImages.length === 1 ? '' : 's'}`);
  return parts.length > 0 ? parts.join(' and ') : null;
}

// The overall result: the worst exit code across the files.
export function overall(previews: FilePreview[]): GateDecision {
  if (previews.length === 0) return { exitCode: 3, message: 'No email files matched.' };
  const failed = previews.filter(preview => preview.decision.exitCode !== 0);
  if (failed.length === 0) {
    return { exitCode: 0, message: `${previews.length} email${previews.length === 1 ? '' : 's'} rendered and passed.` };
  }
  const exitCode = Math.max(...failed.map(preview => preview.decision.exitCode)) as GateDecision['exitCode'];
  return { exitCode, message: failed.map(preview => `${preview.file}: ${preview.decision.message}`).join(' ') };
}

export function sortRows(rows: TargetRow[]): TargetRow[] {
  return [...rows].sort((a, b) => a.client.localeCompare(b.client) || a.platform.localeCompare(b.platform) || a.appearance.localeCompare(b.appearance));
}

function statusText(row: TargetRow): string {
  return row.failureCode ? `${row.status} (${row.failureCode})` : row.status;
}

export function formatTable(rows: TargetRow[]): string {
  const header = ['Client', 'Platform', 'Mode', 'Status', 'Screenshot'];
  const body = sortRows(rows).map(row => [row.client, row.platform, row.appearance, statusText(row), row.screenshotFile ?? '-']);
  const widths = header.map((cell, index) => Math.max(cell.length, ...body.map(line => line[index].length)));
  const line = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd();
  return [line(header), line(widths.map(width => '-'.repeat(width))), ...body.map(line)].join('\n');
}

export function formatAudit(audit: AuditSummary | null): string {
  if (!audit) return 'Email Audit: skipped.';
  const lines = [`Email Audit: ${audit.status}, health score ${audit.healthScore}`];
  for (const link of audit.brokenLinks) lines.push(`  broken link: ${link}`);
  for (const image of audit.brokenImages) lines.push(`  broken image: ${image}`);
  for (const link of audit.ignoredLinks) lines.push(`  not counted: ${link} is a preconnect or dns-prefetch hint, not a link`);
  for (const url of [...audit.uncheckedLinks, ...audit.uncheckedImages]) lines.push(`  not checked: ${url}`);
  // The audit's own notes explain its status, such as client support for the CSS and HTML used.
  for (const insight of audit.insights) lines.push(`  ${insight}`);
  return lines.join('\n');
}

// Plain text report for one file, as printed by the command line tool and the action log.
export function formatFileReport(preview: FilePreview): string {
  const lines = [`${preview.file} (${preview.subject})`];
  if (preview.rows.length > 0) lines.push('', formatTable(preview.rows), '', formatAudit(preview.audit));
  lines.push('', `${preview.decision.exitCode === 0 ? 'PASS' : 'FAIL'}: ${preview.decision.message}`);
  if (preview.share) lines.push(`Screenshots for review (no login needed): ${preview.share.url}`);
  if (preview.reportUrl) lines.push(`Full results (MailSlurp login): ${preview.reportUrl}`);
  return lines.join('\n');
}

export function formatDate(value: string | null): string | null {
  return value ? value.slice(0, 10) : null;
}
