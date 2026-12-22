// T2: sign up on MailSlurp's SMS playground with a MailSlurp phone number and confirm the texted code.
// It needs an account that owns a phone number: set MAILSLURP_SMS_API_KEY (or MAILSLURP_KIPLING_API_KEY)
// and optionally MAILSLURP_PHONE_ID. Each run deletes the playground user afterwards so the same
// number can sign up again.
import { GetAllSmsMessagesSortEnum, GetPhoneNumbersPhoneCountryEnum } from "mailslurp-client";
import { mailslurp } from "../mailslurp.js";
import { SMS_PLAYGROUND, checkPlaygroundSignIn, throwawayPassword } from "./playground.js";
import type { Task } from "./types.js";

const smsAccountKey = () => process.env.MAILSLURP_SMS_API_KEY?.trim() || process.env.MAILSLURP_KIPLING_API_KEY?.trim();

async function findPhone(apiKey: string) {
  const ms = mailslurp(apiKey);
  const pinned = process.env.MAILSLURP_PHONE_ID?.trim();
  if (pinned) return ms.phoneController.getPhoneNumber({ phoneNumberId: pinned });
  const { content } = await ms.phoneController.getPhoneNumbers({ phoneCountry: GetPhoneNumbersPhoneCountryEnum.US });
  if (!content?.[0]) throw new Error("T2 needs a US phone number in the MailSlurp account.");
  return content[0];
}

export const t2SmsSignup: Task = {
  id: "t2-sms-signup",
  title: "Sign up and confirm a texted code",
  promptFile: "prompts/t2-sms-signup.txt",
  async unavailableReason() {
    const key = smsAccountKey();
    if (!key) return "Set MAILSLURP_SMS_API_KEY for an account that owns a phone number";
    return findPhone(key).then(() => null, (error: Error) => error.message);
  },
  async start() {
    const apiKey = smsAccountKey()!;
    const phone = await findPhone(apiKey);
    const password = throwawayPassword();
    const startedAt = new Date();
    return {
      vars: { PHONE: phone.phoneNumber, PASSWORD: password, SITE: SMS_PLAYGROUND },
      scope: { phoneNumberIds: [phone.id], accountApiKey: apiKey },
      secrets: { phoneId: phone.id, phone: phone.phoneNumber, password },
      async collectMessages() {
        const ms = mailslurp(apiKey);
        const page = await ms.smsController.getAllSmsMessages({
          phoneNumber: phone.id,
          since: startedAt,
          sort: GetAllSmsMessagesSortEnum.ASC,
          size: 50,
        });
        const messages = [];
        for (const sms of page.content ?? []) {
          const result = await ms.smsController.getSmsCodes({ smsId: sms.id }).catch(() => undefined);
          const codes = new Set<string>();
          if (result?.code) codes.add(result.code);
          for (const candidate of result?.candidates ?? []) codes.add(candidate.code);
          messages.push({ id: sms.id, createdAt: new Date(sms.createdAt).toISOString(), subject: null, codes: [...codes] });
        }
        return messages;
      },
      check: ({ runDir, screenshot }) =>
        checkPlaygroundSignIn({
          baseUrl: SMS_PLAYGROUND,
          username: phone.phoneNumber,
          password,
          runDir,
          screenshot,
          mask: [phone.phoneNumber, phone.phoneNumber.replace(/^\+1/, "")],
        }),
      cleanup: async () => undefined,
    };
  },
};
