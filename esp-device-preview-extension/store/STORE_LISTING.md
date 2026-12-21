# Chrome Web Store listing

Text and answers to paste into the Chrome Web Store developer dashboard for version 0.3.4. The
order follows the dashboard's tabs. [SUBMIT.md](SUBMIT.md) has the step-by-step checklist.

## Package

Upload `dist/esp-device-preview-extension-0.3.4.zip` (built by `npm run build`).

The name and summary come from `manifest.json`:

- **Name** (48 of 75 characters): `MailSlurp Email Preview: real device screenshots`
- **Summary** (121 of 132 characters): `See any email on real phones and email apps. Works with Gmail, Outlook.com, Mailchimp, Klaviyo and other email platforms.`

## Store listing tab

**Description:**

```text
See how your email looks on real phones and email apps before you send it.

MailSlurp captures screenshots of your email on real email clients and devices, such as the iPhone Mail app, Gmail on Android, Outlook and Apple Mail. You send the email to your own MailSlurp preview address; this extension gives you that address and opens the screenshots when they are ready.

Three steps from the toolbar
1. Choose devices: all your default clients, or one of your saved device profiles.
2. Copy your preview address and send your email to it, from the test send of HubSpot, Brevo, Campaign Monitor or any other email platform, or from Gmail or Outlook.
3. View the screenshots. The private gallery opens in a new tab when MailSlurp receives your email. Screenshots appear as they arrive, even when you are signed out of the web dashboard. Switch between Masonry and Grid, then click a screenshot to expand it. Recent previews stay in the popup.

A button in Mailchimp and Klaviyo
In the Mailchimp email builder and in Klaviyo, a Preview on devices button sits beside Send test. It opens the test dialog, fills in your preview address and shows the progress of the preview in a small panel.

Share with your team
Click a thumbnail to view screenshots privately with your extension sign-in. The arrow opens the full MailSlurp dashboard, which may ask you to sign in. Choose Copy share link to give anyone with the link access for 30 days.

Sign in with MailSlurp
Click Sign in with MailSlurp and approve the browser in your MailSlurp account, or choose Create a free account. If signup opens the dashboard, return to the extension and choose Open approval page. Check that both codes match before approving. You never have to type the code. If your account includes free device previews, the popup shows how many are left. You can also connect with an API key.

What the extension does not do
- It never sends email itself. You always click your platform's own Send button.
- It adds a preview button in Mailchimp and Klaviyo and only fills the test address when you click.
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
| Screenshot 2, 1280 x 800 | `store/screenshot-2-popup-steps.png` (the popup's three steps, waiting for the email) |
| Screenshot 3, 1280 x 800 | `store/screenshot-3-results-ready.png` (the ready panel with Open results) |
| Screenshot 4, 1280 x 800 | `store/screenshot-4-recent-previews.png` (recent previews with open and share) |
| Screenshot 5, 1280 x 800 | `store/screenshot-5-client-results.png` |
| Marquee, 1400 x 560 | `store/promo-marquee-1400x560.png` |
| Small promo tile, 440 x 280 | `store/promo-small-440x280.png` |

The popup and editor examples use the real extension with demonstration data. The product
art and wordmark are in `source/` alongside the Gmail and classic Outlook captures.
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
Preview emails on real email clients and devices with MailSlurp: the extension gives the user their MailSlurp preview address to send an email to, fills it into Mailchimp and Klaviyo test sends, and opens and lists the resulting device screenshots.
```

**Permission justifications:**

`storage`:

```text
Saves the user's MailSlurp sign-in credential (or API key), their chosen devices, gallery layout and two on/off settings in chrome.storage.local, and the progress of a pending sign-in or preview in chrome.storage.session.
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

Why the others stay unticked: the extension sends nothing from the pages it runs on. On Mailchimp
and Klaviyo it reads the test dialog's field labels and current recipients to fill the address,
inside the page only. The account email and the subjects of recent previews it shows come from
the MailSlurp API and are not collected by the extension. Sign-in sends a random install ID, the browser name, the operating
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
The extension needs a MailSlurp account. Click "Sign in with MailSlurp" on the settings page that opens after install and approve the browser at app.mailslurp.com, or click "Create a free account" to make one. Alternatively, open "Connect with an API key instead" in the settings and paste an API key from app.mailslurp.com/developers/api-keys/.

To try it: click the MailSlurp toolbar button and copy the preview address in step 2. Send a sample email with no personal information to that address, for example from Gmail. MailSlurp captures it on real devices, the extension opens the screenshots in a new tab, and the popup lists the preview in step 3. Click its thumbnail to view the screenshots privately. The arrow opens the full dashboard, which may require web sign-in. Use the chain icon only if you intend to create a share link.
```

If you give reviewers an account, use a dedicated reviewer MailSlurp account, not a personal or
customer account, and enter its sign-in details in the dashboard's username and password fields.
