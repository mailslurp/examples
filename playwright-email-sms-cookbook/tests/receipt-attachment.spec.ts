// Recipe: check a receipt email's HTML, its link and its PDF attachment.
import { PDFDocument } from "pdf-lib";
import { test, expect } from "./fixtures";
import { createVerifiedAccount } from "./lib/northwind";

//<gen>cookbook_receipt_attachment
test("the receipt email shows the order total, links back and attaches a PDF", async ({ page, context, inbox, mail, mailslurp, baseURL }) => {
  await createVerifiedAccount(page, mail, inbox);
  const orderNumber = await page.getByTestId("order-number").innerText();
  const total = await page.getByTestId("order-total").innerText();

  const since = new Date();
  await page.getByRole("button", { name: "Email my receipt" }).click();
  await expect(page.getByRole("status")).toHaveText("We have emailed your receipt.");
  const email = await mail.waitForEmail({ subject: `(order ${orderNumber})`, since, label: "receipt" });
  expect(email.subject).toMatch(/^Your tickets for .+ \(order NW-\d{6}\)$/);

  // Load the HTML into a blank page and assert on it with ordinary locators.
  const preview = await context.newPage();
  await preview.setContent(email.body ?? "");
  await expect(preview.getByRole("heading", { name: "Your tickets are confirmed" })).toBeVisible();
  await expect(preview.locator("[data-order] tr", { hasText: "Total paid" })).toContainText(total);
  const href = await preview.getByRole("link", { name: "View your tickets" }).getAttribute("href");
  expect(new URL(href!).origin).toBe(new URL(baseURL!).origin);
  await preview.close();

  // One PDF, with the right name, that opens and belongs to this order.
  expect(email.attachments).toHaveLength(1);
  const attachmentId = email.attachments![0];
  const meta = await mailslurp.emailController.getAttachmentMetaData({ emailId: email.id, attachmentId });
  expect(meta.name).toBe(`northwind-receipt-${orderNumber}.pdf`);
  expect(meta.contentType).toBe("application/pdf");
  const file = await mailslurp.emailController.downloadAttachmentBase64({ emailId: email.id, attachmentId });
  const pdf = await PDFDocument.load(Buffer.from(file.base64FileContents, "base64"));
  expect(pdf.getTitle()).toBe(`Northwind Tickets receipt ${orderNumber}`);
  expect(pdf.getPageCount()).toBe(1);
});
//</gen>
