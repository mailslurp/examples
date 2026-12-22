// Measures the two ways to wait for an email side by side: MailSlurp's wait endpoint (one held
// request) and browser.waitUntil listing the inbox every 250 ms. Each round asks the app for a new
// verification code and waits for it one way or the other. The waits go into the timings CSV.
import { $, expect } from "@wdio/globals";
import { newInbox, pollForEmail, waitForEmail } from "../support/mailslurp.ts";
import { clickAndNoteTime, newPassword, signUp } from "../support/northwind.ts";

const ROUNDS = Number(process.env.WAIT_ROUNDS ?? 4);

describe("wait strategies", () => {
  it(`waits for ${ROUNDS} codes each way`, async () => {
    const inbox = await newInbox();
    const since = await signUp({ name: "Katherine Johnson", email: inbox.emailAddress, password: newPassword() });
    await waitForEmail({ inbox, subject: "Verify your email", since, label: "verification code" });

    for (let round = 0; round < ROUNDS * 2; round++) {
      const resentSince = await clickAndNoteTime("Send a new code");
      await expect($("[role=status]")).toHaveText("We sent you a new code.", { containing: true });
      // Alternate, so both ways see the same conditions over the run.
      const wait = round % 2 === 0 ? waitForEmail : pollForEmail;
      const email = await wait({ inbox, subject: "Verify your email", since: resentSince, label: "resent code (strategy)" });
      expect(new Date(email.createdAt).getTime()).toBeGreaterThan(resentSince.getTime() - 1_000);
    }
  });
});
