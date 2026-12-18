// The Markdown report used for the job summary and the pull request comment, and the GitHub calls
// that create the comment once and update it on later runs.
import { formatDate, sortRows } from './report.ts';
import type { FilePreview, GateDecision, TargetRow } from './report.ts';

// GitHub rejects comment bodies over 65,536 characters.
const MAX_COMMENT_LENGTH = 65_000;

export function commentMarker(tag: string): string {
  const suffix = tag.trim() ? `:${tag.trim().replace(/[^a-z0-9_.-]+/gi, '-')}` : '';
  return `<!-- mailslurp-email-preview${suffix} -->`;
}

export interface MarkdownContext {
  decision: GateDecision;
  commitSha?: string | null;
  runUrl?: string | null;
  thumbnails?: boolean;
}

export function formatMarkdown(previews: FilePreview[], context: MarkdownContext): string {
  const thumbnails = context.thumbnails ?? true;
  const lines = ['## Email device previews', ''];
  lines.push(`**${context.decision.exitCode === 0 ? 'Passed' : 'Failed'}:** ${escapeText(context.decision.message)}`, '');

  if (previews.length > 1) {
    lines.push('| Email | Result | Clients rendered | Broken links or images | Screenshots |', '| --- | --- | --- | --- | --- |');
    for (const preview of previews) {
      const ready = preview.rows.filter(row => row.status === 'READY').length;
      const broken = preview.audit ? String(preview.audit.brokenLinks.length + preview.audit.brokenImages.length) : 'not checked';
      const link = preview.share ? `[Open](${preview.share.url})` : preview.reportUrl ? `[MailSlurp](${preview.reportUrl})` : '-';
      lines.push(`| \`${escapeCell(preview.file)}\` | ${preview.decision.exitCode === 0 ? 'Passed' : 'Failed'} | ${ready} of ${preview.rows.length} | ${broken} | ${link} |`);
    }
    lines.push('');
  }

  for (const preview of previews) {
    lines.push(...formatFileSection(preview, { open: previews.length === 1 || preview.decision.exitCode !== 0, thumbnails }));
  }

  lines.push(footer(previews, context, thumbnails));
  return lines.join('\n');
}

function formatFileSection(preview: FilePreview, options: { open: boolean; thumbnails: boolean }): string[] {
  const lines = [
    `<details${options.open ? ' open' : ''}><summary><code>${escapeHtml(preview.file)}</code>: ${escapeHtml(preview.subject)}</summary>`,
    '',
    escapeText(preview.decision.message),
    '',
  ];
  const links = [];
  if (preview.share) links.push(`[Open every screenshot](${preview.share.url}) (no login needed)`);
  if (preview.reportUrl) links.push(`[Full results](${preview.reportUrl}) (MailSlurp login)`);
  if (links.length > 0) lines.push(links.join(' | '), '');

  if (preview.rows.length > 0) {
    lines.push('| Client | Platform | Mode | Status | Screenshot |', '| --- | --- | --- | --- | --- |');
    for (const row of sortRows(preview.rows)) {
      lines.push(`| ${escapeCell(row.client)} | ${escapeCell(row.platform)} | ${row.appearance} | ${escapeCell(row.failureCode ? `${row.status} (${row.failureCode})` : row.status)} | ${screenshotCell(row, options.thumbnails)} |`);
    }
    lines.push('');
  }

  if (preview.audit) {
    lines.push(`Email Audit: ${preview.audit.status}, health score ${preview.audit.healthScore}. Broken links: ${preview.audit.brokenLinks.length}. Broken images: ${preview.audit.brokenImages.length}.`);
    for (const issue of [...preview.audit.brokenLinks, ...preview.audit.brokenImages]) lines.push(`- \`${escapeCell(issue)}\``);
    if (preview.audit.ignoredLinks.length > 0) {
      lines.push('', `Not counted as broken: ${preview.audit.ignoredLinks.map(link => `\`${escapeCell(link)}\``).join(', ')}. ${preview.audit.ignoredLinks.length === 1 ? 'It is a' : 'They are'} \`<link rel="preconnect">\` or \`dns-prefetch\` hint${preview.audit.ignoredLinks.length === 1 ? '' : 's'}, not a link anyone can open.`);
    }
    const unchecked = [...preview.audit.uncheckedLinks, ...preview.audit.uncheckedImages];
    if (unchecked.length > 0) {
      lines.push('', `Not checked, so not counted as broken. Open ${unchecked.length === 1 ? 'it' : 'them'} yourself to confirm ${unchecked.length === 1 ? 'it loads' : 'they load'}:`);
      for (const url of unchecked) lines.push(`- \`${escapeCell(url)}\``);
    }
    lines.push('');
  }
  lines.push('</details>', '');
  return lines;
}

