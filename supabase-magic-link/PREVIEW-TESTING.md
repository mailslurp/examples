# Test Supabase Auth emails on two previews with Playwright

A sign-in link can open the right app on the wrong branch. A second test might even use that link before the first test reads it. This example follows a new customer through signup, a returning visit and a password reset. Two Playwright contexts run at once. Each must receive only the messages for its own sandbox and return to its own app.

![A test customer requests a sign-in link](images/request-link.png)

## Try it locally with real SMTP capture

Use Node 22.12 or newer, Docker and a MailSlurp account with room for two new virtual inboxes and eight captures. Set `MAILSLURP_API_KEY` in the runner environment. The test uses ports 4311, 4312, 4321 and 4322 on loopback. It ignores the staging app's `.env.local`.

```sh
npm ci
npx playwright install chromium
docker pull postgres:16.8-alpine
docker pull supabase/gotrue:v2.200.0
npm test
npm run test:local-auth
```

[The local runner](test/local-auth.js) starts two disposable Supabase Auth servers, each with a separate database and Vite app. It gives each server a different capture-only login. Auth connects to MailSlurp on port 465. Recipients use `example.test`. No Vercel or Supabase account is needed for this run.

The runner shortens the link lifetime to 20 seconds on these two containers only. It opens an expired link, confirms that the visitor stays signed out, then requests and uses a fresh link. Finally it verifies password recovery. Allow about a minute. Cleanup revokes both logins, checks the credential lists, deletes the test inboxes and removes the containers and networks. If interrupted, check for remaining `auth-test-` resources. Inboxes expire after an hour.

## Connect two Vercel previews

Use a dedicated Vercel project rooted at `supabase-magic-link`. Choose Vite, `npm run build` and `dist`. Create two preview branches, each paired with a separate disposable Supabase project or [Supabase preview branch](https://supabase.com/docs/guides/deployment/branching). Never point this example at a live user database.

1. In MailSlurp create a new [SMTP sandbox](https://app.mailslurp.com/inboxes/create?mode=capture&provider=supabase) for each branch. In **Setup → Supabase** copy the dedicated login beginning with `mscap_`. Record the sandbox ID and its email address for each run.

   ![MailSlurp Setup showing the Supabase preset with example credentials](images/setup.png)

2. In each Supabase test project open **Authentication → Emails → SMTP Settings**. Use the matching sandbox email as the sender, enter a display name and use the dedicated password. Ensure email confirmation is enabled and no Send Email Hook overrides SMTP. Keep the standard link templates and English subjects.

   ![Supabase dashboard showing mailslurp.mx on port 465](images/supabase-host.jpg)

3. In **Authentication → URL Configuration** set the site URL to the branch preview origin. Allow the exact callback including the trailing slash, for example `https://coffee-a.vercel.app/`. Check the other branch has its own callback.
4. In Vercel set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for the matching **Preview** branch and redeploy. These are the only two variables the browser needs. Supabase Auth owns the SMTP connection. For receipts generated in a Vercel Function use the [order example](../vercel-preview-sandbox/README.md).
5. Give the trusted runner the following environment variables. Use independently verified origins with no path or trailing slash. For a protected test project, supply a project-scoped [Vercel automation secret](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) as `VERCEL_AUTOMATION_BYPASS_SECRET`. Never pass it to untrusted pull requests.

| Runner input | Preview A | Preview B |
| --- | --- | --- |
| Vercel branch origin | `PREVIEW_A` | `PREVIEW_B` |
| Supabase project origin | `SUPABASE_A` | `SUPABASE_B` |
| Sandbox UUID | `INBOX_A` | `INBOX_B` |
| Sender email | `SENDER_A` | `SENDER_B` |

Run `npm run test:previews` with `MAILSLURP_API_KEY` set on the runner. This mode expects two existing hosted deployments. It waits 65 seconds between Auth requests and leaves hosted expiry settings unchanged. Revoke each test login and discard the disposable branches and test users after the run. Remove the preview settings and temporary inboxes. The hosted runner never deletes supplied projects or inboxes.

## Verify the message and the session

Record the start time immediately before clicking the button. [The capture helper](test/capture.js) uses the published HTTP wait endpoint when the installed SDK lacks `waitForCapturedEmail`. It reads the full captured message through the sent controller.

```js
const since = new Date();
await page.getByRole('button', { name: 'Send sign-in link' }).click();
const { id, url } = await capture(target, since, 'magiclink');
await page.goto(url);
await expect(page.getByLabel('Signed-in email')).toHaveText(target.to);
```

The first message has action `signup`. A returning user gets `magiclink`. [The link selector](test/links.js) checks the project origin, verification path, action and exact redirect. It rejects duplicate parameters and ambiguous links. The original browser exchanges the callback code with its PKCE verifier. After a reload the app calls `auth.getUser()` and displays the address that requested the link.

![The same synthetic customer signed in after reloading](images/verified-session.png)

A password reset must have action `recovery`. The test sets a fresh random password, reloads, checks the account and signs out. Keep one-time links, traces and passwords out of logs.

![The recovery flow before the password is entered](images/recovery.png)

## Prove isolation

The [Playwright runner](test/previews.js) compares the captured IDs with the actual rows in `/sent/search`. Offset pagination can return `totalElements: -1`. Each search for the other preview's recipient must return an empty list. A bounded capture wait for that same recipient must return HTTP 408. A 401, a transport error or an empty result for both users fails the run.

The app screenshots show local Supabase Auth with real MailSlurp captures. The SMTP fields are from the hosted Supabase settings screen. The local run does not check Vercel deployment settings or hosted branch provisioning.
