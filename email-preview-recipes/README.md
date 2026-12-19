# Email previews for coding assistants

Start in the [MailSlurp examples](https://github.com/mailslurp/examples) root. The three projects below build two sample emails with no credentials. Use Node 22.18 or later, then run `node email-preview-recipes/check.mjs` to validate the build outputs after compiling. Each project includes its own lockfile.

| Template | Build in this directory with npm ci then npm run build | First comparison |
| --- | --- | --- |
| [React Email](../react-email-device-previews) | react-email-device-previews | out/reset-password.html |
| [MJML](../mjml-device-previews) | mjml-device-previews | out/reset-password.html |
| [Maizzle](../maizzle-device-previews) | maizzle-device-previews | dist/reset-password.html |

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
