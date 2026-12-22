# Preview a Rails Action Mailer receipt

Action Mailer builds a message with the test delivery method. The script extracts decoded HTML and never calls a delivery method. The fixture uses a fictional store, two notebooks and an escaped ampersand in the customer name. Build it locally with Ruby 3.4 and Bundler. No account is needed.

```sh
cd rails-device-previews
bundle install && bundle exec ruby build.rb
node ../email-preview-recipes/check-receipt.mjs rails
```

Open `out/receipt.html` locally. To check delivery, import the HTML into your email platform and send a test to the address from the [Chrome extension](../esp-device-preview-extension). Edit [views/receipt_mailer/receipt.html.erb](views/receipt_mailer/receipt.html.erb) and rebuild. Check the order link, total, name and dark-mode contrast. Browser colors can differ from what a mail client shows.

For a real client comparison, set MAILSLURP_API_KEY privately and run this from the same directory. This uses your MailSlurp allowance. Only use synthetic data.

```sh
node ../email-preview-action/dist/index.cjs out/receipt.html --targets gmail_chromium_web,outlook_classic_windows --fail-on-incomplete --no-share-link --out ../email-previews/rails
```

[Run on a pull request](https://www.mailslurp.com/docs/email-preview-action/) · [Review with a coding assistant](../email-preview-recipes/)
