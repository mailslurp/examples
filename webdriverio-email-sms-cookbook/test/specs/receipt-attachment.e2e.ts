// Recipe: check a receipt email's HTML, its link and its PDF attachment.
import { $, browser, expect } from "@wdio/globals";
import { PDFDocument } from "pdf-lib";
import { mailslurp, newInbox, waitForEmail } from "../support/mailslurp.ts";
import { clickAndNoteTime, createVerifiedAccount } from "../support/northwind.ts";

//<gen>wdio_cookbook_receipt
describe("receipt email", () => {
  it("shows the order total, links back to the app and attaches a PDF", async () => {
    const appOrigin = new URL(browser.options.baseUrl!).origin;
    const inbox = await newInbox();
    await createVerifiedAccount(inbox);
    const orderNumber = await $("[data-testid=order-number]").getText();
    const total = await $("[data-testid=order-total]").getText();

    const since = await clickAndNoteTime("Email my receipt");
    await expect($("[role=status]")).toHaveText("We have emailed your receipt.", { containing: true });
    const email = await waitForEmail({ inbox, subject: `(order ${orderNumber})`, since, label: "receipt" });
    expect(email.subject).toMatch(/^Your tickets for .+ \(order NW-\d{6}\)$/);

    // Load the email's HTML into the browser and assert on it like any page.
    await browser.execute((html) => {
      document.open();
      document.write(html);
      document.close();
    }, email.body ?? "");
    await expect($("h1")).toHaveText("Your tickets are confirmed");
    await expect($("[data-order]").$("tr*=Total paid")).toHaveText(total, { containing: true });
    const href = await $("a=View your tickets").getAttribute("href");
    expect(new URL(href!).origin).toBe(appOrigin);

    // One PDF, with the right name, that opens and belongs to this order.
    expect(email.attachments).toHaveLength(1);
    const attachmentId = email.attachments![0];
    const meta = await mailslurp.emailController.getAttachmentMetaData({ emailId: email.id, attachmentId });
    expect(meta.name).toBe(`northwind-receipt-${orderNumber}.pdf`);
    expect(meta.contentType).toBe("application/pdf");
    const file = await mailslurp.emailController.downloadAttachmentBase64({ emailId: email.id, attachmentId });
    const pdf = await PDFDocument.load(file.base64FileContents!); // pdf-lib reads base64 directly
    expect(pdf.getTitle()).toBe(`Northwind Tickets receipt ${orderNumber}`);
    expect(pdf.getPageCount()).toBe(1);
  });
});
//</gen>
