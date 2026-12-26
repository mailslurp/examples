# Check a Vercel preview email with Playwright and an SMTP sandbox

A customer clicks **View order** in a receipt. If a preview build uses the live store's URL, the email looks right but opens the wrong site. This example checks the captured HTML, follows the link and compares the order number with the page that opens.

![Order confirmation rendered from the actual sandbox capture](images/receipt.png)

## Run the receipt test locally

Use Node 22.12 or newer. Supply `MAILSLURP_API_KEY` in the test runner's environment. The test uses one temporary inbox and one capture. It requires an outbound TLS connection to MailSlurp.

```sh
npm ci
npx playwright install chromium
npm test
npm run test:local
```

[The local runner](test/local.js) creates a virtual inbox and a temporary capture-only SMTP login. It calls the same mailer as the Vercel Function. The recipient is generated under `example.test`. The test never places an order or calls a payment service.

The email above came from MailSlurp's sent-message API. In local mode Playwright serves [the order page](index.html) from disk at the expected preview URL. It verifies that the rendered order matches the receipt. The runner then revokes the login, checks for SMTP rejection code 535 and deletes the temporary inbox.

![The preview displays the same order number as the captured receipt](images/order.png)

## Connect a Vercel preview

Create a disposable Vercel project rooted at `vercel-preview-sandbox`. Use the **Other** preset for the static page and Node Function. Create a preview branch and copy its stable branch URL.

In [MailSlurp Setup](https://app.mailslurp.com/inboxes/create?mode=capture&provider=vercel) choose **Vercel**. Each preview should have a separate sandbox login.

![The MailSlurp Vercel preset with example values](images/setup.png)

In Vercel open **Settings → Environment Variables**. Scope each variable to **Preview** and the selected Git branch. Redeploy after saving. [Vercel preview variables](https://vercel.com/docs/environment-variables/manage-across-environments) · [MailSlurp setup walkthrough](https://www.mailslurp.com/guides/vercel-preview-email-testing/)

| Setting | Value | Where it belongs |
| --- | --- | --- |
| `SMTP_HOST` | `mailslurp.mx` | Preview server |
| `SMTP_PORT` | TLS port from Setup, 465 or 2465 | Preview server |
| `SMTP_USER` and `SMTP_PASSWORD` | Dedicated `mscap_` login and its password | Preview server secrets |
| `PREVIEW_ORIGIN` | Exact branch origin such as `https://coffee-a.vercel.app` | Preview server and runner |
| `PREVIEW_TEST_KEY` | Fresh random secret of at least 32 characters | Preview server and runner secrets |
| `SANDBOX_ID` | UUID of this branch's virtual inbox | Runner |
| `MAILSLURP_API_KEY` | MailSlurp account API key | Runner secret |

Use a trusted test branch and get the expected preview origin independently of the email. With deployment protection enabled, set the project's [automation secret](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) in the runner as `VERCEL_AUTOMATION_BYPASS_SECRET`. Keep all secrets out of public client variables and untrusted pull requests.

Run `npm run test:preview`. [The Function](api/receipt.js) requires a test key, preview environment, matching branch URL when provided by Vercel, and a dedicated capture login. It chooses the order and recipient itself. [The test](test/check.js) waits for the recipient from that request and reads the full email through the SDK. Older SDK versions use the same HTTP wait endpoint.

```js
const { content } = await mail.sentController.getRawSentEmailJson({ emailId: sent.id });
const main = parseFragment(content).childNodes.find(node => node.tagName === 'main');
const link = main.childNodes.find(node => node.tagName === 'a');
const href = link.attrs.find(attr => attr.name === 'href').value;
if (href !== origin + '/?order=' + order) throw new Error('Wrong order link');
```

A wrong host, missing capture or incorrect order fails the test. In **Sent**, open the captured receipt to inspect its HTML, run an email audit or preview it on devices. Inbox placement requires a separate delivery test.

Remove the branch settings and test key, revoke the capture login and discard the test inbox after the hosted run. The hosted runner leaves credentials you supply in place.

## Does this also capture Supabase Auth mail?

Supabase Auth uses its own SMTP configuration. For signup, magic links and password recovery, [configure each Supabase branch separately](../supabase-magic-link/PREVIEW-TESTING.md). The screenshots here show the local run with live MailSlurp capture. A hosted run additionally checks Vercel routing, branch variables and deployment protection.
