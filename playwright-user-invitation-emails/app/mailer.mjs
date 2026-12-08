// Sends the app's email through the MailSlurp API, from an inbox the test run creates.
// A real app would use its own email provider here; the rest of the app doesn't change.
import { MailSlurp } from "mailslurp-client";

export function createMailer(env) {
  const mailslurp = env.MAILSLURP_API_KEY ? new MailSlurp({ apiKey: env.MAILSLURP_API_KEY }) : null;
  let senderInboxId = env.MAILSLURP_SENDER_INBOX_ID ?? null;
  return {
    setSender(inboxId) {
      senderInboxId = inboxId;
    },
    async send({ to, subject, html }) {
      if (!mailslurp || !senderInboxId) throw new Error("Email isn't configured: set MAILSLURP_API_KEY and a sender inbox");
      try {
        return await mailslurp.inboxController.sendEmailAndConfirm({
          inboxId: senderInboxId,
          // useInboxName shows the sender inbox's name ("Demo App") as the From name.
          sendEmailOptions: { to: [to], subject, body: html, isHTML: true, useInboxName: true },
        });
      } catch (err) {
        // The SDK throws the HTTP response; surface its body.
        throw new Error(typeof err?.text === "function" ? `Send failed: ${err.status} ${await err.text()}` : String(err));
      }
    },
  };
}
