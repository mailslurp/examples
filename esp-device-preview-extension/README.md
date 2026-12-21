# MailSlurp Email Preview for Chrome

A Chrome extension that shows how an email looks on real phones and email apps. Send the email to
your MailSlurp preview address from Gmail, Outlook.com, Mailchimp, Klaviyo or any other email
platform, and MailSlurp captures screenshots on real email clients and devices. The extension gives
you the address, opens the screenshots when they are ready and keeps your recent previews a click
away.

The extension never sends anything itself. You click your own **Send** or **Send test** button,
so you always see who the email goes to.

## Install and connect

[Add MailSlurp Email Preview to Chrome](https://chromewebstore.google.com/detail/mailslurp-email-preview-r/fpjhmlidjadcaliagfcchpdecnhngkpk) and pin it from the Extensions menu.

- **Already have an account?** Choose **Sign in with MailSlurp** in Settings.
- **New to MailSlurp?** Choose **Create a free account** and finish signup in this Chrome profile.
  If the dashboard opens, return to the extension and choose **Open approval page**.
  On older versions or if the 10-minute request expires, choose **Sign in with MailSlurp** to start again.

Compare the codes. If prompted, review the MailSlurp terms and check the agreement box. Then choose **Connect extension**. There is nothing to type or paste.
Chrome shows your preview address and any remaining free previews.

<details>
<summary>Load a development build locally</summary>

Clone this folder. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**
and select the folder containing `manifest.json`. Follow the connection steps above.

</details>

### Connect your browser

Check that the codes match and that MailSlurp shows the expected browser and platform before approving. If you did
not start this connection, select **Reject**. These examples use a demo account.

![Pairing the Chrome extension with a MailSlurp account](store/connection/overview.png)

Open the complete screens · [Sign in](store/connection/01-start.png) · [Pairing code](store/connection/02-code.png) · [Approve or reject](store/connection/03-approve.png) · [Confirmation](store/connection/04-connected.png) · [Connected settings](store/connection/05-settings.png)

[Resume approval after signup](store/connection/06-resume-signup.png)

### Use an API key instead

If you prefer, open **Connect with an API key instead** in the extension's settings and paste a key
from [API keys](https://app.mailslurp.com/developers/api-keys/). Signing in is recommended: it
gives the extension its own credential that you can revoke separately, without changing your API
keys.

## Using it

### The popup: three steps

Click the MailSlurp icon in the toolbar.

1. **Choose devices.** `All devices` renders on your account's default clients. Each saved
   [device preview profile](https://app.mailslurp.com/device-previews/profiles/) is listed by name
   and changes the address to that profile's, such as `marketing@abc123.emailondevice.com`.
2. **Send your email to this address.** Copy the address and use it as the recipient of a test
   send in your email platform, or of an email from Gmail or Outlook. After you copy it, the
   extension waits up to 15 minutes for MailSlurp to receive the email and opens the screenshots
   in a new tab when the preview starts. The info button explains this in the popup.
3. **View the screenshots.** A table lists the previews sent to this address in the last 7 days,
   newest first, with thumbnail previews and counts. Click the thumbnail for a private view
   using the extension sign-in. Automatic opening uses the same private gallery and updates as
   screenshots arrive. The arrow opens the full MailSlurp dashboard and may require web sign-in.
   **Masonry** shows each full capture in columns. **Grid** fits the complete screenshot into a uniform frame.
   Chrome remembers your choice. Click an image or press Enter or Space to expand or collapse it.
   Only the chain icon creates a share link.
   Anyone with the link can open it for 30 days.

![Recent previews with thumbnails](store/screenshot-4-recent-previews.png)

If your account is using free previews, one line at the bottom shows how many are left, for
example "1 free device preview left." When they are used up it says so and links to **Upgrade**.
Paid plans see nothing extra. The cog at the top right opens the settings.

### Mailchimp and Klaviyo: Preview on devices

In the Mailchimp email builder or campaign checklist, and in Klaviyo editors, a **Preview on
devices** button appears beside the platform's own test-send button. It opens the platform's test
dialog and fills in the preview address. A small panel says what to do next, follows the preview
after you click the platform's **Send test**, and offers **Open results** and **Copy share link**
when the screenshots are ready. When the test dialog is already open, a **Use my MailSlurp preview
address** button appears under the recipient field.

## Settings

- **Account**: who you are signed in as, free previews left, and **Sign out**.
- **Open screenshots automatically**: on by default. Turn it off to open them from the popup.
- **Keep other test recipients**: off by default, so on Mailchimp and Klaviyo the preview address
  replaces whatever the test-send dialog remembered from the last test. Turn it on to add the
  preview address to the existing recipients instead.
- **Connect with an API key instead**: see above.

Switches save as soon as you change them.

## Signing in and out

Sign-in uses MailSlurp's browser extension pairing:

1. The extension asks the API to start a pairing (`POST /extensions/v1/pairings`) with a random
   install ID, the browser name, the operating system and the extension version.
2. It opens `https://app.mailslurp.com/extensions/connect/?pairingId=...` directly or passes that path
   as the signup return destination. You approve the
   connection while signed in to MailSlurp. Both pages show the same 8-character code.
3. The service worker checks the pairing status every 2 seconds
   (`GET /extensions/v1/pairings/{id}/status`). Once approved it exchanges the one-time code for an
   extension credential (`POST /extensions/v1/pairings/exchange`), stores it in
   `chrome.storage.local` and closes the MailSlurp tab. A pairing expires after 10 minutes.

All other calls use that credential with the `/extensions/v1` API: `config` (version check),
`device-previews/bootstrap` (account, address, profiles, plan and recent runs), `wait`,
`runs/{id}` and `runs/{id}/share-link`.

**Sign out** revokes this browser's sign-in on the server (`POST /extensions/v1/sign-out`) and
removes the credential from the browser. If the API cannot be reached, the credential is still
removed and the settings page links to [Extensions](https://app.mailslurp.com/settings/extensions/)
in your MailSlurp settings, where you can remove the browser. An API key is only forgotten, never
revoked: it belongs to your account, not to the extension.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Saves the sign-in credential (or API key), the chosen devices, gallery layout and two on/off settings in this browser profile. Local storage is limited to the extension's own pages and service worker. |
| `https://api.mailslurp.com/*` | Signs in, gets the preview address and follows preview runs. Only the extension's service worker calls it. |
| Content script on `https://*.admin.mailchimp.com/*` and `https://www.klaviyo.com/*` | Adds the **Preview on devices** button and fills the test recipient field. It does not read your email content, lists or audiences. |

The extension does not ask for access to all websites, your browsing history, your tabs or your
clipboard contents. Copying the address uses the standard clipboard write that follows your click.
The content scripts never see the credential: they talk to the service worker, which makes every
MailSlurp request and checks that messages come from this extension.

## Design choices

- **You send the email.** The extension fills the recipient and stops. Sending through each
  platform's API would need Mailchimp OAuth, a Klaviyo private key and so on; filling the native
  field needs none of them and keeps the final send in your hands.
- **No broad host access.** On Gmail, Outlook.com, HubSpot, Brevo and every other platform you
  paste the copied address yourself, so the extension needs no access to those sites. The install
  prompt only mentions Mailchimp, Klaviyo and MailSlurp.
- **Copying is the cue.** Copying the address is the moment an email is on its way, so the
  extension starts waiting for it then, without a separate button.
- **The preview address replaces old test recipients by default.** Test-send dialogs prefill the
  last recipients. Replacing them avoids an accidental send to colleagues; the option above
  restores the old behaviour.
- **Short polls.** A Manifest V3 service worker can stop after 30 idle seconds, so the watch makes
  wait requests of up to 25 seconds and stores its progress in `chrome.storage.session`, resuming
  if Chrome restarts the worker.
- **Styles stay isolated.** The editor button and panel live in shadow roots so the platform's CSS
  cannot change them and the extension's CSS cannot leak into the page.

## Limits

- Platforms change their pages without notice. The Mailchimp and Klaviyo button is placed by the
  button text (`Send test`, `Send a Test Email`, `Preview & test`) and, in the Mailchimp builder,
  by the button's `data-id`. If a new layout hides it, copy the address from the popup.
- The Klaviyo flow is built from Klaviyo's documented previewer and tested against a local
  fixture, not a signed-in Klaviyo account. Klaviyo counts each test recipient towards its monthly
  preview email limit. Mailchimp's own limits on test emails apply.
- The gallery uses the extension sign-in independently of your dashboard session. The arrow,
  **Open in MailSlurp** and the editor’s **Open results** open the dashboard. If prompted,
  sign in to the account that owns the preview. **Copy share link** allows anonymous viewing.
- The extension waits for 15 minutes after you copy the address, then follows rendering for up to
  10 minutes. Longer runs are still listed in the popup and in MailSlurp.
- On APIs older than December 2026, a signed-in browser (rather than an API key) cannot tell you
  why MailSlurp rejected an email; it shows the run once it starts.
- Chrome and Chromium based browsers from version 116.

## Development

```bash
npm install
npx playwright install chromium   # once, for the end-to-end tests and store images
npm test                # unit tests for the address, recipient, plan, run and error logic and the API client
npm run test:e2e        # loads the extension in Playwright Chromium against local fixtures and a mocked API
npm run test:e2e:live   # the same browser, against the real MailSlurp API (see below)
npm run build           # checks the manifest and writes dist/esp-device-preview-extension-<version>.zip
npm run test:package    # verifies the exact archive, host scope and popup in headless Chromium
npm run store-assets    # re-captures the Chrome Web Store screenshots and promo tile in store/
npm run icons           # re-renders icons/*.png from icons/mailslurp-icon-source.svg
```

The end-to-end tests serve the fixtures in `test/fixtures/` on the real Mailchimp and Klaviyo host
names and answer the MailSlurp API with a mock (`test/e2e/harness.mjs`), so they need no account
and send no email. They cover sign-in, the three popup steps, choosing devices, copying the
address and waiting for the email, the recent previews table, opening results when Chrome has no
window, the settings page, the plan states, the editor buttons, sign out and the API key option.
Playwright cannot click Chrome's toolbar button, so the tests open the popup in a tab. Set
`E2E_SCREENSHOTS=<folder>` to save screenshots of each step.

`npm run test:e2e:live` runs the same browser tests against the real MailSlurp API. Put an API key
in `.env` in this folder (it is git-ignored):

```bash
MAILSLURP_API_KEY=your-api-key
# MAILSLURP_API_URL=https://api-staging.mailslurp.com   # optional: another environment
# MAILSLURP_APP_URL=https://app-staging.mailslurp.com
# LIVE_SEND=0                                          # optional: skip the real test email
```

The key stands in for the signed-in user: it approves the extension's pairing as the dashboard
does, sends one test email to the account's preview address after the popup copies it, waits for
the private gallery and all capture entries without a dashboard cookie, verifies the arrow’s
login return path, checks the signed-in production dashboard in an isolated QA session and
opens the share link in an anonymous browser. It then signs out, which
revokes the installation. Mailchimp and Klaviyo are the same local stand-in pages as the mocked
tests. Without a key the live tests skip. A full run uses one device preview, or a free preview
credit, and takes a few minutes.

`npm run live-check` checks a real account without the browser. Put `MAILSLURP_API_KEY` in your
environment, then:

```bash
npm run live-check                        # version check, preview address, plan and recent runs
npm run live-check -- --watch             # waits for the next email and follows the run
npm run live-check -- --pair              # signs in through pairing, approving with the API key, then revokes it
npm run live-check -- --pair --send-test  # also sends ONE test email to the preview address and follows the run
LOCAL_PART=marketing npm run live-check -- --watch
```

The script never prints keys or credentials. `--send-test` uses one device preview.

### Testing light and dark appearances

Both live send commands use [the same HTML control](test/fixtures/appearance.html).
Use that fixture when diagnosing color, and keep the exact same HTML across targets.
A plain heading or a screenshot caption alone cannot establish whether a theme was applied.

1. For a targeted check, import the HTML once with explicit targets
   `gmail_chromium_web`, `gmail_chromium_web_dark`, `ios_mail_physical_device` and
   `ios_mail_physical_device_dark`. Confirm availability first. Use an authorized test account.
2. Match each screenshot by target ID to its returned client profile, color scheme and status.
   Keep the original images. Confirm the requested targets actually ran before comparing.
3. Use iPhone Mail as the positive control. Light shows green and “Default styles”.
   Dark shows amber on navy and “Dark CSS applied”. A failed control makes the comparison inconclusive.
4. [Gmail filters unsupported media features](https://developers.google.com/workspace/gmail/design/css),
   including `prefers-color-scheme`. Its light and dark message bodies can match. Check the
   provider theme evidence separately before diagnosing a renderer bug. The extension captures
   the message body, which excludes Gmail's surrounding controls.

## Publishing

`npm run build` produces the zip to upload in the Chrome Web Store developer dashboard. The listing
text, privacy practices answers and images are in [store/](store/); follow
[store/SUBMIT.md](store/SUBMIT.md).

The icon is MailSlurp's own mark. The extension and its store images do not use Gmail, Outlook,
Mailchimp or Klaviyo logos.
