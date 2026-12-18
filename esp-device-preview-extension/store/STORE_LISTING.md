# Chrome Web Store listing (draft)

Draft text for the Chrome Web Store developer dashboard. Nothing here has been submitted.

## Item details

**Name** (75 characters or fewer):
MailSlurp Device Preview for Mailchimp and Klaviyo

**Summary** (132 characters or fewer, taken from `manifest.json`):
Preview Mailchimp and Klaviyo emails on real devices: send a test to MailSlurp and open the screenshots.

**Category:** Productivity (alternative: Developer Tools)

**Language:** English

## Description

See your Mailchimp or Klaviyo email on real phones, tablets and desktop email apps before you send
the campaign.

The extension adds a Preview on devices button next to the test-send button in the Mailchimp email
builder and in Klaviyo. Click it and your MailSlurp preview address goes into the test recipients.
Click Send test as usual. MailSlurp receives the test, opens it on the clients and devices you
chose, and the extension opens the screenshots in a new tab as soon as the preview starts.

What it does:

- Fills your MailSlurp preview address into the platform's own test-send dialog. You always click
  the final Send test yourself.
- Follows the preview and shows progress in a small panel in the editor.
- Opens the results when the preview starts and copies a share link for colleagues who do not
  have a MailSlurp login.
- Shows your preview address in the toolbar popup, so you can use it from any email platform.
- Lets you choose an address name to render on a saved device preview profile instead of your
  default clients.

You need a MailSlurp account with device previews and an API key. Paste the key on the options
page; it stays in your browser and is sent only to the MailSlurp API.

The extension does not read your lists, audiences or email content and does not send email
itself.

Mailchimp and Klaviyo are trademarks of their owners. This extension is made by MailSlurp and is not
affiliated with or endorsed by Intuit Mailchimp or Klaviyo.

## Graphics still needed

- Store icon: 128 x 128 PNG. `icons/icon-128.png` can be used.
- At least one screenshot, 1280 x 800 or 640 x 400. Suggested set: the button beside Send test in
  the Mailchimp builder; the test dialog with the preview address filled in; the ready panel; the
  results page in MailSlurp. Capture them from a demo Mailchimp account with an invented campaign,
  not a real customer's account.
- Optional small promo tile: 440 x 280.

## Privacy tab answers

**Single purpose:** Preview emails written in Mailchimp or Klaviyo on real devices with MailSlurp by
adding the user's MailSlurp preview address to the platform's test-send dialog and opening the
resulting screenshots.

**Permission justifications:**

- `storage`: saves the user's MailSlurp API key, address name and two on/off settings in the browser profile.
- Host permission `https://api.mailslurp.com/*`: requests the user's preview address and the status
  of their device preview runs from the MailSlurp API.
- Content scripts on `https://*.admin.mailchimp.com/*` and `https://www.klaviyo.com/*`: add the
  Preview on devices button beside the test-send button and fill the test recipient field.

**Remote code:** No. All JavaScript is in the package.

**Data usage disclosures:** Authentication information (the MailSlurp API key the user enters).
It is used only to call the MailSlurp API for the user's own account. No data is sold, used for
advertising, or used for anything unrelated to the single purpose.

**Privacy policy URL:** https://legal.mailslurp.com/ (the policy linked from the MailSlurp site footer; check that the current policy covers
the extension, or publish [PRIVACY.md](PRIVACY.md) at a stable URL and use that).

## Before submitting

- A Chrome Web Store developer account for MailSlurp (one-time registration fee) and a verified
  publisher contact email.
- Run `npm test`, `npm run test:e2e` and `npm run build`, and upload
  `dist/esp-device-preview-extension-<version>.zip`.
- Confirm the name. Store policy allows naming other products to describe compatibility ("for
  Mailchimp and Klaviyo"), but reviewers sometimes question trademarks in the title. A fallback
  name is "MailSlurp Device Preview".
- Try the Klaviyo flow on a signed-in Klaviyo account first; so far it has been tested only on a
  local copy of the previewer.
