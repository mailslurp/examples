# Email device previews for pull requests

A GitHub Action that renders your built emails on real email clients and devices with [MailSlurp device previews](https://www.mailslurp.com/docs/device-renders/), checks every link and image with [Email Audit](https://www.mailslurp.com/docs/email-audit/), and posts the screenshots to the pull request.

It's meant for the emails your code sends: sign-up confirmations, password resets, receipts and notifications built with React Email, MJML, Maizzle or plain HTML. A template change that looks right in your browser can lose its button in classic Outlook or become unreadable in dark mode on an iPhone. The action shows each client's screenshot next to the change, before it merges.

For each `.html` or `.eml` file, the action:

1. starts a device preview run on every client your plan includes, or the ones you list;
2. waits, up to a time limit, for each client to capture a screenshot, and reruns each client that fails once, as soon as it fails;
3. saves the screenshots and creates a share link that reviewers can open without a MailSlurp login;
4. runs Email Audit and fails the job if it finds a broken link or image;
5. writes a table per email to the job summary and, on pull requests, creates one comment with the results and thumbnails, then updates that comment on later pushes.

The screenshots are for a person to review. The action fails on problems a screenshot can't show, such as a link that returns 404, and leaves the visual judgement to the reviewer.

## Use it

Build your templates, then point the action at the built files:

```yaml
name: Email previews

on:
  pull_request:
    paths:
      - "emails/**"

permissions:
  contents: read
  pull-requests: write # to comment on the pull request

jobs:
  preview:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run build:emails
      - uses: mailslurp/email-preview-action@v1
        with:
          api-key: ${{ secrets.MAILSLURP_API_KEY }}
          files: emails/out/*.html
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: email-previews
          path: email-previews/
```

Add your MailSlurp API key as the `MAILSLURP_API_KEY` repository secret. Each email uses one render from your plan.

Recipes with two transactional templates, a build step and the workflow for each framework:

| Framework | Recipe | Built files |
| --- | --- | --- |
| React Email | [react-email-device-previews](../react-email-device-previews) | `out/*.html` |
| MJML | [mjml-device-previews](../mjml-device-previews) | `out/*.html` |
| Maizzle | [maizzle-device-previews](../maizzle-device-previews) | `dist/*.html` |

The action is published from its own repository, [mailslurp/email-preview-action](https://github.com/mailslurp/email-preview-action). `@v1` follows the latest 1.x release; to pin an exact version, use `@v1.0.0` or a commit SHA. This folder is the development copy the recipes build against.

## Inputs

| Input | Default | Meaning |
| --- | --- | --- |
| `api-key` | required | MailSlurp API key for an account with device previews. Pass it from a secret. |
| `files` | required | Built `.html` or `.eml` files: file paths, folders or glob patterns, separated by newlines or commas. `node_modules` is skipped. |
| `targets` | every client on your plan | Comma-separated target IDs, such as `gmail_chromium_web,ios_mail_physical_device_dark`. |
| `fail-on-audit` | `true` | Fail when Email Audit finds a broken link or image. With `false` the audit still runs and the results are reported. |
| `fail-on-incomplete` | `false` | Also fail when any client didn't render after the retry. |
| `timeout-seconds` | `600` | Time limit for all the renders together, including the retry. |
| `retry` | `true` | Rerun each client that fails or times out once, while the others are still capturing. |
| `audit` | `true` | Run Email Audit on each email. |
| `share-link` | `true` | Create a share link per email. Anyone with the link can see the screenshots until it expires. |
| `share-link-days` | `90` | Days until each share link expires. `0` means no expiry. |
| `comment` | `true` | Comment on the pull request. Only pull request events have one to comment on. |
| `comment-tag` | empty | Keeps separate comments when the action runs more than once for the same pull request, for example once per template folder. |
| `github-token` | `${{ github.token }}` | Token for the comment. The job needs `pull-requests: write`. |
| `output-dir` | `email-previews` | Where the screenshots, a `results.json` per email and `report.json` are saved. |
| `from` | empty | From address shown with HTML renders and passed to Email Audit. EML files use their own. |

To see which target IDs your account can use, call `GET /emails/device-previews/native-targets/availability` or open device previews in the MailSlurp dashboard.

## Outputs

| Output | Meaning |
| --- | --- |
| `passed` | `true` when every email rendered and passed the checks. |
| `run-ids` | Device preview run IDs, one per line. |
| `share-url` | Share link for the first email. |
| `share-urls` | Share links, one per line. |
| `results` | JSON array with `file`, `runId`, `shareUrl`, `passed` and `message` for each email. |
| `report-file` | Path of `report.json`, with every client's status and the audit results. |

The job fails when any email fails: a broken link or image (unless `fail-on-audit` is `false`), no client rendered, a client didn't render with `fail-on-incomplete`, or the render couldn't start. Clients that didn't render are listed in the table either way.

Email Audit's own status also counts client support for the HTML and CSS the email uses and HTML validation rules. Email frameworks add markup on purpose that those rules flag, such as an XHTML doctype and `mso-` CSS properties for Outlook, so the action gates only on broken links and images and leaves the rest as notes.

A placeholder link such as `href="#"` counts as broken, because it doesn't go anywhere. Some links can't be checked automatically: sites like LinkedIn and Instagram refuse automated requests, pages behind a sign-in return 401, and a merge tag such as `{{unsubscribe_url}}` only becomes an address when your email platform sends the email. Email Audit lists those as not checked, with the reason, and they don't fail the job. Open them yourself to confirm they load.

`<link rel="preconnect">` and `<link rel="dns-prefetch">` hints aren't links. They name a server to connect to early, often a bare origin like `https://fonts.googleapis.com` that returns 404 on its own, and Maizzle's default layout adds two for Google Fonts. Email Audit skips them; the same address used in an `<a>` link, an image or a stylesheet is still checked.

## The pull request comment

The comment starts with the overall result, then a section per email with the client, platform, light or dark mode, status and a thumbnail of each screenshot. Failed emails are expanded; when there are several emails, passed ones are collapsed under a one-line summary.

Here is the start of the comment for a real run of the [React Email recipe](../react-email-device-previews), with the share link tokens and screenshot IDs shortened:

```markdown
<!-- mailslurp-email-preview -->
## Email device previews

**Passed:** 2 emails rendered and passed.

| Email | Result | Clients rendered | Broken links or images | Screenshots |
| --- | --- | --- | --- | --- |
| `out/confirm-email.html` | Passed | 17 of 17 | 0 | [Open](https://api.mailslurp.com/emails/device-previews/share/<token>/preview) |
| `out/reset-password.html` | Passed | 17 of 17 | 0 | [Open](https://api.mailslurp.com/emails/device-previews/share/<token>/preview) |

<details><summary><code>out/confirm-email.html</code>: Confirm your email address</summary>

17 of 17 clients rendered. Email Audit found no broken links or images.

[Open every screenshot](https://api.mailslurp.com/emails/device-previews/share/<token>/preview) (no login needed) | [Full results](https://app.mailslurp.com/device-previews/0d27f4cc-dc62-4a57-a970-82834bc60711) (MailSlurp login)

| Client | Platform | Mode | Status | Screenshot |
| --- | --- | --- | --- | --- |
| Apple Mail | iPad | light | READY | <a href="https://api.mailslurp.com/emails/device-previews/share/<token>/screenshots/<id>/image"><img src="https://api.mailslurp.com/emails/device-previews/share/<token>/screenshots/<id>/image" width="100" alt="Apple Mail on iPad, light mode"></a> |
| Apple Mail | iPhone | dark | READY | <a href="..."><img src="..." width="100" alt="Apple Mail on iPhone, dark mode"></a> |
...
```

A screenshot's own `accessUrl` is a signed link that expires after 30 minutes, which is too short for a comment that people read days later. The comment links each thumbnail through the share link instead (`/emails/device-previews/share/<token>/screenshots/<id>/image`). Those images load without a login until the share link expires, 90 days after the run by default, which matches GitHub's default artifact retention. The comment states the expiry date, so a reader who finds broken thumbnails later knows why. The share link page and the uploaded `email-previews` artifact are the durable copies; after the share link expires, the screenshots are still in MailSlurp under the run ID.

If your emails contain anything private, set `share-link: false`. The comment then lists each client's status and screenshot file name, without thumbnails, and the PNG files are only in the artifact and in MailSlurp.

The comment is found by a hidden marker, `<!-- mailslurp-email-preview -->`, so each pull request has one comment that shows the latest run. Use `comment-tag` if you run the action twice in one workflow and want two comments.

## Pull requests from forks

GitHub doesn't pass secrets or a write token to workflows started by pull requests from forks, so the action can't render or comment there. Skip the job for forks:

```yaml
jobs:
  preview:
    if: github.event.pull_request.head.repo.full_name == github.repository
```

## Run it locally

The same file runs from the command line. It prints a table per email and saves the screenshots:

```sh
export MAILSLURP_API_KEY=your-api-key
node email-preview-action/dist/index.cjs emails/out --targets gmail_chromium_web,outlook_classic_windows
```

`node dist/index.cjs --help` lists the options. `--markdown preview.md` writes the same Markdown the action posts to the pull request. The exit code is 0 when everything passed, 1 for a broken link or image, 2 when no client rendered and 3 for a setup or API error.

`dist/index.cjs` is a single file with no dependencies, so you can copy it into another project and run it with Node.js 22.18 or later.

## Comparing with the main branch

Not built yet. The plan: on pushes to the main branch, render the same templates and save `report.json` as an artifact keyed by template. On a pull request, download the latest main-branch report and add a "Before" thumbnail next to each "After" thumbnail, using the main run's share link. Both links come from share links, so the comment keeps working until the older one expires. A pixel diff isn't planned: clients move content between captures (timestamps, ads, avatars), so a side-by-side view for a person is more useful than a score.

## Develop

```sh
npm ci
npm test        # typecheck and offline tests, including the comment create/update path against a mock GitHub API
npm run build   # bundles src/ into dist/index.cjs
```

Commit `dist/index.cjs` with your change: GitHub runs the action from the repository without installing packages. The [workflow](../.github/workflows/email-preview-action.yml) fails if `dist/` doesn't match the source.

## Files

- [action.yml](action.yml): inputs and outputs.
- [src/index.ts](src/index.ts): the entry point. It runs the action when GitHub has set the `INPUT_*` variables, and the command line tool otherwise.
- [src/action.ts](src/action.ts): reads the inputs, writes the job summary, outputs and `report.json`, and comments on the pull request.
- [src/cli.ts](src/cli.ts): the command line options.
- [src/preview.ts](src/preview.ts): starts the renders, waits, retries, saves screenshots, creates share links and runs Email Audit. The steps are the ones in [email-rendering-ci](../email-rendering-ci), for several files at once.
- [src/report.ts](src/report.ts): the target summary, the pass/fail decision and the text table.
- [src/comment.ts](src/comment.ts): the Markdown report and the pull request comment.
- [src/inputs.ts](src/inputs.ts): input parsing and file matching.
- [test/](test/): offline tests: the report and gate, the comment against a mock GitHub API, the retry loop, and a full action run with GitHub's inputs and a fake MailSlurp and GitHub API.
- [dist/index.cjs](dist/index.cjs): the bundled action that `action.yml` runs.
