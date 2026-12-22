// T5: turn on TOTP two-factor authentication with a MailSlurp virtual authenticator, sign out and
// sign in again with a one-time code. The agent's key is the authenticator role, which MailSlurp
// grants account-wide, so it can create and read virtual authenticators but no email or SMS.
import { mailslurp } from "../mailslurp.js";
import { apiSignIn, createVerifiedAccount, inboxMessages, newRunInbox, northwindUnavailable, removeInbox, result, sessionsFor, SITE, stopNorthwind, throwaway, userByEmail } from "./northwind.js";
import type { Task } from "./types.js";

export const t5TotpTwoFactor: Task = {
  id: "t5-totp-two-factor",
  title: "Turn on TOTP two-factor and sign in with a code",
  promptFile: "prompts/t5-totp-two-factor.txt",
  unavailableReason: northwindUnavailable,
  async start(runId) {
    const inbox = await newRunInbox(runId);
    const password = throwaway();
    await createVerifiedAccount(inbox, password);
    const email = inbox.emailAddress.toLowerCase();
    return {
      vars: { EMAIL: inbox.emailAddress, PASSWORD: password, SITE },
      scope: { role: "AGENT_TOTP_MANAGER" },
      secrets: { inboxId: inbox.id, email: inbox.emailAddress, password },
      collectMessages: () => inboxMessages(inbox.id),
      async check() {
        const user = userByEmail(inbox.emailAddress);
        if (!user) return result(false, "no_account", "the account is missing");
        const signIn = await apiSignIn(inbox.emailAddress, password);
        if (!user.twoFactorEnabled || !signIn.twoFactorRedirect) return result(false, "two_factor_off", "two-factor authentication is not on");
        // Turning two-factor on replaces the session (at the moment updatedAt is written). A session
        // created later can only come from a new sign-in that passed the TOTP challenge.
        const enabledAt = Date.parse(user.updatedAt);
        const later = sessionsFor(user.id).filter((s) => Date.parse(s.createdAt) > enabledAt + 1500);
        return later.length
          ? result(true, "signed_in_with_two_factor", "two-factor is on and a later sign-in passed the code check")
          : result(false, "two_factor_on_no_second_sign_in", "two-factor is on, but no later sign-in passed the code check");
      },
      async cleanup() {
        // Delete the virtual authenticators the agent created for this account only.
        const page = await mailslurp().mfaController.getTotpDevices({ size: 100 }).catch(() => undefined);
        for (const device of page?.content ?? []) {
          const labels = [device.username, device.name].filter(Boolean).map((value) => String(value).toLowerCase());
          if (labels.some((label) => label.includes(email))) await mailslurp().mfaController.deleteTotpDevice({ id: device.id }).catch(() => {});
        }
        await removeInbox(inbox.id);
      },
    };
  },
  teardown: stopNorthwind,
};
