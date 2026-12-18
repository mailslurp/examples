# MailSlurp Email Preview for Chrome

A Chrome extension that shows how an email looks on real phones and email apps. Send the email to
your MailSlurp preview address from Gmail, Outlook.com, Mailchimp, Klaviyo or any other email
platform, and MailSlurp captures screenshots on real email clients and devices. The extension puts
the address where it needs to go and opens the results when they are ready.

The extension never sends anything itself. You click your own **Send** or **Send test** button,
so you always see who the email goes to.

## Install it unpacked

1. Download or clone this folder.
2. Open `chrome://extensions` in Chrome and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder (the one that contains `manifest.json`).
4. The options page opens. Click **Sign in with MailSlurp**. A MailSlurp tab opens; sign in if
   asked, check that the code matches the one the extension shows, and click **Approve**. The tab
   closes and the extension shows your preview address, such as `all@abc123.emailondevice.com`.

New to MailSlurp? **Create a free account** opens the sign-up page. When an account is using free
device previews, the popup shows how many are left.

### Use an API key instead

If you prefer, open **Use an API key instead** on the options page and paste a key from
[API keys](https://app.mailslurp.com/developers/api-keys/). Signing in is recommended: it gives
the extension its own credential that you can revoke separately, without changing your API keys.

## Using it

### Any email page: Insert into this page

Open a compose window or a test-send dialog, click the MailSlurp icon in the toolbar and click
**Insert into this page**. The extension looks for the recipient field (the focused field if it is
a recipient field, otherwise the most likely To or test-recipient field) and puts your preview
address in it. In fields that turn addresses into chips, such as Gmail's and Outlook.com's To
fields, it commits the address so it becomes a recipient. It never touches the subject or the
message body and never clicks Send.

If the page has no recipient field, or Chrome does not let extensions change the page, the
address is copied to the clipboard instead and the popup says so.

After inserting, the extension waits up to 15 minutes for MailSlurp to receive the email and opens
the results in a new tab when the preview starts.

### Mailchimp and Klaviyo: Preview on devices

In the Mailchimp email builder or campaign checklist, and in Klaviyo editors, a **Preview on
devices** button appears beside the platform's own test-send button. It opens the platform's test
dialog and fills in the preview address. A small panel says what to do next, follows the preview
after you click the platform's **Send test**, and offers **Open results** and **Copy share link**
when the screenshots are ready. When the test dialog is already open, a **Use my MailSlurp preview
address** button appears under the recipient field.

### The popup

The popup shows who you are signed in as, your preview address with **Copy**, **Insert into this
page**, and your latest preview from the last 7 days with **Open latest preview** and **Copy share
link** (a link that opens without a MailSlurp login for 30 days).

If your account is using free previews, one line shows how many are left, for example "1 free
device preview left." When they are used up it says so and links to **Upgrade**. Paid plans see
nothing extra.

## Options

- **Address name**: the part before the `@`. `all` renders on your default clients. Use the name
  of a [device preview profile](https://app.mailslurp.com/device-previews/profiles/) to render on
  that profile's clients instead; the field suggests your saved profiles.
- **Open the results in a new tab when MailSlurp receives the email**: on by default.
- **Keep other addresses already in a test recipient field**: off by default, so the preview
  address replaces whatever a test-send dialog remembered from the last test. Turn it on to add
  the preview address to the existing recipients instead. Compose windows such as Gmail and
  Outlook.com always keep the recipients already there.

## Signing in and out

Sign-in uses MailSlurp's browser extension pairing:

1. The extension asks the API to start a pairing (`POST /extensions/v1/pairings`) with a random
   install ID, the browser name, the operating system and the extension version.
2. It opens `https://app.mailslurp.com/extensions/connect/?pairingId=...`, where you approve the
   connection while signed in to MailSlurp. Both pages show the same 8-character code.
3. The service worker checks the pairing status every 2 seconds
   (`GET /extensions/v1/pairings/{id}/status`). Once approved it exchanges the one-time code for an
   extension credential (`POST /extensions/v1/pairings/exchange`), stores it in
   `chrome.storage.local` and closes the MailSlurp tab. A pairing expires after 10 minutes.

All other calls use that credential with the `/extensions/v1` API: `config` (version check),
`device-previews/bootstrap` (account, address, profiles, plan and recent runs), `wait`,
`runs/{id}` and `runs/{id}/share-link`.

**Sign out** removes the credential from this browser. To revoke the extension's access on the
server as well, open [Extensions](https://app.mailslurp.com/settings/extensions/) in your MailSlurp
settings and remove the browser there.

## Permissions

| Permission | Why |
| --- | --- |
| `storage` | Saves the sign-in credential (or API key), the address name and two on/off settings in this browser profile. Local storage is limited to the extension's own pages and service worker. |
| `activeTab` | Lets **Insert into this page** act on the tab you are looking at, only after you click the toolbar button, and only for that tab. |
| `scripting` | Runs the insert script in that tab when you click **Insert into this page**. |
| `https://api.mailslurp.com/*` | Signs in, gets the preview address and follows preview runs. Only the extension's service worker calls it. |
| Content script on `https://*.admin.mailchimp.com/*` and `https://www.klaviyo.com/*` | Adds the **Preview on devices** button and fills the test recipient field. It does not read your email content, lists or audiences. |

The extension does not ask for access to all websites, your browsing history, your tabs or your
clipboard contents. Copying the address uses the standard clipboard write that follows your click.
The content scripts and the insert script never see the credential: they talk to the service
worker, which makes every MailSlurp request and checks that messages come from this extension.

## Design choices

- **You send the email.** The extension fills the recipient and stops. Sending through each
  platform's API would need Mailchimp OAuth, a Klaviyo private key and so on; filling the native
  field needs none of them and keeps the final send in your hands.
- **No broad host access.** Gmail, Outlook.com, HubSpot, Brevo and every other platform are
  handled by `activeTab`, which Chrome grants for one tab when you click the toolbar button. The
  install prompt therefore only mentions Mailchimp, Klaviyo and MailSlurp.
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
  by the button's `data-id`. If a new layout hides it, use **Insert into this page** or copy the
  address from the popup.
- **Insert into this page** is tested against local pages shaped like Gmail compose, Outlook.com
  compose and a generic test-send dialog, not against signed-in Gmail or Outlook.com accounts.
  Chrome does not let extensions change the Chrome Web Store or `chrome://` pages, and the insert
  cannot reach fields inside cross-origin frames; the address is copied in those cases.
- The Klaviyo flow is built from Klaviyo's documented previewer and tested against a local
  fixture, not a signed-in Klaviyo account. Klaviyo counts each test recipient towards its monthly
  preview email limit. Mailchimp's own limits on test emails apply.
- Results open in the MailSlurp app. If the browser is not signed in to MailSlurp, the tab asks you
  to sign in and then shows the run. **Copy share link** gives a link that opens without signing in.
- The extension watches for 15 minutes after a click, then follows rendering for up to 10 minutes.
  Longer runs are still available from the popup and in MailSlurp.
- When you are signed in (rather than using an API key), the extension cannot yet tell you why
  MailSlurp rejected an email; it shows the run once it starts.
- Chrome and Chromium based browsers from version 116.

## Development

```bash
npm install
npx playwright install chromium   # once, for the end-to-end tests and store images
npm test                # unit tests for the address, recipient, plan, run and error logic and the API client
npm run test:e2e        # loads the extension in Playwright Chromium against local fixtures and a mocked API
npm run build           # checks the manifest and writes dist/esp-device-preview-extension-<version>.zip
npm run store-assets    # re-captures the Chrome Web Store screenshots and promo tile in store/
npm run icons           # re-renders icons/*.png from icons/mailslurp-icon-source.svg
```

The end-to-end tests serve the fixtures in `test/fixtures/` on the real Mailchimp, Klaviyo, Gmail
and Outlook.com host names and answer the MailSlurp API with a mock (`test/e2e/harness.mjs`), so
they need no account and send no email. They cover sign-in, the plan states, the editor buttons,
**Insert into this page** in Gmail-like, Outlook.com-like and generic test-send pages, the
clipboard fallback, sign out and the API key option. Playwright cannot click Chrome's toolbar
button, so the tests load a temporary copy of the extension that has host access to the fixture
hosts in place of the `activeTab` grant; the published manifest is unchanged. Set
`E2E_SCREENSHOTS=<folder>` to save screenshots of each step.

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

## Publishing

`npm run build` produces the zip to upload in the Chrome Web Store developer dashboard. The listing
text, privacy practices answers and images are in [store/](store/); follow
[store/SUBMIT.md](store/SUBMIT.md).

The icon is MailSlurp's own mark. The extension and its store images do not use Gmail, Outlook,
Mailchimp or Klaviyo logos.
