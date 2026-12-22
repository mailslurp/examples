# Preview a Laravel Blade receipt

The Laravel view factory renders a Blade template without a web server. In an existing app, call `view("receipt", $data)->render()` with the same synthetic data. The fixture uses a fictional store, two notebooks and an escaped ampersand in the customer name. Build it locally with PHP 8.3 and Composer 2. No account is needed.

```sh
cd laravel-device-previews
composer install && composer build
node ../email-preview-recipes/check-receipt.mjs laravel
```

Open `out/receipt.html` locally. To check delivery, import the HTML into your email platform and send a test to the address from the [Chrome extension](../esp-device-preview-extension). Edit [views/receipt.blade.php](views/receipt.blade.php) and rebuild. Check the order link, total, name and dark-mode contrast. Browser colors can differ from what a mail client shows.

For a real client comparison, set MAILSLURP_API_KEY privately and run this from the same directory. This uses your MailSlurp allowance. Only use synthetic data.

```sh
node ../email-preview-action/dist/index.cjs out/receipt.html --targets gmail_chromium_web,outlook_classic_windows --fail-on-incomplete --no-share-link --out ../email-previews/laravel
```

[Run on a pull request](https://www.mailslurp.com/docs/email-preview-action/) · [Review with a coding assistant](../email-preview-recipes/)
