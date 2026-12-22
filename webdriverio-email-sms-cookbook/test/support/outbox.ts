// Texts from the demo app's memory SMS transport. The app keeps them in its own process and
// serves them on a test-only endpoint that needs TEST_OUTBOX_TOKEN, which wdio.conf.ts shares
// between the app and the workers.
import { browser } from "@wdio/globals";
import { SMS_TIMEOUT_MS } from "./timeouts.ts";
import { recordWait } from "./timings.ts";

export type Text = { to: string; body: string; sentAt: string };

//<gen>wdio_cookbook_wait_for_sms
// browser.waitUntil isn't only for the page: it retries any async function until it returns
// something truthy. Here it asks the app's test outbox for texts to this number every 250 ms.
export async function waitForSms({ to, since, label = "sms code" }: { to: string; since: Date; label?: string }): Promise<Text> {
  const token = process.env.TEST_OUTBOX_TOKEN;
  if (!token) throw new Error("TEST_OUTBOX_TOKEN is not set. wdio.conf.ts sets it when it starts the app.");
  const query = new URLSearchParams({ channel: "sms", to, since: since.toISOString() });
  const started = Date.now();
  const text = await browser.waitUntil(
    async () => {
      const response = await fetch(`${process.env.APP_URL}/__test/outbox?${query}`, {
        headers: { authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Test outbox answered ${response.status}. Is TEST_OUTBOX_TOKEN shared with the app?`);
      const texts: Text[] = await response.json();
      return texts.at(-1);
    },
    { timeout: SMS_TIMEOUT_MS, interval: 250, timeoutMsg: `No text to ${to} within ${SMS_TIMEOUT_MS} ms` },
  );
  recordWait({
    kind: "sms",
    label,
    strategy: "outbox",
    waitMs: Date.now() - started,
    deliveryMs: new Date(text.sentAt).getTime() - since.getTime(),
  });
  return text;
}
//</gen>
