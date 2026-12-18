# Privacy note: MailSlurp Device Preview for Mailchimp and Klaviyo

This note covers the Chrome extension only. Your MailSlurp account, the test emails you send to it
and the screenshots it captures are covered by the [MailSlurp privacy policy](https://legal.mailslurp.com/).

## What the extension stores

In your browser profile (`chrome.storage.local`):

- the MailSlurp API key you enter on the options page;
- your address name (such as `all`) and two on/off settings.

While the browser is open (`chrome.storage.session`): the IDs of preview runs the extension has
already opened, so it does not open the same results twice. Chrome clears this when the browser
closes.

Only the extension's service worker and options page read the key; the scripts it runs on
Mailchimp and Klaviyo pages never do. On current Chrome versions the extension also tells Chrome to
keep this storage away from those page scripts. Click **Remove key** on the options page, or remove
the extension, to delete the key.

## What it sends, and where

The extension talks only to the MailSlurp API at `https://api.mailslurp.com`, with your API key, to:

- get your device preview address and saved device preview profiles;
- check for new preview runs and received test emails for that address;
- read the status of a run, and create a share link when you click **Copy share link**.

It sends nothing to Mailchimp, Klaviyo or anyone else. It has no analytics, tracking or advertising
code and loads no code from the internet.

## What it does on Mailchimp and Klaviyo pages

On `*.admin.mailchimp.com` and `www.klaviyo.com` the extension:

- looks for the test-send button and the test recipient field so it can add its button;
- writes your preview address into the test recipient field when you click its button;
- notices when you click the platform's **Send test** button, so its panel can say the test was
  sent.

It does not read or store your email content, lists, audiences, contacts or account details. If
you turn on **Keep other addresses already in the test recipient field**, it reads that field only
to add the preview address to it, inside the page.

It never sends a test email itself. Mailchimp or Klaviyo sends the test when you click their
**Send test** button, to the recipients shown in their dialog.

## Clipboard

The extension writes your preview address or a share link to the clipboard when you click
**Copy**, or when it cannot fill the recipient field. It never reads the clipboard.

## Contact

Questions about this extension: https://www.mailslurp.com/support/
