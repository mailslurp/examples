# MailSlurp Examples 📨

> Create email addresses on demand then send and receive emails in code and tests. Test apps end-to-end with *real* email addresses

This repository contains examples of [MailSlurp](https://www.mailslurp.com) usage with a range of different languages and frameworks. See the `README.md` or `Makefile` in each module for more information.

See developer page for [more guides and documentation](https://www.mailslurp.com/developers/). If you notice an issue in the examples please open an issue, pull request, or [contact support](https://www.mailslurp.com/support/).

## Start here

Use MailSlurp when your tests need real, private inboxes and phone numbers: each test gets its own address or number, waits for the message and reads the code, locally or in CI.

| Task | Example | Guide |
| --- | --- | --- |
| Test sign-up, password reset and magic-link emails in Playwright | [playwright-email-testing](./playwright-email-testing) | [Playwright email testing](https://www.mailslurp.com/blog/playwright-email-testing/) |
| Test email flows in Cypress | [cypress-email-testing-starter](./cypress-email-testing-starter) | [Cypress email testing](https://www.mailslurp.com/blog/cypress-email-testing/) |
| Test SMS two-factor login with a real phone number | [playwright-sms-2fa-real-number](./playwright-sms-2fa-real-number) | [SMS OTP testing](https://www.mailslurp.com/guides/sms-otp-testing/) |
| Test a Laravel password reset through a database queue and retry | [laravel-queued-sandbox](./laravel-queued-sandbox) | [SMTP sandbox](https://www.mailslurp.com/product/email-sandbox/) |
| Render email templates on real email clients in CI | [email-rendering-ci](./email-rendering-ci) | [Device previews](https://www.mailslurp.com/docs/device-renders/) |
| Comment real-client screenshots on pull requests that change your emails | [email-preview-action](./email-preview-action) | [Device previews](https://www.mailslurp.com/docs/device-renders/) |
| Check a receipt before sending | [Next.js](./nextjs-device-previews), [Laravel Blade](./laravel-device-previews), [Rails Action Mailer](./rails-device-previews) | [Cursor, Codex and Claude Code](./email-preview-recipes) |
| Preview React Email, MJML or Maizzle templates on real clients | [react-email-device-previews](./react-email-device-previews), [mjml-device-previews](./mjml-device-previews), [maizzle-device-previews](./maizzle-device-previews) | [Device previews](https://www.mailslurp.com/docs/device-renders/) |
| Preview Mailchimp and Klaviyo emails on devices from the editor | [esp-device-preview-extension](./esp-device-preview-extension) | [Device previews](https://www.mailslurp.com/docs/device-renders/) |
| Fail a build when Gmail or Outlook put your email in spam | [inbox-placement-ci](./inbox-placement-ci) | [Inbox placement](https://www.mailslurp.com/docs/inbox-placement/) |

## Projects

- [email-preview-action](./email-preview-action)
- [esp-device-preview-extension](./esp-device-preview-extension)
- [JavaScript-InboxPlacement-Test](./JavaScript-InboxPlacement-Test)
- [android-mailslurp-examples](./android-mailslurp-examples)
- [appwrite-email-otp](./appwrite-email-otp)
- [appwrite-password-recovery](./appwrite-password-recovery)
- [appwrite-phone-auth](./appwrite-phone-auth)
- [better-auth-preview](./better-auth-preview)
- [bruno-api-client](./bruno-api-client)
- [bun-js-send-email](./bun-js-send-email)
- [clerk-email-verification](./clerk-email-verification)
- [csharp-dotnet-8](./csharp-dotnet-8)
- [csharp-dotnet-core-8-smtpclient](./csharp-dotnet-core-8-smtpclient)
- [csharp-dotnet-core2-selenium](./csharp-dotnet-core2-selenium)
- [csharp-dotnet-core3](./csharp-dotnet-core3)
- [csharp-dotnet-core7-nunit](./csharp-dotnet-core7-nunit)
- [csharp-playwright-nunit-sms-otp](./csharp-playwright-nunit-sms-otp)
- [csharp-smtp-client-xunit](./csharp-smtp-client-xunit)
- [csharp-specflow-mstest-selenium](./csharp-specflow-mstest-selenium)
- [curl-imap-smtp](./curl-imap-smtp)
- [cypress-email-testing-starter](./cypress-email-testing-starter)
- [dart-email-testing](./dart-email-testing)
- [deno-email-api](./deno-email-api)
- [device-rendering](./device-rendering)
- [documentation-device-rendering](./documentation-device-rendering)
- [documentation-domains](./documentation-domains)
- [documentation-email-audit](./documentation-email-audit)
- [documentation-emails](./documentation-emails)
- [documentation-inbox-placement](./documentation-inbox-placement)
- [documentation-inboxes](./documentation-inboxes)
- [documentation-phones](./documentation-phones)
- [documentation-webhooks](./documentation-webhooks)
- [elixir-phoenix-hound](./elixir-phoenix-hound)
- [email-rendering-ci](./email-rendering-ci)
- [firebase-cross-browser-email-link](./firebase-cross-browser-email-link)
- [firebase-examples](./firebase-examples)
- [flutter-email-test](./flutter-email-test)
- [fsharp-email-mstest](./fsharp-email-mstest)
- [golang-email-test](./golang-email-test)
- [golang-imap-examples](./golang-imap-examples)
- [golang-smtp-client-test](./golang-smtp-client-test)
- [http-accelq-email-otp-test](./http-accelq-email-otp-test)
- [hurl](./hurl)
- [imap-smtp-examples](./imap-smtp-examples)
- [inbox-placement-ci](./inbox-placement-ci)
- [insomnia-test](./insomnia-test)
- [ios-swift-mailslurp-examples](./ios-swift-mailslurp-examples)
- [java-gradle-junit5](./java-gradle-junit5)
- [java-jakarta-mail](./java-jakarta-mail)
- [java-jmeter-loadtest](./java-jmeter-loadtest)
- [java-jmeter-sms-deliverability-loadtest](./java-jmeter-sms-deliverability-loadtest)
- [java-maven-junit-email-otp-match-test](./java-maven-junit-email-otp-match-test)
- [java-maven-junit4](./java-maven-junit4)
- [java-maven-selenium](./java-maven-selenium)
- [java-serenity-jbehave](./java-serenity-jbehave)
- [java-spring-boot](./java-spring-boot)
- [java-testng-selenium](./java-testng-selenium)
- [javascript-axios](./javascript-axios)
- [javascript-codecept-js](./javascript-codecept-js)
- [javascript-cypress-js](./javascript-cypress-js)
- [javascript-cypress-js-open-email](./javascript-cypress-js-open-email)
- [javascript-cypress-mailslurp-plugin](./javascript-cypress-mailslurp-plugin)
- [javascript-cypress-newsletter-signup](./javascript-cypress-newsletter-signup)
- [javascript-cypress-sms-testing](./javascript-cypress-sms-testing)
- [javascript-device-render](./javascript-device-render)
- [javascript-documentation-workflows](./javascript-documentation-workflows)
- [javascript-email-screenshot](./javascript-email-screenshot)
- [javascript-jest-puppeteer](./javascript-jest-puppeteer)
- [javascript-react-email](./javascript-react-email)
- [javascript-testcafe](./javascript-testcafe)
- [javascript-webdriver-io](./javascript-webdriver-io)
- [k6-email-load-test](./k6-email-load-test)
- [keycloak-email-verification](./keycloak-email-verification)
- [kotlin-email-test-example](./kotlin-email-test-example)
- [maizzle-device-previews](./maizzle-device-previews)
- [mjml-device-previews](./mjml-device-previews)
- [mulesoft-anypoint-java-selenium-test](./mulesoft-anypoint-java-selenium-test)
- [mulesoft-anypoint-munit-otp-test](./mulesoft-anypoint-munit-otp-test)
- [n8n-email-otp-test](./n8n-email-otp-test)
- [next-auth-example](./next-auth-example)
- [nim-unittests](./nim-unittests)
- [nodejs-nodemailer-smtp-example](./nodejs-nodemailer-smtp-example)
- [nodejs-smtp-email-attachments-test](./nodejs-smtp-email-attachments-test)
- [php-codeception-acceptance](./php-codeception-acceptance)
- [php-composer-phpunit](./php-composer-phpunit)
- [php-laravel-phpunit](./php-laravel-phpunit)
- [php-pest-wordpress-theme-test](./php-pest-wordpress-theme-test)
- [playwright-ai-email-testing](./playwright-ai-email-testing)
- [playwright-codegen-recorder-nocode](./playwright-codegen-recorder-nocode)
- [playwright-email-testing](./playwright-email-testing)
- [playwright-email-testing-starter](./playwright-email-testing-starter)
- [playwright-lowcode-testing](./playwright-lowcode-testing)
- [playwright-python-sms](./playwright-python-sms)
- [playwright-sms-2fa-real-number](./playwright-sms-2fa-real-number)
- [playwright-sms-testing](./playwright-sms-testing)
- [powershell-email-send-ps1](./powershell-email-send-ps1)
- [powershell-imap-smtp](./powershell-imap-smtp)
- [powershell-windows-cmd](./powershell-windows-cmd)
- [python-device-render](./python-device-render)
- [python-locust-load-test](./python-locust-load-test)
- [python2-pytest](./python2-pytest)
- [python3-django-playwright](./python3-django-playwright)
- [python3-pyunit](./python3-pyunit)
- [python3-robotframework](./python3-robotframework)
- [react-email-device-previews](./react-email-device-previews)
- [readyapi-mailslurp-example](./readyapi-mailslurp-example)
- [rlang-email-sending-in-r](./rlang-email-sending-in-r)
- [ruby-capybara-cucumber-selenium](./ruby-capybara-cucumber-selenium)
- [ruby-cucumber-test](./ruby-cucumber-test)
- [ruby-minitest-netsmtp-example](./ruby-minitest-netsmtp-example)
- [ruby-rspec](./ruby-rspec)
- [rust-selenium-email-testing](./rust-selenium-email-testing)
- [scala-gatling-loadtest](./scala-gatling-loadtest)
- [scala-scalatest-email](./scala-scalatest-email)
- [sendgrid](./sendgrid)
- [supabase-account-security](./supabase-account-security)
- [supabase-magic-link](./supabase-magic-link)
- [supabase-password-recovery](./supabase-password-recovery)
- [swift-email-smtp-examples](./swift-email-smtp-examples)
- [swift-xctest-example](./swift-xctest-example)
- [telnet-imap-smtp-sh](./telnet-imap-smtp-sh)
- [totp-mfa-auth0-selenium](./totp-mfa-auth0-selenium)
- [uipath-email-otp-test](./uipath-email-otp-test)
- [vercel-preview-sandbox](./vercel-preview-sandbox)
- [visualbasic](./visualbasic)
- [wait-for-methods-vitest](./wait-for-methods-vitest)

## Running locally
If you wish to run these examples yourself:
- clone the repository. 
- create an `.env` file in the root directory containing `API_KEY=your-mailslurp-api-key`. 
- to run an example `cd` into the directory and run `make test` or `API_KEY=your-api-key make test`.

## Static site
Examples are hosted statically on [mailtesting.net](https://www.mailtesting.net/). The site is built using Jeykll and hosted on GitHub pages. To update the site run `make` in the root directory. This will build the site. Commit the site and push to GitHub to update the live site.
