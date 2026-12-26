# Test queued Laravel password resets in an SMTP sandbox

Prove that a worker generates one usable password reset after a retry. This small Laravel 13 project uses a database queue, an in-memory SQLite database, Laravel's password broker and two real `queue:work --once` calls in one CLI process. There is no web server or permanent user database.

## Run locally

Use PHP 8.3 or later with DOM and PDO SQLite, and Composer.

```sh
composer install
php test.php
```

The offline test uses Laravel’s array mailer. It checks the login guard, swaps in a stale inbox between attempts and checks the worker stops before issuing a token. It also tests a successful retry, the recipient, link destination and token invalidation.

## Check the actual SMTP capture

Supply `MAILSLURP_API_KEY` through your shell’s secret manager or CI secrets. The live test uses one temporary virtual inbox and one sandbox capture from your allowance.

```sh
php test.php --live
```

1. [Sandbox.php](app/Sandbox.php) creates an expiring virtual inbox and a capture-only SMTP login. It pins the host and implicit TLS port, and checks the login belongs to this inbox. The mailer has no fallback or inherited SMTP URL.
2. [ResetJob.php](app/ResetJob.php) releases the first attempt before SMTP. On retry it builds the mailer again and issues the token inside the worker. Only the inbox ID and a unique synthetic address are queued.
3. [test.php](test.php) waits in **Sent** using the inbox, recipient, start time and subject. It checks there is one matching receipt, extracts the link from the stored HTML and verifies the exact staging URL, address and token with Laravel. It never opens the link. The login is revoked and the test inbox is deleted in cleanup.

Expected output includes `PASS: two attempts, one reset, valid token, invalid after deletion.`

## Use this pattern in your app

Record the UTC start time **before** dispatch. Give parallel tests distinct addresses such as `alex+<run-id>@example.test`. Keep SMTP secrets in the worker environment and use an isolated staging queue. Restart long-lived workers after changing credentials. Never point the test at a production mailer. Avoid logging the message, URL or queue secrets.

The retry here happens before handoff. If the connection fails after SMTP accepts a message, check the capture before retrying. A queue alone cannot guarantee exactly-once delivery.

[MailSlurp SMTP sandbox](https://www.mailslurp.com/product/email-sandbox/) · [Laravel queues](https://laravel.com/docs/13.x/queues) · [Laravel mail](https://laravel.com/docs/13.x/mail)
