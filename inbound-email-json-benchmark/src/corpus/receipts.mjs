// Ten payment receipts from shops, rides, subscriptions and hotels. Tips, surcharges, split
// tax lines and cash change make the "amount paid" less obvious than it looks.
import { date, money, htmlDoc, table, textTable, stripHtml, esc } from './fmt.mjs';
import { invoicePdf } from './pdf.mjs';

const row = (label, value, bold = false) => `<tr><td style="padding:4px 0;${bold ? 'font-weight:bold' : 'color:#57606a'}">${label}</td><td style="padding:4px 0;text-align:right;${bold ? 'font-weight:bold' : ''}">${value}</td></tr>`;
const summary = (rows) => `<table cellpadding="0" cellspacing="0" style="width:100%;max-width:420px">${rows.join('')}</table>`;

export const receipts = [
  {
    id: 'rcp-01',
    note: 'Cafe receipt with a tip; the total paid is higher than the subtotal plus tax.',
    expected: { merchant_name: 'Copperleaf Coffee', receipt_number: '4471-2209', transaction_date: '2026-03-04', currency: 'USD', total: 12.61, tax: 0.86, payment_method: 'card', card_last4: '3108' },
    render(e) {
      const html = htmlDoc(`<div style="max-width:440px;margin:0 auto;padding:24px;text-align:center">
<p style="font-size:20px;font-weight:bold;margin:0">Copperleaf Coffee</p><p style="color:#57606a;margin:4px 0 20px">418 Alder Street, Eugene OR</p>
<p style="font-size:32px;font-weight:bold;margin:0">$${money(e.total)}</p><p style="color:#57606a;margin:4px 0 20px">${date(e.transaction_date, 'us_short')} at 8:12 AM</p>
<div style="text-align:left">${summary([row('Oat latte', '$5.25'), row('Almond croissant', '$4.50'), row('Subtotal', '$9.75'), row('Tax', `$${money(e.tax)}`), row('Tip', '$2.00'), row('Total', `$${money(e.total)}`, true), row('Visa', `•••• ${e.card_last4}`)])}</div>
<p style="color:#57606a;font-size:12px;margin-top:20px">Receipt #${e.receipt_number}. Thanks for stopping by!</p></div>`);
      return { subject: 'Your receipt from Copperleaf Coffee', from: 'Copperleaf Coffee <receipts@copperleafcoffee.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-02',
    note: 'Ride receipt: fare components, booking fee and tip, paid with Apple Pay backed by a Mastercard.',
    expected: { merchant_name: 'Lumo Rides', receipt_number: '7F3K-29QX', transaction_date: '2026-03-12', currency: 'GBP', total: 30.15, tax: null, payment_method: 'apple_pay', card_last4: '8841' },
    render(e) {
      const html = htmlDoc(`<div style="max-width:520px;margin:0 auto;padding:28px">
<p style="font-size:22px;font-weight:bold;margin:0 0 4px">Thanks for riding, Priya</p><p style="color:#57606a;margin:0 0 24px">${date(e.transaction_date, 'weekday_long')} &middot; Shoreditch to King's Cross</p>
${summary([row('Base fare', '£3.10'), row('Distance (6.1 mi)', '£14.20'), row('Time (24 min)', '£6.35'), row('Booking fee', '£2.50'), row('Tip', '£4.00'), row('Total', `£${money(e.total)}`, true)])}
<p style="margin:20px 0 0;color:#57606a">Paid with Apple Pay (Mastercard ending ${e.card_last4})</p>
<p style="margin:4px 0 0;color:#57606a;font-size:12px">Trip ID ${e.receipt_number} &middot; Lumo Rides Ltd</p></div>`);
      return { subject: `Your ${date(e.transaction_date, 'weekday_long').split(',')[0]} evening trip with Lumo`, from: 'Lumo Rides <receipts@lumorides.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-03',
    note: 'Subscription receipt with a billing period, so two other dates sit next to the payment date.',
    expected: { merchant_name: 'Inkwell Notes', receipt_number: '2051-7763', transaction_date: '2026-03-01', currency: 'USD', total: 12.96, tax: 0.96, payment_method: 'card', card_last4: '5519' },
    render(e) {
      const html = htmlDoc(`<div style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff">
<p style="color:#57606a;margin:0">Receipt from Inkwell Notes</p><p style="font-size:28px;font-weight:bold;margin:4px 0 16px">$${money(e.total)}</p>
<table cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:16px"><tr>
<td style="padding-right:16px"><span style="color:#57606a;font-size:12px">Receipt number</span><br>${e.receipt_number}</td>
<td style="padding-right:16px"><span style="color:#57606a;font-size:12px">Date paid</span><br>${date(e.transaction_date, 'us_long')}</td>
<td><span style="color:#57606a;font-size:12px">Payment method</span><br>Mastercard - ${e.card_last4}</td></tr></table>
${table([['Description', 'Amount'], ['Inkwell Pro (Mar 1 - Mar 31, 2026)', '$12.00'], ['Sales tax (8%)', `$${money(e.tax)}`], ['<b>Amount paid</b>', `<b>$${money(e.total)}</b>`]], { align: ['left', 'right'] })}
<p style="color:#57606a;font-size:12px">Your next payment of $12.96 is scheduled for April 1, 2026.</p></div>`, { bg: '#f6f8fa' });
      return { subject: `Your receipt from Inkwell Notes #${e.receipt_number}`, from: 'Inkwell Notes <receipts@inkwellnotes.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-04',
    note: 'UK hardware shop: VAT included in the total, paid with a gift card.',
    expected: { merchant_name: 'Fernhill Hardware', receipt_number: '88213-04', transaction_date: '2026-03-21', currency: 'GBP', total: 18.99, tax: 3.17, payment_method: 'gift_card', card_last4: null },
    render(e) {
      const lines = textTable([['Item', 'Qty', 'Price'], ['Brass hinges 75mm (pair)', '2', '4.50'], ['Wood glue 250ml', '1', '5.49'], ['Sandpaper assorted', '1', '4.50']]);
      const text = `FERNHILL HARDWARE\n27 High Street, Hebden Bridge HX7 8AD\n\nTXN ${e.receipt_number}   ${date(e.transaction_date, 'dmy_slash')} 14:06\n\n${lines}\n\nTOTAL            £${money(e.total)}\nPaid: Fernhill gift card\nIncludes VAT @20%  £${money(e.tax)}\n\nThank you for shopping local!`;
      const html = htmlDoc(`<pre style="font-family:Menlo,Consolas,monospace;font-size:13px;padding:20px">${esc(text)}</pre>`);
      return { subject: 'Your Fernhill Hardware e-receipt', from: 'Fernhill Hardware <till@fernhillhardware.example>', text, html, attachments: [] };
    },
  },
  {
    id: 'rcp-05',
    note: 'Canadian parking payment with HST included, paid by Google Pay with a Visa.',
    expected: { merchant_name: 'Bayview Parking', receipt_number: '55120934', transaction_date: '2026-03-14', currency: 'CAD', total: 14.0, tax: 1.61, payment_method: 'google_pay', card_last4: '6620' },
    render(e) {
      const html = htmlDoc(`<div style="max-width:480px;margin:0 auto;padding:24px">
<p style="font-size:18px;font-weight:bold;margin:0 0 12px">Bayview Parking - payment confirmation</p>
${table([['Detail', 'Value'], ['Session', e.receipt_number], ['Location', 'Lot 7, 1550 Lower Water St, Halifax'], ['Date', e.transaction_date], ['Parked', '09:02 - 13:10'], ['Amount (incl. HST 13%)', `CAD ${money(e.total)}`], ['HST', `CAD ${money(e.tax)}`], ['Paid with', `Google Pay - Visa ••${e.card_last4}`]])}
<p style="color:#57606a;font-size:12px">Keep this email for your expense claim.</p></div>`);
      return { subject: 'Parking receipt - Lot 7', from: 'Bayview Parking <noreply@bayviewparking.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-06',
    note: 'Hotel folio as a PDF: room, two tax lines and parking; the payment date is the departure date.',
    expected: { merchant_name: 'The Saltmarsh Inn', receipt_number: 'F-310772', transaction_date: '2026-03-16', currency: 'USD', total: 452.14, tax: 49.14, payment_method: 'card', card_last4: '1004' },
    async render(e) {
      const text = 'Dear guest,\n\nThank you for staying at The Saltmarsh Inn. Your folio is attached for your records.\n\nWe hope to welcome you back soon.\nFront Desk, The Saltmarsh Inn';
      const pdf = await invoicePdf({
        layout: 'compact', accent: '#1e3a5f', title: 'GUEST FOLIO', billToLabel: 'Guest',
        vendor: { name: 'The Saltmarsh Inn', lines: ['12 Dune Road, Cape May, NJ 08204', '(609) 555-0118'] },
        billTo: ['Tom Lindqvist', 'Northwind Supply'],
        meta: [['Folio', e.receipt_number], ['Arrival', '03/14/2026'], ['Departure', date(e.transaction_date, 'mdy_slash')], ['Room', '214']],
        columns: ['Date / Description', 'Nights', 'Rate', 'Amount'],
        lines: [['03/14 - 03/16 Room charge, King', '2', '$189.00', '$378.00'], ['State occupancy tax 6%', '', '', '$22.68'], ['NJ sales tax 7%', '', '', '$26.46'], ['Valet parking', '1', '$25.00', '$25.00'], [`${date(e.transaction_date, 'mdy_slash')} Payment AMEX xxxx${e.card_last4}`, '', '', `-$${money(e.total)}`]],
        totals: [['Total charges', `$${money(e.total)}`, true], ['Balance', '$0.00']],
      });
      return { subject: 'Your stay at The Saltmarsh Inn', from: 'The Saltmarsh Inn <frontdesk@saltmarshinn.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [{ filename: `Folio_${e.receipt_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'rcp-07',
    note: 'Online shop receipt paid with PayPal: no card digits and no tax line.',
    expected: { merchant_name: 'Ridgeline Vintage', receipt_number: 'RV-10388', transaction_date: '2026-03-19', currency: 'USD', total: 64.5, tax: null, payment_method: 'paypal', card_last4: null },
    render(e) {
      const html = htmlDoc(`<div style="max-width:560px;margin:0 auto;padding:28px;border-top:6px solid #8b5e34">
<p style="font-size:20px;font-weight:bold">Ridgeline Vintage</p><p>Thanks for your purchase! This is your receipt for order <b>${e.receipt_number}</b>, placed ${date(e.transaction_date, 'us_long')}.</p>
${table([['Item', 'Price'], ['1970s wool flannel shirt, size M', '$52.00'], ['Shipping (USPS Ground Advantage)', '$12.50'], ['<b>Total paid</b>', `<b>$${money(e.total)} USD</b>`]], { align: ['left', 'right'] })}
<p>Payment: PayPal</p><p style="color:#57606a;font-size:12px">Ridgeline Vintage, 902 Mill Street, Bozeman MT. All sales final on vintage items.</p></div>`);
      return { subject: `Receipt for order ${e.receipt_number}`, from: 'Ridgeline Vintage <hello@ridgelinevintage.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-08',
    note: 'Australian restaurant: GST included, a card surcharge, and a receipt number with leading zeros.',
    expected: { merchant_name: 'Wattle & Ember', receipt_number: '004021', transaction_date: '2026-03-21', currency: 'AUD', total: 150.22, tax: 13.45, payment_method: 'card', card_last4: '7712' },
    render(e) {
      const html = htmlDoc(`<div style="max-width:420px;margin:0 auto;padding:24px;font-family:Georgia,serif">
<p style="text-align:center;font-size:22px;margin:0">Wattle &amp; Ember</p><p style="text-align:center;color:#57606a;margin:4px 0 16px">Shop 3, 120 James Street, Fortitude Valley QLD</p>
<p>Receipt no. ${e.receipt_number}<br>${date(e.transaction_date, 'weekday_short')} 19:48 &middot; Table 12 &middot; 4 guests</p>
${summary([row('Food', '$112.00'), row('Drinks', '$36.00'), row('Subtotal (incl. GST $13.45)', '$148.00'), row('Card surcharge 1.5%', '$2.22'), row('Total', `$${money(e.total)}`, true), row('Mastercard', `****${e.card_last4}`)])}
<p style="color:#57606a;font-size:12px">Prices in AUD. ABN 22 640 118 902.</p></div>`);
      return { subject: 'Your receipt from Wattle & Ember', from: 'Wattle & Ember <receipts@wattleandember.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'rcp-09',
    note: 'German coworking day pass paid by bank transfer; dotted date and comma decimals.',
    expected: { merchant_name: 'Atelier Nord Coworking', receipt_number: 'ANC-2026-0412', transaction_date: '2026-03-13', currency: 'EUR', total: 45.0, tax: 7.18, payment_method: 'bank_transfer', card_last4: null },
    render(e) {
      const text = `Hallo Mei,\n\nvielen Dank! Wir haben deine Überweisung erhalten.\n\nZahlungsreferenz: ${e.receipt_number}\nDatum: ${date(e.transaction_date, 'dmy_dot')}\nTagespass Hot Desk: ${money(e.total, 'eu')} €\nenthaltene MwSt. 19 %: ${money(e.tax, 'eu')} €\nZahlungsart: Banküberweisung\n\nBis bald,\nAtelier Nord Coworking\nKastanienallee 12, 10435 Berlin`;
      return { subject: 'Zahlungsbestätigung Tagespass', from: 'Atelier Nord <hallo@ateliernord.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [] };
    },
  },
  {
    id: 'rcp-10',
    note: 'Cash payment: cash tendered and change appear next to the total; books are zero-rated for VAT.',
    expected: { merchant_name: 'Lantern Books', receipt_number: 'LB-0315-0087', transaction_date: '2026-03-15', currency: 'GBP', total: 36.95, tax: 0.0, payment_method: 'cash', card_last4: null },
    render(e) {
      const html = htmlDoc(`<div style="max-width:440px;margin:0 auto;padding:24px">
<p style="font-size:20px;margin:0">Lantern Books</p><p style="color:#57606a;margin:2px 0 16px">5 Market Row, Ludlow SY8 1AN</p>
<p>${date(e.transaction_date, 'long')} &middot; Receipt ${e.receipt_number}</p>
${summary([row('Tidelines, a novel (paperback)', '£9.99'), row('A Field Guide to Lichens', '£16.99'), row('Notebook, A5 lined', '£9.97'), row('VAT (books zero-rated)', '£0.00'), row('Total', `£${money(e.total)}`, true), row('Cash tendered', '£40.00'), row('Change', '£3.05')])}
<p style="color:#57606a;font-size:12px">Exchanges within 28 days with this receipt.</p></div>`);
      return { subject: 'Your e-receipt from Lantern Books', from: 'Lantern Books <shop@lanternbooks.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
];
