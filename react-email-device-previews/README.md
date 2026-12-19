# Preview React Email templates on real devices

Two transactional emails written with [React Email](https://react.email), a sign-up confirmation and a password reset, rendered to HTML and checked on real email clients and devices with [MailSlurp device previews](https://www.mailslurp.com/docs/device-renders/).

React Email's components output the tables and inline styles that email clients need, and `npm run dev` shows the template in your browser. A browser isn't a mail client, though: classic Outlook draws with Word, Gmail strips some CSS, and each mail app handles dark mode its own way. `npm run preview` renders the templates and shows each client's screenshot, so you can check a template change before it ships. The same files run in CI with the [email preview action](../email-preview-action).

For sending React Email templates with Nodemailer and testing them with a MailSlurp inbox, see [javascript-react-email](../javascript-react-email).

## Files

- `emails/confirm-email.tsx` and `emails/reset-password.tsx`: the two templates, each with `PreviewProps` sample data.
- `emails/_components/layout.tsx`: the frame both emails share: wordmark, card, footer and dark-mode styles. React Email's dev server skips folders that start with `_`.
- `scripts/build.tsx`: renders each template with its `PreviewProps` to `out/<name>.html`. It calls the same `render()` your app calls when it sends the email.

`email export` from the React Email CLI renders each template with empty props, so the sample data isn't used and a sentence like "expires in 30 minutes" comes out as "expires in undefined minutes". The build script renders with `PreviewProps` instead.

## Run it

You need Node.js 22.18 or later and a MailSlurp API key from an account with device previews. Each email uses one render from your plan.

```sh
npm ci
npm run dev         # optional: the React Email preview in your browser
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
  out/confirm-email.html: started render 0d27f4cc-dc62-4a57-a970-82834bc60711
  out/reset-password.html: started render a5f760b2-0914-42d0-b3bc-14daffa50dbd
  out/reset-password.html: COMPLETE, 17 of 17 screenshots after 128s
  out/confirm-email.html: COMPLETE, 17 of 17 screenshots after 302s

out/confirm-email.html (Confirm your email address)

Client             Platform  Mode   Status  Screenshot
-----------------  --------  -----  ------  ---------------------------------
Apple Mail         iPad      light  READY   ipados_mail_physical_device.png
Apple Mail         iPhone    dark   READY   ios_mail_physical_device_dark.png
Apple Mail         iPhone    light  READY   ios_mail_physical_device.png
Apple Mail         macOS     light  READY   apple_mail_macos.png
Gmail              Android   dark   READY   gmail_android_emulator_dark.png
Gmail              Android   light  READY   gmail_android_emulator.png
Gmail              iPhone    light  READY   gmail_ios_physical_device.png
Gmail              web       dark   READY   gmail_chromium_web_dark.png
Gmail              web       light  READY   gmail_chromium_web.png
Outlook            Android   dark   READY   outlook_android_emulator_dark.png
Outlook            Android   light  READY   outlook_android_emulator.png
Outlook            iPhone    light  READY   outlook_ios_physical_device.png
Outlook            web       dark   READY   outlook_chromium_web_dark.png
Outlook            web       light  READY   outlook_chromium_web.png
Outlook (classic)  Windows   light  READY   outlook_classic_windows.png
Outlook (new)      Windows   light  READY   outlook_new_windows.png
Yahoo Mail         web       light  READY   yahoo_chromium_web.png

Email Audit: WARNING, health score 91
  No broken links detected in checked URLs.
  Found 1 feature(s) with unsupported clients.
  Found 1 feature(s) with partial/unknown support.
  HTML validation passed with no errors.

PASS: 17 of 17 clients rendered. Email Audit found no broken links or images.
Screenshots for review (no login needed): https://api.mailslurp.com/emails/device-previews/share/<token>/preview
Full results (MailSlurp login): https://app.mailslurp.com/device-previews/0d27f4cc-dc62-4a57-a970-82834bc60711

out/reset-password.html (Reset your password)
(17 clients, all READY; the same audit result)

PASS: 2 emails rendered and passed.
Screenshots and report.json saved in email-previews/
```

Both emails passed: every client rendered and no link or image was broken. Email Audit's "WARNING" comes from its client support notes for the HTML and CSS the email uses; read them, but they don't fail the run.

The screenshots are the part to look at. Across the runs of these templates:

- **Classic Outlook for Windows** drew React Email's `Button` with its padding. In the first version of the templates the button sat in a `Section` with a margin, and Outlook ignored that margin, so the button touched the sentence below it. With the button inside a `Text` paragraph, Outlook keeps the space above and below it.
- **Apple Mail on iPhone in dark mode** used the dark card and text colours from the layout's `prefers-color-scheme` block, and the grey footer text stayed readable.
- **Gmail on Android in dark mode** darkened the email itself and the text stayed readable.
- **Outlook on the web in dark mode** recoloured the email with its own greys instead of the layout's dark-mode colours. The text stayed readable.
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

## Notes on React Email

- `Body` copies its background colour inline onto an inner table cell, where a dark-mode class on `Body` can't override it. The layout puts the page background on a `Section` with the class instead.
- Classic Outlook ignores margins on tables, and React Email's `Section` renders as a table. Put vertical space on a `Text` (a paragraph) or use padding instead; the templates wrap the button in a `Text` for this reason.
- Dark-mode rules need `!important` to beat React Email's inline styles.

## Review a pull request

Use the [framework checks and coding assistant prompts](../email-preview-recipes/) to verify the sample data, compare screenshots and adapt a GitHub Actions workflow.
