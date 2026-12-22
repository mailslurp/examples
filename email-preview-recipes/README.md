# Email previews for coding assistants

Start in the [MailSlurp examples](https://github.com/mailslurp/examples) root. The first three projects below build two sample emails with no credentials. Use Node 22.18 or later, then run `node email-preview-recipes/check.mjs` to validate the build outputs after compiling. Each project includes its own lockfile.

| Template | Build in this directory with npm ci then npm run build | First comparison |
| --- | --- | --- |
| [React Email](../react-email-device-previews) | react-email-device-previews | out/reset-password.html |
| [MJML](../mjml-device-previews) | mjml-device-previews | out/reset-password.html |
| [Maizzle](../maizzle-device-previews) | maizzle-device-previews | dist/reset-password.html |

## Compare one receipt across three frameworks

Run one of these builds from the repository root. The README in each directory lists its runtime requirements.

- [Next.js](../nextjs-device-previews) — `(cd nextjs-device-previews && npm ci && npm run build) && node email-preview-recipes/check-receipt.mjs nextjs`
- [Laravel Blade](../laravel-device-previews) — `(cd laravel-device-previews && composer install && composer build) && node email-preview-recipes/check-receipt.mjs laravel`
- [Rails Action Mailer](../rails-device-previews) — `(cd rails-device-previews && bundle install && bundle exec ruby build.rb) && node email-preview-recipes/check-receipt.mjs rails`

Each exports `out/receipt.html`. Run `node email-preview-recipes/check-receipt.mjs` after building all three. Keep the file path exact so the preview excludes the Next.js error page.

## Install a local review workflow

From the root, run just the command for your assistant. The installer creates one project file and refuses to replace existing files. Reopen the project to pick it up.

| Tool | Install | Try this |
| --- | --- | --- |
| Cursor | `node email-preview-recipes/install.mjs cursor` | `/email-preview Inspect the Rails receipt link and total locally.` |
| Codex | `node email-preview-recipes/install.mjs codex` | `$email-preview Check the Laravel receipt for unexpanded Blade variables.` |
| Claude Code | `node email-preview-recipes/install.mjs claude` | `/email-preview Build the Next.js receipt and check the dark mode rules.` |

[Read the instructions](review.md) before installing. No directory approval or API key is required to build. Try the [Chrome extension](../esp-device-preview-extension) for a manual preview, or use the [GitHub Action](https://www.mailslurp.com/product/email-preview-action/) for repeat checks. [See a worked review](https://www.mailslurp.com/blog/github-actions-email-previews/).

## Codex · work from a failing fixture

> Build the three email examples and run node email-preview-recipes/check.mjs. Find the source of any missing example text. Fix the template or its sample properties, keep generated HTML out of Git, then rebuild and report the checks. Do not use API credentials or publish anything.

## Claude Code · review a layout change

> Compare the previous and current reset-password screenshots for the same client. Review the CTA, expiry text and fallback URL. Cite the client and the relevant template source for each issue. Distinguish harmless style changes from broken content. If the PNGs are absent, ask for the missing evidence. Never infer a visual pass from the report alone.

## GitHub Copilot · add the pull request check

> Adapt the workflow in this folder to my repository's actual build path. Check the job uses the built fixture, skips forks, keeps sharing disabled and uploads only PNGs even after failure. Reference MAILSLURP_API_KEY as a GitHub secret only. Show the proposed workflow diff and the first artifact path. Do not create a secret or push.

## Optional live check

From the examples root, supply MAILSLURP_API_KEY through your own environment. Each selected email consumes plan capacity. Use synthetic samples. Replace the path for MJML or Maizzle using the table.

```sh
node email-preview-action/dist/index.cjs react-email-device-previews/out/reset-password.html \
  --targets gmail_chromium_web,outlook_classic_windows \
  --fail-on-incomplete --no-share-link --out email-previews/react-email
```

Compare PNGs within a client across revisions. Retain only sanitized evidence. The [example workflow](preview.yml) runs against the React Email fixture. Copy it under .github/workflows to enable it in a trusted checkout. The [manual workflow](../.github/workflows/email-preview-action.yml) lets you pick the framework.

Alternatively, run [Receipt previews](../.github/workflows/receipt-previews.yml) from Actions on a trusted branch. The default runs local checks only. Choosing one framework uses your repository secret and plan allowance to capture Gmail and classic Outlook. The workflow disables share links. Anyone with artifact access can read the synthetic screenshots for seven days.
