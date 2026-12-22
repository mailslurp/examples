# Preview a Next.js receipt

A static GET handler exports one HTML receipt. Next.js also emits error pages, so pass only the receipt to the Action. The fixture uses a fictional store, two notebooks and an escaped ampersand in the customer name. Build it locally with Node 22.18+. No account is needed.

```sh
cd nextjs-device-previews
npm ci && npm run build
node ../email-preview-recipes/check-receipt.mjs nextjs
```

Open `out/receipt.html` locally. To check delivery, import the HTML into your email platform and send a test to the address from the [Chrome extension](../esp-device-preview-extension). Edit [receipt.html](receipt.html) and rebuild. Check the order link, total, name and dark-mode contrast. Browser colors can differ from what a mail client shows.

For a real client comparison, set MAILSLURP_API_KEY privately and run this from the same directory. This uses your MailSlurp allowance. Only use synthetic data.

```sh
node ../email-preview-action/dist/index.cjs out/receipt.html --targets gmail_chromium_web,outlook_classic_windows --fail-on-incomplete --no-share-link --out ../email-previews/nextjs
```

[Run on a pull request](https://www.mailslurp.com/docs/email-preview-action/) · [Review with a coding assistant](../email-preview-recipes/)
