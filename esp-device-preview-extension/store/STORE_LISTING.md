# Chrome Web Store listing

Text and answers to paste into the Chrome Web Store developer dashboard for version 0.2.0. The
order follows the dashboard's tabs. [SUBMIT.md](SUBMIT.md) has the step-by-step checklist.

## Package

Upload `dist/esp-device-preview-extension-0.2.0.zip` (built by `npm run build`).

The name and summary come from `manifest.json`:

- **Name** (48 of 75 characters): `MailSlurp Email Preview: real device screenshots`
- **Summary** (121 of 132 characters): `See any email on real phones and email apps. Works with Gmail, Outlook.com, Mailchimp, Klaviyo and other email platforms.`

## Store listing tab

**Description:**

```text
See how your email looks on real phones and email apps before you send it.

MailSlurp captures screenshots of your email on real email clients and devices, such as the iPhone Mail app, Gmail on Android, Outlook and Apple Mail. You send the email to your own MailSlurp preview address; this extension puts that address where it needs to go and opens the screenshots when they are ready.

Works on any email page
Open a Gmail or Outlook.com compose window, or the "send a test" dialog of HubSpot, Brevo, Campaign Monitor or any other email platform. Click the MailSlurp button in the toolbar, then Insert into this page. Your preview address goes into the recipient field, and you click Send yourself. If a page has no recipient field, the address is copied so you can paste it.

A button in Mailchimp and Klaviyo
In the Mailchimp email builder and in Klaviyo, a Preview on devices button sits beside Send test. It opens the test dialog, fills in your preview address and shows the progress of the preview in a small panel.

Results in a new tab
When MailSlurp receives your email, the extension opens the screenshots in a new tab. When they are ready you can copy a share link for colleagues who do not use MailSlurp.

Sign in with MailSlurp
Click Sign in with MailSlurp and approve the browser in your MailSlurp account, or create a free account from the extension. If your account includes free device previews, the popup shows how many are left. You can also connect with an API key.

What the extension does not do
- It never sends email itself. You always click your platform's own Send button.
- It only changes a page when you click Insert into this page or the Preview on devices button.
- It does not read your messages, contacts, lists or audiences, and it has no analytics or advertising.

Gmail, Outlook.com, Mailchimp, Klaviyo, HubSpot, Brevo and Campaign Monitor are trademarks of their owners. This extension is made by MailSlurp and is not affiliated with or endorsed by them.
```

**Category:** Developer Tools (alternative: Workflow & Planning)

**Language:** English

**Graphic assets:**

| Field | File |
| --- | --- |
| Store icon, 128 x 128 | `icons/icon-128.png` |
| Screenshot 1, 1280 x 800 | `store/screenshot-1-editor-button.png` (Preview on devices filling a test-send dialog) |
| Screenshot 2, 1280 x 800 | `store/screenshot-2-any-page-insert.png` (popup after inserting into a compose window) |
| Screenshot 3, 1280 x 800 | `store/screenshot-3-results-ready.png` (the ready panel with Open results) |
| Screenshot 4, 1280 x 800 | `store/screenshot-4-test-send-field.png` (popup after inserting into a test-send field) |
| Small promo tile, 440 x 280 | `store/promo-small-440x280.png` |
| Marquee promo tile, 1400 x 560 | Leave empty (optional). |

The screenshots show the real extension running on neutral stand-in pages with an example
account (`qa@example.com`). They contain no Google, Microsoft, Mailchimp or Klaviyo logos.
Regenerate them with `npm run store-assets`.

**Additional fields:**

- **Official URL:** leave as none unless `mailslurp.com` is verified for the publisher account in
  Google Search Console.
- **Homepage URL:** `https://www.mailslurp.com/docs/device-renders/`
- **Support URL:** `https://www.mailslurp.com/support/`
- **Mature content:** No.

## Privacy tab

**Single purpose description:**

```text
Preview emails on real email clients and devices with MailSlurp: the extension puts the user's MailSlurp preview address into the recipient field of the email they are writing or testing, and opens the resulting device screenshots.
```

**Permission justifications:**

`activeTab`:

```text
When the user clicks the toolbar button and then "Insert into this page", the extension needs temporary access to that one tab to put the user's MailSlurp preview address into the page's recipient field (for example a Gmail or Outlook.com To field, or an email platform's test-send field). This avoids asking for access to all websites.
```

`scripting`:

```text
Used with activeTab to run the packaged insert script (src/content/insert.js) in the current tab, only after the user clicks "Insert into this page". The script finds the recipient field and adds the preview address. It never clicks Send.
```

`storage`:

```text
Saves the user's MailSlurp sign-in credential (or API key), their preview address name and two on/off settings in chrome.storage.local, and the progress of a pending sign-in or preview in chrome.storage.session.
```

Host permission justification (covers `https://api.mailslurp.com/*` and the content scripts on
`https://*.admin.mailchimp.com/*` and `https://www.klaviyo.com/*`):

```text
api.mailslurp.com: the extension's service worker signs the user in to their MailSlurp account, gets their preview address and follows their device preview runs.
*.admin.mailchimp.com and www.klaviyo.com: a content script adds a "Preview on devices" button beside the editor's own "Send test" button and fills the user's preview address into the test recipient field when clicked. It does not read email content, lists or audiences.
```

**Are you using remote code?** No, I am not using remote code. All JavaScript is in the package;
the extension page CSP is `script-src 'self'`.

**Data usage.** What user data do you plan to collect from users now or in the future?

- [x] **Authentication information**: the MailSlurp extension credential created at sign-in, or
  the API key the user enters. Stored in the browser and sent only to the MailSlurp API.
- [ ] Personally identifiable information
- [ ] Health information
- [ ] Financial and payment information
- [ ] Personal communications
- [ ] Location
- [ ] Web history
- [ ] User activity
- [ ] Website content

Why the others stay unticked: the extension sends nothing from the pages it runs on. To find the
recipient field it reads field labels and the field's current recipients, inside the page only. The account email it shows comes from the MailSlurp API and is not
collected by the extension. Sign-in sends a random install ID, the browser name, the operating
system name and the extension version to MailSlurp so the user can recognise the browser in
their settings; none of these identify a person.

Tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

**Privacy policy URL:**
`https://github.com/mailslurp/examples/blob/master/esp-device-preview-extension/store/PRIVACY.md`

This is the extension's own privacy note ([PRIVACY.md](PRIVACY.md)), which links to the MailSlurp
privacy policy at `https://legal.mailslurp.com/`. If MailSlurp publishes the note on
`www.mailslurp.com`, use that URL instead.

## Distribution tab

- **Visibility:** Public (or Unlisted for a soft launch; an unlisted item installs from its link
  but does not appear in search).
- **Regions:** All regions.
- **Payments:** Free of charge.

## Test instructions tab

```text
The extension needs a MailSlurp account. Click "Sign in with MailSlurp" on the options page and approve the browser at app.mailslurp.com, or click "Create a free account" to make one. Alternatively, open "Use an API key instead" on the options page and paste an API key from app.mailslurp.com/developers/api-keys/.

To try it: open any page with an email recipient field (for example a Gmail compose window), click the MailSlurp toolbar button, then "Insert into this page". The preview address appears in the To field. Send the email; MailSlurp captures it on real devices and the extension opens the results.
```

If you give reviewers an account, use a dedicated reviewer MailSlurp account, not a personal or
customer account, and enter its sign-in details in the dashboard's username and password fields.
