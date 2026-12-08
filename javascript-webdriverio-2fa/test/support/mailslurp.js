// One MailSlurp client for all specs. The API key comes from the environment, never from the browser.
import { MailSlurp } from "mailslurp-client";

const apiKey = process.env.MAILSLURP_API_KEY;
if (!apiKey) throw new Error("Set MAILSLURP_API_KEY to run these tests.");

export const mailslurp = new MailSlurp({ apiKey });
