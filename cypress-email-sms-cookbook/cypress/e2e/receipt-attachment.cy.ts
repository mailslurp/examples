// Recipe: check a receipt email's HTML, its link and its PDF attachment.
import type { InboxDto } from "mailslurp-client";
import { PDFDocument } from "pdf-lib";
import { API } from "../support/timeouts";

//<gen>cypress_cookbook_receipt
describe("receipt email", () => {
  beforeEach(() => {
    cy.newInbox().as("inbox").then((inbox) => cy.createVerifiedAccount(inbox));
  });

  it("shows the order total, links back to the app and attaches a PDF", function () {
    const inbox: InboxDto = this.inbox;
    const appOrigin = new URL(Cypress.config("baseUrl")!).origin;
    cy.get("[data-testid=order-number]").invoke("text").as("orderNumber");
    cy.get("[data-testid=order-total]").invoke("text").as("total");

    cy.clickAndNoteTime("Email my receipt")
      .then((since) => {
        cy.contains("[role=status]", "We have emailed your receipt.");
        return cy.get<string>("@orderNumber").then((orderNumber) =>
          cy.waitForEmail({ inbox, subject: `(order ${orderNumber})`, since, label: "receipt" }),
        );
      })
      .as("email");

    // Write the email's HTML into the page under test and assert on it like any page.
    cy.get("@email").then(function () {
      expect(this.email.subject).to.match(/^Your tickets for .+ \(order NW-\d{6}\)$/);
      cy.document({ log: false }).invoke({ log: false }, "write", this.email.body);
      cy.contains("h1", "Your tickets are confirmed");
      cy.contains("[data-order] tr", "Total paid").should("contain", this.total);
      cy.contains("a", "View your tickets")
        .should("have.attr", "href")
        .then((href) => expect(new URL(String(href)).origin).to.equal(appOrigin));
    });

    // One PDF, with the right name, that opens and belongs to this order.
    cy.get("@email").then(function () {
      expect(this.email.attachments).to.have.length(1);
      const emailId = this.email.id;
      const attachmentId = this.email.attachments[0];
      cy.mailslurp()
        .then(API, (mailslurp) =>
          Promise.all([
            mailslurp.emailController.getAttachmentMetaData({ emailId, attachmentId }),
            mailslurp.emailController.downloadAttachmentBase64({ emailId, attachmentId }),
          ]),
        )
        .then(([meta, file]) => {
          expect(meta.name).to.equal(`northwind-receipt-${this.orderNumber}.pdf`);
          expect(meta.contentType).to.equal("application/pdf");
          return PDFDocument.load(file.base64FileContents); // pdf-lib reads base64 directly
        })
        .then((pdf) => {
          expect(pdf.getTitle()).to.equal(`Northwind Tickets receipt ${this.orderNumber}`);
          expect(pdf.getPageCount()).to.equal(1);
        });
    });
  });
});
//</gen>
