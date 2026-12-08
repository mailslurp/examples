// One browser for the run, a fresh browser context for every scenario, and cleanup after each one.
import { After, AfterAll, Before, BeforeAll, Status } from "@cucumber/cucumber";
import { chromium } from "playwright";
import { deleteSignedInUser } from "./playground.js";

let browser;

BeforeAll(async function () {
  browser = await chromium.launch({ headless: process.env.HEADED !== "1" });
});

Before(async function () {
  // A new context has no cookies or local storage from earlier scenarios.
  this.context = await browser.newContext({ viewport: { width: 1000, height: 760 } });
  this.page = await this.context.newPage();
});

After(async function ({ result, pickle }) {
  // Attach the last screen to the HTML report, pass or fail.
  if (this.page && this.page.url() !== "about:blank") {
    const png = await this.page.screenshot();
    this.attach(png, { mediaType: "image/png", fileName: `${pickle.name}.png` });
  }
  // The SMS playground allows one account per phone number, so remove the user we created.
  if (this.phone && result?.status === Status.PASSED) await deleteSignedInUser(this.page);
  // Delete the inbox this scenario created. Phone numbers belong to the account and stay.
  if (this.inbox) await this.mailslurp.deleteInbox(this.inbox.id);
  await this.context?.close();
});

AfterAll(async function () {
  await browser?.close();
});
