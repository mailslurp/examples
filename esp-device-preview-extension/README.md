# MailSlurp device preview for Mailchimp and Klaviyo

A Chrome extension that previews a Mailchimp or Klaviyo email on real email clients and devices
without leaving the editor. It adds a **Preview on devices** button next to the editor's own test-send
control. One click puts your MailSlurp preview address in the test recipients, and when MailSlurp
receives the test email the extension opens the screenshots in a new tab.

The extension never sends anything itself. You still click your platform's own **Send test**
button, so you always see who the test goes to.

## Install it unpacked

1. Download or clone this folder.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder (the one that contains `manifest.json`).
4. The options page opens. Paste a MailSlurp API key from
   [API keys](https://app.mailslurp.com/developers/api-keys/), click **Save**, then
   **Test connection**. It shows your preview address, such as `all@abc123.emailondevice.com`.

Device previews must be available on your MailSlurp plan.

## Options

- **API key**: stored with `chrome.storage.local` in this browser profile and sent only to
  `https://api.mailslurp.com`. The page shows only the last four characters after you save it.
  **Remove key** deletes it.
- **Address name**: the part before the `@`. `all` renders on your default clients. Use the name
  of a [device preview profile](https://app.mailslurp.com/device-previews/profiles/) to render on
  that profile's clients instead; the field suggests your saved profiles.
- **Open the results in a new tab when MailSlurp receives the test email**: on by default.
- **Keep other addresses already in the test recipient field**: off by default, so the preview
  address replaces whatever the platform remembered from the last test. Turn it on to add the
  preview address to the existing recipients instead.

## How it works

1. In the Mailchimp email builder or campaign checklist, or in a Klaviyo editor, click
   **Preview on devices** beside the platform's test-send button.
2. The extension asks MailSlurp for your preview address
   (`PUT /emails/device-previews/email-domain`), opens the platform's own test dialog and fills
   the address in. In Mailchimp this is the **Send a test to** field of the **Send a Test Email**
   dialog. In Klaviyo the address is entered in the previewer's recipient field and confirmed with
   Enter so it becomes a recipient.
3. A small panel in the corner says what to do next. You check the recipients and click the
   platform's **Send test** button.
4. The panel follows the test email. The service worker waits for a new preview run for your
   address (`GET /emails/device-previews/email-runs/wait`) and, while it waits, checks whether
   MailSlurp has received the email (`GET /emails/device-previews/email-submissions`) so the panel
   can report a rejected or failed email.
5. When the run appears, the extension opens
   `https://app.mailslurp.com/device-previews/<runId>` and shows rendering progress. When the run
   is complete the panel offers **Open results** and **Copy share link**, a link that works without
   a MailSlurp login for 30 days (`POST /emails/device-previews/{runId}/share-links`).

If the extension cannot find or fill the recipient field, for example after the platform changes
its page, it copies the preview address to the clipboard and tells you to paste it. When the test
dialog is already open, a **Use my MailSlurp preview address** button appears under the recipient
field.

The toolbar popup shows your preview address with a **Copy** button and your latest preview with
**Open latest preview** and **Copy share link**. The address works from any email platform, not
only Mailchimp and Klaviyo.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Saves the API key, the address name and two on/off settings in this browser profile. |
| `https://api.mailslurp.com/*` | Gets the preview address and follows preview runs. Only the extension's service worker calls it. |
| Content script on `https://*.admin.mailchimp.com/*` and `https://www.klaviyo.com/*` | Adds the button and fills the test recipient field. It does not read your email content, lists or audiences. |

The content scripts never see the API key. They talk to the service worker, which makes every
MailSlurp request and checks that messages come from this extension.

## Design choices

- **The platform sends the test.** Mailchimp and Klaviyo both have test-send APIs, but using them
  would mean asking for Mailchimp OAuth and a Klaviyo private key. Filling the native dialog needs
  neither, works on the free Mailchimp plan, and keeps the final send in the marketer's hands. The
  extension never clicks the final **Send test** button.
- **The preview address replaces old test recipients by default.** Mailchimp prefills the test
  dialog with the last recipients. Replacing them avoids an accidental send to colleagues; the
  option above restores the old behaviour.
- **Documented public API only.** The extension uses the public device preview endpoints of the
  [MailSlurp API](https://www.mailslurp.com/docs/api/) with an ordinary API key, the same way the
  [email-rendering-ci](../email-rendering-ci) example does.
- **The page drives the polling.** A Manifest V3 service worker can stop after 30 idle seconds,
  so the content script asks the service worker to wait in 15 second steps instead of keeping a
  long request open in the background.
- **Styles stay isolated.** The button and panel live in shadow roots so the editor's CSS cannot
  change them and the extension's CSS cannot leak into the editor.

## Limits

- Mailchimp and Klaviyo change their editors without notice. The button is placed by the button
  text (`Send test`, `Send a Test Email`, `Preview & test`) and, in the Mailchimp builder, by the
  button's `data-id`. If a new layout hides it, use the popup's address and paste it.
- The Klaviyo flow is built from Klaviyo's documented previewer (recipient field, Enter to add,
  **Send test**) and tested against a local fixture. It has not been run against a signed-in
  Klaviyo account yet. Klaviyo counts each test recipient towards its monthly preview email limit.
- Mailchimp's own limits on test emails apply. On the free plan, links in test emails expire after
  72 hours.
- Results open in the MailSlurp app. If the browser is not signed in to MailSlurp, the tab asks you
  to sign in and then shows the run. **Copy share link** gives a link that opens without signing in.
- The extension watches for 15 minutes after a click, then for up to 10 minutes of rendering.
  Longer runs are still available from the popup and in MailSlurp.
- Chrome and Chromium based browsers from version 116.

## Development

```bash
npm install
npm test             # unit tests for the address, recipient, run and error logic and the API client
npm run test:e2e     # loads the unpacked extension in Playwright Chromium against local fixtures
npm run build        # checks the manifest and writes dist/esp-device-preview-extension-<version>.zip
npm run icons        # re-renders icons/*.png from icons/mailslurp-icon-source.svg
```

The end-to-end tests load the extension in Playwright's Chromium, serve the fixtures in
`test/fixtures/` on the real Mailchimp and Klaviyo host names and answer the MailSlurp API with a
mock, so they need no account. Set `E2E_SCREENSHOTS=<folder>` to save screenshots of each step.

`npm run live-check` checks a real account without the browser. Put `MAILSLURP_API_KEY` in your
environment, then:

```bash
npm run live-check                 # prints your preview address and recent runs
npm run live-check -- --watch      # waits for the next test email and follows the run
LOCAL_PART=marketing npm run live-check -- --watch
```

The script never prints the key.

## Publishing

`npm run build` produces the zip to upload in the Chrome Web Store developer dashboard. The draft
listing and privacy note are in [store/STORE_LISTING.md](store/STORE_LISTING.md) and
[store/PRIVACY.md](store/PRIVACY.md).

The icon is MailSlurp's own mark. The extension does not use Mailchimp or Klaviyo logos.
