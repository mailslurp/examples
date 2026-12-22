// Ten forwarded or replied threads. A colleague forwards a conversation with a supplier or
// customer; older amounts and dates in the quoted replies must not leak into the result.
import { htmlDoc, esc } from './fmt.mjs';

const quote = (text, depth = 1) => text.split('\n').map((l) => `${'>'.repeat(depth)} ${l}`.trimEnd()).join('\n');
const asHtml = (text) => htmlDoc(`<div style="padding:16px;max-width:680px">${text.split('\n').map((l) => {
  const m = l.match(/^(>+)\s?(.*)$/);
  if (!m) return `<div>${esc(l) || '&nbsp;'}</div>`;
  const depth = m[1].length;
  return `<div style="border-left:2px solid #c8ced6;margin-left:${(depth - 1) * 10}px;padding-left:8px;color:#57606a">${esc(m[2]) || '&nbsp;'}</div>`;
}).join('')}</div>`);

const gmailFwd = ({ from, email, date, subject, to }) => `---------- Forwarded message ---------\nFrom: ${from} <${email}>\nDate: ${date}\nSubject: ${subject}\nTo: ${to}\n`;
const outlookFwd = ({ from, email, sent, subject, to }) => `________________________________\nFrom: ${from} <${email}>\nSent: ${sent}\nTo: ${to}\nSubject: ${subject}\n`;
const appleFwd = ({ from, email, date, subject, to }) => `Begin forwarded message:\n\nFrom: ${from} <${email}>\nSubject: ${subject}\nDate: ${date}\nTo: ${to}\n`;

