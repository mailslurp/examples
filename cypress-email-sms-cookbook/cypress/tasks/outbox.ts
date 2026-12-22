// Read texts from the demo app's test outbox. The app's memory SMS transport keeps texts
// in the server process and only answers GET /__test/outbox with the TEST_OUTBOX_TOKEN.
// Polling happens here in Node: Cypress runs a task once and doesn't retry it.
export const SMS_TIMEOUT_MS = Number(process.env.SMS_TIMEOUT_MS ?? 30_000);

export type Text = { to: string; body: string; sentAt: string };

//<gen>cypress_cookbook_outbox_task
export function outboxTasks({ appUrl, token }: { appUrl: string; token?: string }) {
  return {
    async "northwind:waitForSms"({ to, since }: { to: string; since: string }) {
      if (!token) throw new Error("TEST_OUTBOX_TOKEN is not set. Start the app and Cypress with scripts/with-app.mjs.");
      const started = Date.now();
      const query = new URLSearchParams({ channel: "sms", to, since });
      while (Date.now() - started < SMS_TIMEOUT_MS) {
        const response = await fetch(`${appUrl}/__test/outbox?${query}`, {
          headers: { authorization: `Bearer ${token}` },
        });
        if (!response.ok) throw new Error(`Test outbox answered ${response.status}. Is TEST_OUTBOX_TOKEN shared with the app?`);
        const texts: Text[] = await response.json();
        if (texts.length) return { text: texts.at(-1)!, waitMs: Date.now() - started };
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
      throw new Error(`No text to ${to} within ${SMS_TIMEOUT_MS} ms`);
    },
  };
}
//</gen>
