// The command line tool: node dist/index.cjs [files, folders or globs...] [options]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { writeReport } from './action.ts';
import { formatMarkdown } from './comment.ts';
import { parseNumber, resolveEmailFiles, splitList } from './inputs.ts';
import { previewEmails } from './preview.ts';
import type { PreviewOptions } from './preview.ts';
import { formatFileReport, overall } from './report.ts';

export const HELP = `Render built HTML or EML emails on real email clients and devices with MailSlurp.

Usage: node dist/index.cjs [files, folders or globs...] [options]

  A folder means every .html, .htm and .eml file directly inside it.
  MAILSLURP_API_KEY must be set.

Options:
  --targets <ids>          Comma-separated target IDs, such as gmail_chromium_web. Default: every client your plan includes.
  --timeout <seconds>      Time limit for all renders, including one retry. Default: 600.
  --no-retry               Don't rerun clients that failed or timed out.
  --no-share-link          Don't create share links.
  --share-link-days <n>    Days until share links expire; 0 for no expiry. Default: 30.
  --no-audit               Skip Email Audit.
  --no-fail-on-audit       Report broken links and images without failing.
  --fail-on-incomplete     Fail when any client didn't render.
  --out <dir>              Where screenshots are saved. Default: email-previews.
  --report <file>          Where to write the results as JSON. Default: <out>/report.json.
  --markdown <file>        Also write the Markdown report that the action posts to the pull request.
  --from <address>         From address for HTML renders and the audit.

Exit codes: 0 passed, 1 broken link or image, 2 nothing rendered (or a client didn't render with
--fail-on-incomplete), 3 setup or API error.`;

export async function runCli(argv: string[], env: Record<string, string | undefined>): Promise<number> {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    allowNegative: true,
    options: {
      targets: { type: 'string' },
      timeout: { type: 'string' },
      retry: { type: 'boolean', default: true },
      'share-link': { type: 'boolean', default: true },
      'share-link-days': { type: 'string' },
      audit: { type: 'boolean', default: true },
      'fail-on-audit': { type: 'boolean', default: true },
      'fail-on-incomplete': { type: 'boolean', default: false },
      out: { type: 'string' },
      report: { type: 'string' },
      markdown: { type: 'string' },
      from: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals.length === 0) {
    console.log(HELP);
    return values.help ? 0 : 3;
  }
  const apiKey = env.MAILSLURP_API_KEY?.trim();
  if (!apiKey) throw new Error('Set MAILSLURP_API_KEY');
  const emails = resolveEmailFiles(positionals);
  if (emails.length === 0) throw new Error(`No .html or .eml files matched: ${positionals.join(', ')}`);

  const options: PreviewOptions = {
    apiKey,
    targets: splitList(values.targets ?? ''),
    timeoutSeconds: parseNumber(values.timeout, 600, '--timeout', 1),
    retry: values.retry,
    shareLink: values['share-link'],
    shareLinkDays: parseNumber(values['share-link-days'], 30, '--share-link-days'),
    audit: values.audit,
    failOnAudit: values['fail-on-audit'],
    failOnIncomplete: values['fail-on-incomplete'],
    outputDir: values.out ?? 'email-previews',
    from: values.from,
    label: env.GITHUB_SHA ? `CI ${env.GITHUB_SHA.slice(0, 7)}` : 'local',
    sourceAlias: 'email-preview-cli',
    log: message => console.log(`  ${message}`),
  };
  const targetText = options.targets.length > 0 ? options.targets.join(', ') : 'every client on your plan';
  console.log(`Rendering ${emails.length} email(s) on ${targetText}`);
  const previews = await previewEmails(emails, options);
  const decision = overall(previews);
  for (const preview of previews) console.log(`\n${formatFileReport(preview)}`);
  console.log(`\n${decision.exitCode === 0 ? 'PASS' : 'FAIL'}: ${decision.message}`);

  const reportFile = values.report ?? path.join(options.outputDir, 'report.json');
  writeReport(reportFile, previews, decision);
  console.log(`Screenshots and ${path.basename(reportFile)} saved in ${path.dirname(reportFile)}/`);
  const markdown = `${formatMarkdown(previews, { decision, commitSha: env.GITHUB_SHA })}\n`;
  if (values.markdown) fs.writeFileSync(values.markdown, markdown);
  if (env.GITHUB_STEP_SUMMARY) fs.appendFileSync(env.GITHUB_STEP_SUMMARY, markdown);
  return decision.exitCode;
}
