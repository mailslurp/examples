# Preview Maizzle emails on real devices

Two transactional emails built with [Maizzle](https://maizzle.com), a sign-up confirmation and a password reset, compiled to HTML and rendered on real email clients and devices with [MailSlurp device previews](https://www.mailslurp.com/docs/device-renders/).

Maizzle compiles Vue templates and Tailwind CSS into email HTML: it inlines the styles, keeps `dark:` variants in a `prefers-color-scheme` block and adds the Outlook fixes its components need. The result still differs between clients. Classic Outlook draws with Word, Gmail strips some CSS, and each mail app handles dark mode its own way. `npm run preview` builds the templates and shows each client's screenshot, so you can check a template change before it ships. The same files run in CI with the [email preview action](../email-preview-action).

## Files

- `emails/confirm-email.vue` and `emails/reset-password.vue`: the two templates.
- `components/EmailFrame.vue`: the frame both emails share: wordmark, card, footer and dark-mode colours. Maizzle registers everything in `components/` automatically.
- `tailwind.css`: Maizzle's Tailwind preset for email.

`npm run build` runs `maizzle build`, which writes `dist/<name>.html`. `npm ci` also runs `maizzle prepare`, which generates the types in `.maizzle/` that `tsconfig.json` uses.

## Run it

You need Node.js 22.18 or later and a MailSlurp API key from an account with device previews. Each email uses one render from your plan.

```sh
npm ci
npm run dev         # optional: Maizzle's preview in your browser
npm run build       # dist/confirm-email.html and dist/reset-password.html

export MAILSLURP_API_KEY=your-api-key
npm run preview     # builds, then renders both emails on every client your plan includes
```

`npm run preview` runs the command line version of the action from this repository, `../email-preview-action/dist/index.cjs`. Pass options after `--`, for example to check two clients while you work on a template:

```sh
npm run preview -- --targets outlook_classic_windows,ios_mail_physical_device_dark
```

The screenshots are saved in `email-previews/<template>/`, with `report.json` beside them. In your own project, copy `dist/index.cjs` into it and change the path in the `preview` script; it's a single file with no dependencies.

## What a run looks like

Here is the output of a real run of both templates, after Maizzle's build messages and trimmed where noted:

```text
Rendering 2 email(s) on every client on your plan
  dist/reset-password.html: started render 7ebe9744-0aa8-44b5-bf3c-9e0d0b590feb
  dist/confirm-email.html: started render f624193a-b1fb-4509-8a26-35b980167f49
  dist/confirm-email.html: COMPLETE, 17 of 17 screenshots after 86s
  dist/reset-password.html: COMPLETE, 17 of 17 screenshots after 172s

dist/confirm-email.html (Confirm your email address)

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

Email Audit: WARNING, health score 78
  not counted: https://fonts.googleapis.com (404) is a preconnect or dns-prefetch hint, not a link
  not counted: https://fonts.gstatic.com (404) is a preconnect or dns-prefetch hint, not a link
  Detected 2 broken link(s).
  Found 1 feature(s) with unsupported clients.
  HTML validation passed with no errors.

PASS: 17 of 17 clients rendered. Email Audit found no broken links or images.
Screenshots for review (no login needed): https://api.mailslurp.com/emails/device-previews/share/<token>/preview
Full results (MailSlurp login): https://app.mailslurp.com/device-previews/f624193a-b1fb-4509-8a26-35b980167f49

dist/reset-password.html (Reset your password)
(17 clients, all READY; the same audit result)

PASS: 2 emails rendered and passed.
Screenshots and report.json saved in email-previews/
```

Both emails passed. "Detected 2 broken link(s)" is Email Audit's own note about the two preconnect hints in Maizzle's layout, which the lines above it show weren't counted (see the notes below). If they were counted, every email built on Maizzle's default layout would fail with "Email Audit found 2 broken links."

The screenshots are the part to look at. In this run:

- **Classic Outlook for Windows** showed the page background white instead of light grey, so the white card had no visible edge. Maizzle's `Layout` puts the page colour on a `<div>`, and Word-based Outlook ignores backgrounds on `div`s. If the edge matters, give the card a border, or put the page colour on a table cell inside an `<!--[if mso]>` block. The button kept its padding, and Outlook used Segoe UI from the font stack.
- **Apple Mail on iPhone and Gmail on Android in dark mode** used the dark card and text colours from the `dark:` classes, and the text stayed readable.
- **Outlook on the web in dark mode** ignored the `dark:` classes and recoloured the email itself: the page and the card became the same grey, so the card's edge and the divider above the footer disappeared. The text stayed readable.
- **iOS Mail and Outlook on iPhone** turned the street address into a link. Data detectors do this to addresses, dates and phone numbers; it's harmless here but can change the colour of text in a footer.

## In GitHub Actions

Build the templates, then render them with the [email preview action](../email-preview-action):

```yaml
name: Email previews

on:
  pull_request:
    paths:
      - "emails/**"
      - "components/**"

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
          files: dist/*.html
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: email-previews
          path: email-previews/
```

The action comments on the pull request with each client's screenshot and updates the same comment on later pushes. See the [action's README](../email-preview-action) for the inputs, and [the workflow in this repository](../.github/workflows/email-preview-action.yml) for a version you can start by hand.

## Notes on Maizzle

- Maizzle's `Layout` adds Google Fonts for Inter, with two `<link rel="preconnect">` tags for `https://fonts.googleapis.com` and `https://fonts.gstatic.com`. Email Audit checks those addresses like links and gets a 404 from each, because they are bare origins. The action doesn't count preconnect hints as broken links and lists them as "not counted" instead.
- Clients that don't load web fonts, such as classic Outlook, use the next font in the stack that they have; for classic Outlook on Windows that's Segoe UI. Check the screenshots rather than the browser preview for the font your readers see.
- Tailwind's `dark:` classes become a `prefers-color-scheme: dark` block. Clients that ignore it, such as Gmail on the web, show the light design whatever their own theme.

## Review a pull request

Use the [framework checks and coding assistant prompts](../email-preview-recipes/) to verify the sample data, compare screenshots and adapt a GitHub Actions workflow.
