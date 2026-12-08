# Test user invitation emails end to end with Playwright

Playwright tests for a team invitation flow, using real email. An admin invites someone to their team, the invitation arrives in a real inbox, and the test follows its link in a second browser, as the invitee would. Further tests check that the link works once, only for the invited address, and stops working when it's revoked, replaced by a resend, or expired.

The guide that walks through this example is [How to Test User Invitation Emails End to End](https://www.mailslurp.com/guides/test-user-invitation-emails/).

## What's in here

- `app/server.mjs`: a small team app with an in-memory store. Users sign up with a team, admins invite people by email, and the invitee accepts by creating an account or signing in. Invite tokens are random, stored hashed, single-use, bound to the invited address and expire (seven days by default, `INVITE_TTL_MS` to change it). Admins can resend or revoke a pending invite, and the inviter gets a "joined" email.
- `app/mailer.mjs`: sends the app's email through the [MailSlurp](https://www.mailslurp.com) API, so the example needs no SMTP server. A real app would use its own email provider here.
- `tests/invites.ts`: shared steps and a `newInbox()` fixture that creates real MailSlurp inboxes and deletes them after each test.
- `tests/invitations.spec.ts`: the two-user flow, link reuse, a signed-in wrong user, revoke, resend and an existing user joining a second team.
- `tests/expiry.spec.ts`: an expired invite, against a second copy of the app started with `INVITE_TTL_MS=5000`.
- `tests/global-setup.ts`: creates the inbox the app sends from and hands its ID to the app.

Each test gets two inboxes, one for the admin and one for the invitee, so tests can run in parallel without reading each other's mail.

## Run it

Use Node.js 22.12 or later and a [MailSlurp API key](https://app.mailslurp.com/sign-up/). From this folder:

```sh
npm ci
npx playwright install chromium
export MAILSLURP_API_KEY=your-api-key
npm test
```

Or, inside the examples repository with `API_KEY` set in `../.env`, run `make test`.

Playwright starts both copies of the app (ports 4630 and 4631) with `webServer`, the global setup creates the sender inbox, and seven tests run. Expect them all to pass in about half a minute; most of that is waiting for real email. Each run sends 12 emails from your account.

The main test saves `invite-email.png`, `pending-invite.png` and `joined-team.png` to its folder under `test-results/`.

## How the test reads the invite link

```ts
const email = await mailslurp.waitController.waitForLatestEmail({ inboxId: inbox.id, since, unreadOnly: true, timeout: 60_000 });
const { links } = await mailslurp.emailController.getEmailLinks({ emailId: email.id });
const inviteLinks = [...new Set(links)].filter((href) => new URL(href).pathname === "/invites/accept");
expect(inviteLinks, "exactly one invite link").toHaveLength(1);

const link = new URL(inviteLinks[0]);
expect(link.origin, "the link points at this app").toBe(new URL(baseURL).origin);
expect(link.searchParams.get("token"), "an unguessable token").toMatch(/^[\w-]{43}$/);
```

The email has the link twice (the button and a fallback line), so the test removes duplicates before checking there is exactly one invite link. Against a deployed environment, also assert `https:` and your real host.

## Point it at your own app

Change the `baseURL` values and `webServer` entries in `playwright.config.ts`, and the selectors and messages in `tests/invites.ts` and the specs. Your app sends invitations through its own email provider, so drop `tests/global-setup.ts`. For the expiry test, start a test environment with a short invite lifetime rather than waiting out a production one.

`TEST_HOOKS=1` enables the app's `/test/mail-sender` endpoint, which only exists so the test run can choose the sender inbox. Don't copy it into production code.
