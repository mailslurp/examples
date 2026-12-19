# Preview MJML emails on real devices

Two transactional emails written in [MJML](https://mjml.io), a sign-up confirmation and a password reset, compiled to HTML and rendered on real email clients and devices with [MailSlurp device previews](https://www.mailslurp.com/docs/device-renders/).

MJML's components compile to the nested tables and Outlook conditional comments that email clients need, but the result still differs between clients. Classic Outlook draws with Word, Gmail strips some CSS, and each mail app handles dark mode its own way. `npm run preview` builds the templates and shows each client's screenshot, so you can check a template change before it ships. The same files run in CI with the [email preview action](../email-preview-action).

## Files

- `emails/confirm-email.mjml` and `emails/reset-password.mjml`: the two templates.
- `emails/_partials/head.mjml`: fonts, colours and button style shared by both, plus the dark-mode styles.
- `emails/_partials/footer.mjml`: the address line under the card.
- `scripts/build.js`: compiles every `emails/*.mjml` file to `out/<name>.html` with strict validation, so a template mistake fails the build.

## Run it

You need Node.js 22.18 or later and a MailSlurp API key from an account with device previews. Each email uses one render from your plan.

```sh
npm ci
npm run build       # out/confirm-email.html and out/reset-password.html

export MAILSLURP_API_KEY=your-api-key
npm run preview     # builds, then renders both emails on every client your plan includes
```

`npm run preview` runs the command line version of the action from this repository, `../email-preview-action/dist/index.cjs`. Pass options after `--`, for example to check two clients while you work on a template:

```sh
npm run preview -- --targets outlook_classic_windows,ios_mail_physical_device_dark
```

The screenshots are saved in `email-previews/<template>/`, with `report.json` beside them. In your own project, copy `dist/index.cjs` into it and change the path in the `preview` script; it's a single file with no dependencies.

## What a run looks like

Here is the output of a real run of both templates, trimmed where noted:

```text
Built out/confirm-email.html
Built out/reset-password.html
Rendering 2 email(s) on every client on your plan
  out/confirm-email.html: started render 47497194-821a-4cef-866b-ddbebdfaf8a4
  out/reset-password.html: started render 56463753-f984-4bbe-bb85-70d867b76cf9
  out/reset-password.html: COMPLETE, 17 of 17 screenshots

out/confirm-email.html (Confirm your email address)

Client             Platform  Mode   Status                             Screenshot
-----------------  --------  -----  ---------------------------------  ---------------------------------
Apple Mail         iPad      light  READY                              ipados_mail_physical_device.png
Apple Mail         iPhone    dark   READY                              ios_mail_physical_device_dark.png
Apple Mail         iPhone    light  READY                              ios_mail_physical_device.png
Apple Mail         macOS     light  READY                              apple_mail_macos.png
Gmail              Android   dark   READY                              gmail_android_emulator_dark.png
Gmail              Android   light  READY                              gmail_android_emulator.png
Gmail              iPhone    light  READY                              gmail_ios_physical_device.png
Gmail              web       dark   READY                              gmail_chromium_web_dark.png
Gmail              web       light  READY                              gmail_chromium_web.png
Outlook            Android   dark   READY                              outlook_android_emulator_dark.png
Outlook            Android   light  READY                              outlook_android_emulator.png
Outlook            iPhone    light  WAITING (native_waiting_capacity)  -
Outlook            web       dark   READY                              outlook_chromium_web_dark.png
Outlook            web       light  READY                              outlook_chromium_web.png
Outlook (classic)  Windows   light  READY                              outlook_classic_windows.png
Outlook (new)      Windows   light  READY                              outlook_new_windows.png
Yahoo Mail         web       light  READY                              yahoo_chromium_web.png

Email Audit: FAILED, health score 61
  No broken links detected in checked URLs.
  Found 2 feature(s) with unsupported clients.
  Found 1 feature(s) with partial/unknown support.
  HTML validation found 6 error(s).

PASS: 16 of 17 clients rendered. Email Audit found no broken links or images. 1 didn't render; see the status column.
Screenshots for review (no login needed): https://api.mailslurp.com/emails/device-previews/share/<token>/preview
Full results (MailSlurp login): https://app.mailslurp.com/device-previews/47497194-821a-4cef-866b-ddbebdfaf8a4

out/reset-password.html (Reset your password)
(17 clients, all READY; the same audit result)

PASS: 2 emails rendered and passed.
```

Both emails passed because no link or image was broken. One client, Outlook on iPhone, was still waiting for a free test device when the 10-minute limit ran out for the confirmation email; it rendered the password reset in the same run. A client that doesn't render is listed but doesn't fail the run unless you pass `--fail-on-incomplete`. Use `--timeout` to wait longer.

Email Audit's "FAILED" status isn't the build result. Its 6 HTML validation errors are markup MJML adds on purpose for Outlook: the `xmlns:v` and `xmlns:o` attributes on `<html>` and `mso-` CSS properties such as `mso-padding-alt`. The client support notes are worth reading, but the build fails only on broken links and images.

The screenshots are the part to look at. In this run:

- **Classic Outlook for Windows** drew the button with its padding and kept the spacing between paragraphs. MJML's `mj-button` puts the padding on a table cell as well as the link, which Word-based Outlook needs.
- **Apple Mail on iPhone in dark mode** used the dark card and text colours from the `prefers-color-scheme` block in `_partials/head.mjml`, and the grey footer text stayed readable. `mj-text` puts its colour on an inner `div`, so the dark-mode rules target that `div` rather than the column.
- **Gmail on the web in dark mode** left the email light. Gmail's web app doesn't apply `prefers-color-scheme` rules or invert HTML emails, so the light design has to work on its own there.
- **iOS Mail and Outlook on iPhone** turned the street address into a link. Data detectors do this to addresses, dates and phone numbers; it's harmless here but can change the colour of text in a footer.

## In GitHub Actions

Build the templates, then render them with the [email preview action](../email-preview-action):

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
      - run: npm run build
      - uses: mailslurp/email-preview-action@v1
        with:
          api-key: ${{ secrets.MAILSLURP_API_KEY }}
          files: out/*.html
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: email-previews
          path: email-previews/
```

The action comments on the pull request with each client's screenshot and updates the same comment on later pushes. See the [action's README](../email-preview-action) for the inputs, and [the workflow in this repository](../.github/workflows/email-preview-action.yml) for a version you can start by hand.

## Notes on MJML

- MJML 5 ignores `mj-include` unless you compile with `ignoreIncludes: false`. A partial included in `mj-head` has to be a complete `<mjml><mj-head>...</mj-head></mjml>` document; otherwise its contents are dropped without an error.
- `validationLevel: 'strict'` rejects components in the wrong place, such as `mj-spacer` directly inside `mj-body`, instead of leaving them out of the HTML.
- `keepComments: false` keeps template comments out of the email that people receive.

## Review a pull request

Use the [framework checks and coding assistant prompts](../email-preview-recipes/) to verify the sample data, compare screenshots and adapt a GitHub Actions workflow.
