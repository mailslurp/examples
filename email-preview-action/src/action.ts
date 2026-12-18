// The GitHub Action: read the inputs, render the matched files, write the job summary, outputs and
// report.json, and create or update one pull request comment.
import fs from 'node:fs';
import path from 'node:path';
import { buildComment, commentMarker, createGitHubClient, formatMarkdown, pullRequestNumber, upsertComment } from './comment.ts';
import type { MarkdownContext } from './comment.ts';
import { parseBoolean, parseNumber, resolveEmailFiles, splitList } from './inputs.ts';
import { previewEmails } from './preview.ts';
import type { PreviewOptions } from './preview.ts';
import { formatFileReport, overall } from './report.ts';
import type { FilePreview, GateDecision } from './report.ts';

type Env = Record<string, string | undefined>;

interface EventPayload {
  pull_request?: { number?: number; head?: { sha?: string } };
  issue?: { number?: number; pull_request?: unknown };
}

// The tests pass a fake fetch and a working directory; GitHub runs it with the defaults.
export interface ActionDependencies {
  fetch?: typeof fetch;
  cwd?: string;
}

export async function runAction(env: Env, deps: ActionDependencies = {}): Promise<number> {
  // GitHub passes action inputs as INPUT_<NAME> with the name upper-cased and hyphens kept.
  const input = (name: string) => (env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`] ?? '').trim();
  const cwd = deps.cwd ?? process.cwd();
  const apiKey = input('api-key');
  if (!apiKey) {
    // Secrets are empty for pull requests from forks, so say so rather than failing obscurely.
    console.log('::error::api-key is empty. Pass a MailSlurp API key from a secret; secrets are not available to pull requests from forks.');
    return 1;
  }
  console.log(`::add-mask::${apiKey}`);
  const patterns = splitList(input('files'));
  const emails = resolveEmailFiles(patterns, cwd);
  if (emails.length === 0) {
    console.log(`::error::No .html or .eml files matched: ${patterns.join(', ') || '(empty files input)'}. Build your templates before this step.`);
    return 1;
  }

  const event = readEvent(env.GITHUB_EVENT_PATH);
  // For pull requests GITHUB_SHA is a merge commit, so name the head commit instead.
  const headSha = event?.pull_request?.head?.sha ?? env.GITHUB_SHA ?? null;
  const outputDir = input('output-dir') || 'email-previews';
  const options: PreviewOptions = {
    apiKey,
    targets: splitList(input('targets')),
    timeoutSeconds: parseNumber(input('timeout-seconds'), 600, 'timeout-seconds', 1),
    retry: parseBoolean(input('retry'), true),
    shareLink: parseBoolean(input('share-link'), true),
    shareLinkDays: parseNumber(input('share-link-days'), 90, 'share-link-days'),
    audit: parseBoolean(input('audit'), true),
    failOnAudit: parseBoolean(input('fail-on-audit'), true),
    failOnIncomplete: parseBoolean(input('fail-on-incomplete'), false),
    outputDir: path.resolve(cwd, outputDir),
    from: input('from') || undefined,
    label: `CI ${headSha?.slice(0, 7) ?? ''}`.trim(),
    sourceAlias: 'email-preview-action',
    log: message => console.log(message),
    cwd,
    fetch: deps.fetch,
  };
  console.log(`Rendering ${emails.length} email(s): ${emails.map(email => email.file).join(', ')}`);
  const previews = await previewEmails(emails, options);
  const decision = overall(previews);
  for (const preview of previews) console.log(`\n${formatFileReport(preview)}`);
  console.log(`\n${decision.exitCode === 0 ? 'PASS' : 'FAIL'}: ${decision.message}`);

  const runUrl = env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY
    ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
    : null;
  const context: MarkdownContext = { decision, commitSha: headSha, runUrl };
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, `${formatMarkdown(previews, context)}\n`);

  const reportFile = path.join(outputDir, 'report.json');
  writeReport(path.resolve(cwd, reportFile), previews, decision);
  const shareUrls = previews.map(preview => preview.share?.url).filter(url => url !== undefined);
  writeOutputs(env.GITHUB_OUTPUT, {
    passed: String(decision.exitCode === 0),
    'run-ids': previews.map(preview => preview.runId).filter(Boolean).join('\n'),
    'share-url': shareUrls[0] ?? '',
    'share-urls': shareUrls.join('\n'),
    'report-file': reportFile,
    results: JSON.stringify(previews.map(preview => ({
      file: preview.file,
      runId: preview.runId,
      shareUrl: preview.share?.url ?? null,
      passed: preview.decision.exitCode === 0,
      message: preview.decision.message,
    }))),
  });

  await commentOnPullRequest(env, input, event, previews, context, deps.fetch);

  if (decision.exitCode !== 0) {
    console.log(`::error::${decision.message}`);
    return 1;
  }
  return 0;
}

async function commentOnPullRequest(env: Env, input: (name: string) => string, event: EventPayload | null, previews: FilePreview[], context: MarkdownContext, fetchImpl?: typeof fetch): Promise<void> {
  if (!parseBoolean(input('comment'), true)) return;
  const issueNumber = pullRequestNumber(event);
  if (issueNumber === null) {
    console.log('Not a pull request event, so no comment was posted. The results are in the job summary.');
    return;
  }
  const token = input('github-token');
  if (!token || !env.GITHUB_REPOSITORY) {
    console.log('::warning::No github-token, so the results were not posted to the pull request.');
    return;
  }
  const marker = commentMarker(input('comment-tag'));
  try {
    const github = createGitHubClient(token, env.GITHUB_API_URL, fetchImpl);
    const result = await upsertComment(github, { repository: env.GITHUB_REPOSITORY, issueNumber }, marker, buildComment(previews, context, marker));
    console.log(`Pull request comment ${result.action}: ${result.url}`);
  } catch (error) {
    // A comment that can't be posted shouldn't hide the render result, so warn and carry on.
    const message = error instanceof Error ? error.message : String(error);
    console.log(`::warning::Could not comment on the pull request (the job needs "permissions: pull-requests: write"): ${message}`);
  }
}

function readEvent(file: string | undefined): EventPayload | null {
  if (!file || !fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as EventPayload;
  } catch {
    return null;
  }
}

export function writeOutputs(file: string | undefined, outputs: Record<string, string>): void {
  if (!file) return;
  const lines = Object.entries(outputs).map(([name, value]) => {
    const delimiter = `EOF_${Math.random().toString(36).slice(2)}`;
    return `${name}<<${delimiter}\n${value}\n${delimiter}\n`;
  });
  fs.appendFileSync(file, lines.join(''));
}

export function writeReport(file: string, previews: FilePreview[], decision: GateDecision): void {
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ decision, emails: previews }, null, 2));
}
