import { MailSlurp } from "mailslurp-client";

const { MAILSLURP_API_KEY: apiKey, INBOX_ID: inboxId, SUBJECT_MARKER: marker,
  EXPECTED_TEXT: text, EXPECTED_HOST: host } = process.env;
if (![apiKey, inboxId, marker, text, host].every(value => value?.trim())) {
  throw new Error("Set MAILSLURP_API_KEY, INBOX_ID, SUBJECT_MARKER, EXPECTED_TEXT and EXPECTED_HOST");
}
const ms = new MailSlurp({ apiKey });
const since = new Date();
console.log("Ready. Send one proof to your dedicated test inbox now.");
const email = await ms.waitController.waitForLatestEmail({ inboxId, since, timeout: 60000 });
if (email.inboxId !== inboxId || !email.subject?.includes(marker) ||
    !email.body?.includes(text)) throw new Error("Check the inbox, subject marker and body text");

const { links } = await ms.emailController.getEmailLinks({ emailId: email.id });
const found = links.some(link => {
  if (!URL.canParse(link)) return false;
  const url = new URL(link);
  return url.protocol === "https:" && !url.username && !url.password &&
    url.host === host.toLowerCase();
});
if (!found) throw new Error("Expected an HTTPS link to the test host");
console.log("Provider proof verified");