export const forwarded = [
  {
    id: 'fwd-01',
    note: 'Gmail-style forward. The latest message revises the price; the original higher quote is in the quoted reply.',
    expected: { forwarded_by: 'Dana Whitfield', original_sender_name: 'Marco Bellini', original_sender_company: 'Bellini Metalworks', request_type: 'quote', reference_number: 'Q-5521', amount: 4180.0, currency: 'EUR', deadline: '2026-03-27' },
    render() {
      const text = `Can someone raise a PO for this? Marco has come down on price.\n\nDana\n\n${gmailFwd({ from: 'Marco Bellini', email: 'marco@bellinimetal.example', date: 'Tue, 17 Mar 2026 at 09:41', subject: 'Re: Quote Q-5521 - wall brackets', to: 'Dana Whitfield <dana@northwind-supply.example>' })}\nHi Dana,\n\nWe can do the 300 brackets for €4,180.00 if you confirm by 27 March 2026. That's our best price on revised quote Q-5521.\n\nBest,\nMarco Bellini\nBellini Metalworks, Bologna\n\nOn Mon, 16 Mar 2026 at 15:02, Dana Whitfield <dana@northwind-supply.example> wrote:\n${quote('That is above our budget. Can you do better than €4,650?\n\nDana\n\nOn Thu, 12 Mar 2026 at 11:20, Marco Bellini <marco@bellinimetal.example> wrote:')}\n${quote('Quote Q-5521: 300 powder-coated wall brackets, €4,650.00, valid until 20 March 2026.', 2)}`;
      return { subject: 'Fwd: Re: Quote Q-5521 - wall brackets', from: 'Dana Whitfield <dana@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-02',
    note: 'Outlook-style forward of a customer refund request; the order total appears in the support agent\'s earlier reply.',
    expected: { forwarded_by: 'Ben Okafor', original_sender_name: 'Laura Mendes', original_sender_company: null, request_type: 'refund', reference_number: 'NW-30418', amount: 86.4, currency: 'USD', deadline: null },
    render() {
      const text = `Forwarding from the support inbox - please process the refund.\n\nBen Okafor\nCustomer Support Lead, Northwind Supply\n\n${outlookFwd({ from: 'Laura Mendes', email: 'laura.mendes@mailbox.example', sent: 'Wednesday, March 18, 2026 7:15 PM', subject: 'RE: Damaged tiles', to: 'Northwind Support <support@northwind-supply.example>' })}\nHi,\n\nYes, it's order #NW-30418. Two of the tiles arrived cracked. Please refund the two tiles, $86.40 total.\n\nThanks,\nLaura\n\n${outlookFwd({ from: 'Northwind Support', email: 'support@northwind-supply.example', sent: 'Wednesday, March 18, 2026 10:02 AM', subject: 'RE: Damaged tiles', to: 'Laura Mendes' })}\nSorry to hear that! Can you confirm the order number and the amount you paid ($432.00)?\n\nNorthwind Support`;
      return { subject: 'FW: RE: Damaged tiles', from: 'Ben Okafor <ben@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-03',
    note: 'Apple Mail forward of a booking cancellation that mentions a non-refundable deposit.',
    expected: { forwarded_by: 'Priya Raman', original_sender_name: 'Hamish Grant', original_sender_company: 'Thistle Events Ltd', request_type: 'cancellation', reference_number: 'BK-2210', amount: 250.0, currency: 'GBP', deadline: null },
    render() {
      const text = `FYI, they're cancelling. Can you release the room?\n\nPriya\n\n${appleFwd({ from: 'Hamish Grant', email: 'hamish@thistleevents.example', date: '19 March 2026 at 16:30:12 GMT', subject: 'Booking BK-2210', to: 'Priya Raman <priya@northwind-supply.example>' })}\nDear Priya,\n\nUnfortunately we need to cancel booking BK-2210 for our April workshop. As per your terms we understand the £250.00 deposit is non-refundable.\n\nKind regards,\nHamish Grant\nOperations Manager, Thistle Events Ltd\nTel 0131 496 0712`;
      return { subject: 'Fwd: Booking BK-2210', from: 'Priya Raman <priya@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-04',
    note: 'Delivery change with a new deadline; the original delivery date is in the quoted reply.',
    expected: { forwarded_by: 'Tom Lindqvist', original_sender_name: 'Anika Sharma', original_sender_company: 'Lumen Dental Group', request_type: 'delivery_change', reference_number: '7720', amount: null, currency: null, deadline: '2026-04-02' },
    render() {
      const text = `Can logistics update this one?\n\nThanks, Tom\n\n${gmailFwd({ from: 'Anika Sharma', email: 'anika.sharma@lumendental.example', date: 'Fri, 20 Mar 2026 at 08:05', subject: 'Re: PO 7720 delivery', to: 'Tom Lindqvist <tom@northwind-supply.example>' })}\nHi Tom,\n\nPlease change the delivery address for PO 7720 to our new clinic at 14 Harbour Road, Southbank, and deliver no later than 2 April 2026.\n\nMany thanks,\nAnika Sharma\nPractice Manager | Lumen Dental Group\n\nOn Thu, 19 Mar 2026 at 14:40, Tom Lindqvist <tom@northwind-supply.example> wrote:\n${quote('Confirming PO 7720 (6 x dental chairs) is booked for delivery on 30 March 2026 to 220 King Street.')}`;
      return { subject: 'Fwd: Re: PO 7720 delivery', from: 'Tom Lindqvist <tom@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-05',
    note: 'Three-level thread about a price rise. Two superseded prices appear in older quoted messages.',
    expected: { forwarded_by: 'Mei Chen', original_sender_name: 'Grace Holloway', original_sender_company: 'Orchard Valley Growers', request_type: 'price_change', reference_number: 'CV-118', amount: 38.5, currency: 'NZD', deadline: '2026-04-10' },
    render() {
      const text = `Heads up - new pricing from Orchard Valley. Can purchasing confirm?\n\nMei\n\n${gmailFwd({ from: 'Grace Holloway', email: 'grace@orchardvalley.example', date: 'Mon, 23 Mar 2026 at 10:12', subject: 'Re: Re: Case pricing CV-118', to: 'Mei Chen <mei@northwind-supply.example>' })}\nHi Mei,\n\nWe can meet you partway. Confirming a case price of NZ$38.50 from 1 May 2026 under contract CV-118. Please confirm by 10 April 2026 so we can schedule May deliveries.\n\nCheers,\nGrace Holloway\nOrchard Valley Growers\n\nOn Fri, 20 Mar 2026 at 16:45, Mei Chen <mei@northwind-supply.example> wrote:\n${quote('Could you hold the case price at NZ$36.00 until June?\n\nOn Wed, 18 Mar 2026 at 09:30, Grace Holloway <grace@orchardvalley.example> wrote:')}\n${quote('Due to the late frost, the case price under CV-118 rises to NZ$41.00 from 1 April 2026.', 2)}`;
      return { subject: 'Fwd: Re: Re: Case pricing CV-118', from: 'Mei Chen <mei@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-06',
    note: 'The latest message contains three amounts; only the requested refund answers the field.',
    expected: { forwarded_by: 'Dana Whitfield', original_sender_name: 'Victor Huang', original_sender_company: 'Pinecrest Hotels', request_type: 'refund', reference_number: 'INV-22918', amount: 220.0, currency: 'USD', deadline: '2026-03-31' },
    render() {
      const text = `Can finance look at this? I think they're right about the rate.\n\nDana\n\n${outlookFwd({ from: 'Victor Huang', email: 'victor.huang@pinecresthotels.example', sent: 'Tuesday, March 24, 2026 11:20 AM', subject: 'Invoice INV-22918 overcharge', to: 'Dana Whitfield' })}\nDana,\n\nWe were charged $1,980.00 on invoice INV-22918 instead of the agreed $1,760.00. Please refund the $220.00 difference by March 31, 2026.\n\nRegards,\nVictor Huang\nProcurement, Pinecrest Hotels`;
      return { subject: 'FW: Invoice INV-22918 overcharge', from: 'Dana Whitfield <dana@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-07',
    note: 'Short acceptance that confirms a figure our colleague proposed; the original higher quote is older.',
    expected: { forwarded_by: 'Ben Okafor', original_sender_name: 'Rosa Delgado', original_sender_company: 'Delgado Landscaping', request_type: 'quote', reference_number: 'DL-0912', amount: 2300.0, currency: 'USD', deadline: '2026-04-01' },
    render() {
      const text = `Signed off - please book it in.\n\nBen\n\n${gmailFwd({ from: 'Rosa Delgado', email: 'rosa@delgadolandscaping.example', date: 'Wed, 25 Mar 2026 at 13:05', subject: 'Re: Courtyard planting - quote DL-0912', to: 'Ben Okafor <ben@northwind-supply.example>' })}\nHi Ben,\n\nYes, we can do the courtyard planting for $2,300.00 as discussed under quote DL-0912. Let me know by April 1, 2026 so I can order the plants.\n\nRosa Delgado\nDelgado Landscaping\n\nOn Tue, 24 Mar 2026 at 17:22, Ben Okafor <ben@northwind-supply.example> wrote:\n${quote('Could you do $2,300 if we supply the mulch?\n\nOn Mon, 23 Mar 2026 at 08:50, Rosa Delgado <rosa@delgadolandscaping.example> wrote:')}\n${quote('Quote DL-0912 for the courtyard planting: $2,650.00 including mulch and labour.', 2)}`;
      return { subject: 'Fwd: Re: Courtyard planting - quote DL-0912', from: 'Ben Okafor <ben@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-08',
    note: 'Cancellation with immediate effect; the monthly price appears only in an older quoted message.',
    expected: { forwarded_by: 'Priya Raman', original_sender_name: 'Oliver Brandt', original_sender_company: 'Brandt & Sons Bakery', request_type: 'cancellation', reference_number: 'SO-4471', amount: null, currency: null, deadline: null },
    render() {
      const text = `Another standing order cancellation, see below.\n\nPriya\n\n${appleFwd({ from: 'Oliver Brandt', email: 'oliver@brandtbakery.example', date: '24 March 2026 at 07:58:40 CET', subject: 'Re: Standing order SO-4471', to: 'Priya Raman <priya@northwind-supply.example>' })}\nHello Priya,\n\nPlease cancel our weekly flour standing order SO-4471 with immediate effect. We have changed mills.\n\nThank you for the good service,\nOliver Brandt\nBrandt & Sons Bakery\n\nOn 2 March 2026, at 10:15, Priya Raman <priya@northwind-supply.example> wrote:\n${quote('Your standing order SO-4471 renews on 1 April at €612.00 per month.')}`;
      return { subject: 'Fwd: Re: Standing order SO-4471', from: 'Priya Raman <priya@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-09',
    note: 'Request to move a delivery date; the order total and the old date are in the quoted confirmation.',
    expected: { forwarded_by: 'Tom Lindqvist', original_sender_name: 'Sienna Park', original_sender_company: 'Parkside Florists', request_type: 'delivery_change', reference_number: 'PF-3321', amount: null, currency: null, deadline: '2026-03-28' },
    render() {
      const text = `Can we do this? Same van run on Saturday is fine by me.\n\nTom\n\n${outlookFwd({ from: 'Sienna Park', email: 'sienna@parksideflorists.example', sent: 'Thursday, March 26, 2026 9:30 AM', subject: 'RE: Order PF-3321 confirmed', to: 'Tom Lindqvist' })}\nHi Tom,\n\nCan we move order PF-3321 to Saturday 28 March 2026 instead? Same address.\n\nSienna\nParkside Florists\n\n${outlookFwd({ from: 'Tom Lindqvist', email: 'tom@northwind-supply.example', sent: 'Wednesday, March 25, 2026 4:12 PM', subject: 'Order PF-3321 confirmed', to: 'Sienna Park' })}\nYour order PF-3321 is confirmed: 40 bunches of eucalyptus, total $315.00, delivering Friday 27 March.`;
      return { subject: 'FW: RE: Order PF-3321 confirmed', from: 'Tom Lindqvist <tom@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
  {
    id: 'fwd-10',
    note: 'New quote request with a budget, no reference number, and a signature full of phone and tax numbers.',
    expected: { forwarded_by: 'Mei Chen', original_sender_name: 'Tane Wiremu', original_sender_company: 'Kahu Construction Ltd', request_type: 'quote', reference_number: null, amount: 18000.0, currency: 'NZD', deadline: '2026-04-03' },
    render() {
      const text = `New enquiry for the sales team.\n\nMei Chen\nNorthwind Supply NZ\n\n${gmailFwd({ from: 'Tane Wiremu', email: 'tane@kahuconstruction.example', date: 'Thu, 26 Mar 2026 at 14:18', subject: 'Acoustic panels - Lambton Quay fit-out', to: 'Mei Chen <mei@northwind-supply.example>' })}\nKia ora Mei,\n\nCould you quote 120 m2 of acoustic wall panels for our Lambton Quay office fit-out? We need pricing by 3 April 2026. Our budget is around NZ$18,000.\n\nNgā mihi,\nTane Wiremu | Project Manager | Kahu Construction Ltd\nP +64 4 555 0192 | M +64 21 555 0877 | GST 98-765-432`;
      return { subject: 'Fwd: Acoustic panels - Lambton Quay fit-out', from: 'Mei Chen <mei@northwind-supply.example>', text, html: asHtml(text), attachments: [] };
    },
  },
];
