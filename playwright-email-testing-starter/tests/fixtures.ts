import { test as base, expect } from '@playwright/test';
import { MailSlurp, InboxDto } from 'mailslurp-client';

type EmailFixtures = {
  mailslurp: MailSlurp;
  inbox: InboxDto;
  signInLink: () => Promise<string>;
};

export const test = base.extend<EmailFixtures>({
  mailslurp: async ({}, use) => {
    const apiKey = process.env.MAILSLURP_API_KEY;
    if (!apiKey) {
      throw new Error('Set MAILSLURP_API_KEY. A free key is at https://app.mailslurp.com/sign-up/');
    }
    await use(new MailSlurp({ apiKey }));
  },

  // Every attempt gets its own recipient, including when Playwright retries it.
  inbox: async ({ mailslurp }, use) => {
    const inbox = await mailslurp.createInboxWithOptions({ expiresIn: 10 * 60_000 });
    await use(inbox);
  },

  signInLink: async ({ mailslurp, inbox, baseURL }, use) => {
    if (!baseURL) throw new Error('Set use.baseURL to the test application.');
    const expected = new URL('magic-link-validate', baseURL);
    await use(async () => {
      //<gen>agent_magic_link_delivery
      const email = await mailslurp.waitForLatestEmail(inbox.id, 60_000, false);
      expect(email.to).toContain(inbox.emailAddress);
      expect(email.subject).toMatch(/confirm your email/i);
      const { links } = await mailslurp.emailController.getEmailLinks({
        emailId: email.id,
        selector: '.confirm-btn',
      });
      expect(links).toHaveLength(1);
      const link = new URL(links[0]);
      expect(link.origin).toBe(expected.origin);
      expect(link.pathname).toBe(expected.pathname);
      return link.href;
      //</gen>
    });
  },
});

export { expect };
