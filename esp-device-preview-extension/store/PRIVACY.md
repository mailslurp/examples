# Privacy: MailSlurp Email Preview for Chrome

This note covers the MailSlurp Email Preview Chrome extension. Your MailSlurp account, the emails
you send to your preview address and the screenshots MailSlurp captures are covered by the
[MailSlurp privacy policy](https://legal.mailslurp.com/).

## What the extension stores

In your browser profile (`chrome.storage.local`, which the extension limits to its own pages and
service worker):

- the credential MailSlurp creates when you sign in, or the API key you enter instead;
- a random install ID, created the first time you sign in, so your MailSlurp settings can
  tell your browsers apart;
- your address name (such as `all`) and two on/off settings.

While the browser is open (`chrome.storage.session`, cleared when the browser closes):

- a pending sign-in (its pairing ID, code and expiry) until you approve or cancel it;
- the preview the extension is waiting for: your preview address, the time you started and the
  IDs of preview runs it has already seen, so it opens each result once;
- whether this version of the extension is still supported by the MailSlurp API.

**Sign out** deletes the credential or API key. Removing the extension deletes everything it
stored.

## What it sends, and where

The extension talks only to the MailSlurp API at `https://api.mailslurp.com`:

- To sign in, it sends the install ID, the browser name (such as Chrome), the operating system
  name (such as macOS) and the extension version. You approve the sign-in on
  `app.mailslurp.com`; the extension never sees your MailSlurp password.
- With your credential, it gets your account email, preview address, device preview profiles,
  plan status (such as how many free previews are left) and recent preview runs; waits for new
  runs; reads the status of a run; and creates a share link when you click **Copy share link**.

It sends nothing to Google, Microsoft, Mailchimp, Klaviyo or anyone else. It has no analytics,
tracking or advertising code and loads no code from the internet.

## What it does on web pages

**Insert into this page.** Only when you click the toolbar button and then **Insert into this
page**, Chrome lets the extension run its insert script in that one tab. The script reads the
labels of the page's text fields to find the recipient field, writes your preview address into it,
and reads that field to check the address was added. It does not read or change the subject or
message body, does not click Send, and sends nothing from the page anywhere.

**Mailchimp and Klaviyo.** On `*.admin.mailchimp.com` and `www.klaviyo.com` the extension:

- looks for the test-send button and the test recipient field so it can add its **Preview on
  devices** button;
- writes your preview address into the test recipient field when you click its button;
- notices when you click the platform's **Send test** button, so its panel can say the test was
  sent.

It does not read or store your email content, lists, audiences, contacts or account details on
those sites. The scripts that run in web pages never see your credential.

The email itself is always sent by you, from your own email account or platform, to the recipients
you can see.

## Clipboard

The extension writes your preview address or a share link to the clipboard when you click
**Copy**, or when it cannot insert the address into a page. It never reads the clipboard.

## Revoking access

Signing out removes the credential from this browser. To revoke it on MailSlurp's side as well,
open [Extensions](https://app.mailslurp.com/settings/extensions/) in your MailSlurp settings and
remove the browser.

## Contact

Questions about this extension: https://www.mailslurp.com/support/
