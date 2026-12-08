const { defineConfig } = require("cypress");
const { MailSlurp } = require("mailslurp-client");

module.exports = defineConfig({
  e2e: {
    supportFile: false,
    baseUrl: process.env.CYPRESS_BASE_URL || "https://playground.mailslurp.com",
    viewportWidth: 1000,
    viewportHeight: 760,
    setupNodeEvents(on, config) {
      const apiKey = process.env.MAILSLURP_API_KEY;
      if (!apiKey) throw new Error("Set MAILSLURP_API_KEY");
      const mail = new MailSlurp({ apiKey });

      async function receive({ inboxId, address, since, subject }) {
        const email = await mail.waitController.waitForMatchingFirstEmail({
          inboxId, since: new Date(since), timeout: 60_000, unreadOnly: false,
          matchOptions: {
            matches: [{ field: "SUBJECT", should: "CONTAIN", value: subject }],
          },
        }).catch(() => {
          throw new Error(`No email with "${subject}" in the subject arrived within 60 seconds`);
        });
        if (!email.to.includes(address)) throw new Error("Unexpected email recipient");
        return email;
      }

      on("task", {
        createTestInbox: () => mail.createInboxWithOptions({ expiresIn: 600_000 }),
        async receiveOtp(input) {
          const email = await receive(input);
          const result = await mail.emailController.getEmailCodes({
            emailId: email.id,
            extractCodesOptions: {
              method: "PATTERN", allowFallback: false,
              minLength: 6, maxLength: 6, maxCandidates: 5,
            },
          });
          const candidates = new Set(result.candidates.map(item => item.code));
          if (!result.found || typeof result.code !== "string" ||
              !/^[0-9]{6}$/.test(result.code) || candidates.size !== 1 ||
              !candidates.has(result.code)) {
            throw new Error("Expected one six-digit verification code");
          }
          return result.code;
        },
        async receiveLink({ host, path, ...input }) {
          const email = await receive(input);
          const { links } = await mail.emailController.getEmailLinks({ emailId: email.id });
          const matches = links.filter(href => {
            const url = new URL(href);
            return url.host === host && url.pathname === path;
          });
          if (matches.length !== 1) throw new Error(`Expected one ${host}${path} link`);
          return matches[0];
        },
        async deleteTestInbox(inboxId) {
          await mail.inboxController.deleteInbox({ inboxId });
          return null;
        },
      });
      return config;
    },
  },
});
