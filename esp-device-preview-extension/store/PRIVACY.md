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
- your address name (such as `all`), your Grid or Masonry preference and two on/off settings.
  The gallery preference stays in this browser profile.

While the browser is open (`chrome.storage.session`, cleared when the browser closes):

- a pending sign-in (its pairing ID, code and expiry) until you approve or cancel it;
- the preview the extension is waiting for: your preview address, the time you started and the
  IDs of preview runs it has already seen, so it opens each result once;
- whether this version of the extension is still supported by the MailSlurp API.

**Sign out** deletes the credential or API key. Removing the extension deletes everything it
stored.

## What it sends, and where

The extension sends account requests only to the MailSlurp API at `https://api.mailslurp.com`:

- To sign in, it sends the install ID, the browser name (such as Chrome), the operating system
  name (such as macOS) and the extension version. You approve the sign-in on
  `app.mailslurp.com`; the extension never sees your MailSlurp password.
- With your credential, it gets your account email, preview address, device preview profiles,
  plan status (such as how many free previews are left) and recent preview runs, including each
  email's subject so the popup can list them; waits for new runs; reads the status of a run; and
  creates a share link when you click **Copy share link**.

To display recent thumbnails and private previews, Chrome loads the images directly from
MailSlurp or its Amazon S3 storage using temporary signed image URLs provided by MailSlurp.
These image requests have no MailSlurp account credential or referring page. The extension
does not persist the screenshots or create a public link when the gallery opens automatically or you click a thumbnail.
Only the share action creates a link that anyone with the link can open for 30 days.

The extension has no analytics,
tracking or advertising code and loads no code from the internet.

## What it does on web pages

Apart from Mailchimp and Klaviyo, the extension does not run on or read any web page. On other
sites you paste the preview address yourself.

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

The extension writes your preview address or a share link to the clipboard when you click a copy
button, or when it cannot fill the address into a Mailchimp or Klaviyo field. It never reads the
clipboard.

## Revoking access

Signing out revokes the credential on MailSlurp's side and removes it from this browser. You can
also remove the browser at any time under
[Extensions](https://app.mailslurp.com/settings/extensions/) in your MailSlurp settings, which
works even if the extension is no longer installed.

## Contact

Questions about this extension: https://www.mailslurp.com/support/