function screenshotCell(row: TargetRow, thumbnails: boolean): string {
  if (row.imageUrl && thumbnails) {
    const alt = escapeHtml(`${row.client} on ${row.platform}, ${row.appearance} mode`);
    return `<a href="${escapeHtml(row.imageUrl)}"><img src="${escapeHtml(row.imageUrl)}" width="100" alt="${alt}"></a>`;
  }
  if (row.imageUrl) return `[View](${row.imageUrl})`;
  return row.screenshotFile ? `\`${escapeCell(row.screenshotFile)}\`` : '-';
}

// Signed screenshot URLs expire after minutes, so the comment links images through the share link,
// which stays valid until its expiry date. Say so, so the comment makes sense when read later.
function footer(previews: FilePreview[], context: MarkdownContext, thumbnails: boolean): string {
  const parts = [];
  if (context.commitSha) parts.push(`Rendered from commit ${context.commitSha.slice(0, 7)}.`);
  const expiries = previews.map(preview => preview.share).filter(share => share !== null);
  if (expiries.length > 0) {
    const dates = [...new Set(expiries.map(share => formatDate(share.expiresAt)))];
    const until = dates.includes(null) ? 'without an expiry date' : `until ${dates.sort()[0]}`;
    parts.push(`${thumbnails ? 'Screenshots load' : 'Screenshot links work'} through the share link ${until}.`);
  } else if (previews.some(preview => preview.rows.length > 0)) {
    parts.push('Share links are off, so screenshots are only in the workflow artifact and in MailSlurp.');
  }
  if (context.runUrl) parts.push(`The [workflow run](${context.runUrl}) keeps the PNG files as an artifact if the workflow uploads them.`);
  return parts.length > 0 ? `<sub>${parts.join(' ')}</sub>\n` : '';
}

// Build the comment body, dropping the thumbnails and then trimming if it would be too long.
export function buildComment(previews: FilePreview[], context: MarkdownContext, marker: string): string {
  let body = `${marker}\n${formatMarkdown(previews, context)}`;
  if (body.length > MAX_COMMENT_LENGTH) body = `${marker}\n${formatMarkdown(previews, { ...context, thumbnails: false })}`;
  if (body.length > MAX_COMMENT_LENGTH) body = `${body.slice(0, MAX_COMMENT_LENGTH)}\n\n(Trimmed: see the job summary for the rest.)`;
  return body;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
}

function escapeText(value: string): string {
  return value.replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// A small GitHub REST client: the action needs three endpoints, so it uses fetch directly.
export interface GitHubClient {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
}

export function createGitHubClient(token: string, apiUrl = 'https://api.github.com', fetchImpl: typeof fetch = fetch): GitHubClient {
  return {
    async request<T>(method: string, path: string, body?: unknown): Promise<T> {
      const response = await fetchImpl(`${apiUrl.replace(/\/$/, '')}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          'User-Agent': 'mailslurp-email-preview-action',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub API ${method} ${path} returned ${response.status}: ${(await response.text()).slice(0, 300)}`);
      }
      return (await response.json()) as T;
    },
  };
}

interface IssueComment {
  id: number;
  body?: string;
  html_url: string;
}

export interface CommentTarget {
  repository: string;
  issueNumber: number;
}

// Pull request comments are issue comments. Find the one with our marker and update it, so each
// pull request has one preview comment that shows the latest run, or create it the first time.
export async function upsertComment(github: GitHubClient, target: CommentTarget, marker: string, body: string): Promise<{ action: 'created' | 'updated'; url: string }> {
  const base = `/repos/${target.repository}/issues`;
  for (let page = 1; ; page++) {
    const comments = await github.request<IssueComment[]>('GET', `${base}/${target.issueNumber}/comments?per_page=100&page=${page}`);
    const existing = comments.find(comment => comment.body?.includes(marker));
    if (existing) {
      const updated = await github.request<IssueComment>('PATCH', `${base}/comments/${existing.id}`, { body });
      return { action: 'updated', url: updated.html_url };
    }
    if (comments.length < 100) break;
  }
  const created = await github.request<IssueComment>('POST', `${base}/${target.issueNumber}/comments`, { body });
  return { action: 'created', url: created.html_url };
}

// The pull request number from the event that started the workflow, or null for other events.
export function pullRequestNumber(event: unknown): number | null {
  const payload = event as { pull_request?: { number?: number }; issue?: { number?: number; pull_request?: unknown } } | null;
  if (typeof payload?.pull_request?.number === 'number') return payload.pull_request.number;
  if (payload?.issue?.pull_request && typeof payload.issue.number === 'number') return payload.issue.number;
  return null;
}
