// Ten supplier invoices. The fields live in a PDF attachment; the email bodies range from a
// helpful summary to nothing at all. Companies, people and numbers are fictional.
import { date, money, htmlDoc, esc } from './fmt.mjs';
import { invoicePdf } from './pdf.mjs';

const TO = 'Accounts Payable <ap@northwind-supply.example>';
const p = (text) => text.split('\n\n').map((para) => `<p style="margin:0 0 12px">${esc(para).replace(/\n/g, '<br>')}</p>`).join('');
const simpleHtml = (text) => htmlDoc(`<div style="padding:20px;max-width:620px">${p(text)}</div>`);

export const invoices = [
  {
    id: 'inv-01',
    note: 'Body summarises the invoice; full detail in the PDF.',
    expected: { vendor_name: 'Larchmont Print Co.', invoice_number: 'LPC-20418', invoice_date: '2026-03-14', due_date: '2026-04-13', currency: 'GBP', subtotal: 1180.0, tax: 236.0, total: 1416.0, purchase_order: 'PO-7731' },
    async render(e) {
      const text = `Hi Priya,\n\nPlease find attached invoice ${e.invoice_number} for the spring catalogue print run. The total of £${money(e.total)} is due by ${date(e.due_date, 'long')}.\n\nKind regards,\nMartha Quill\nAccounts, Larchmont Print Co.\n+44 20 7946 0381`;
      const pdf = await invoicePdf({
        layout: 'classic', accent: '#7a2e3a', title: 'INVOICE',
        vendor: { name: 'Larchmont Print Co.', lines: ['Unit 4, Fenwick Yard', 'London SE1 7QT', 'VAT Reg. GB 482 1937 55'] },
        billTo: ['Northwind Supply Ltd', 'Attn: Priya Raman', '12 Kiln Lane, Bristol BS1 4XJ'],
        meta: [['Invoice No.', e.invoice_number], ['Invoice date', date(e.invoice_date, 'long')], ['Due date', date(e.due_date, 'long')], ['Your PO', e.purchase_order]],
        columns: ['Description', 'Qty', 'Unit price', 'Amount'],
        lines: [['Spring catalogue, 48pp, 2,000 copies', '1', '£980.00', '£980.00'], ['Envelope stuffing and franking', '2,000', '£0.10', '£200.00']],
        totals: [['Subtotal', `£${money(e.subtotal)}`], ['VAT 20%', `£${money(e.tax)}`], ['Total due', `£${money(e.total)}`, true]],
        notes: ['Payment by BACS to Larchmont Print Co., sort code 20-41-77, account 31948822.', 'Please quote the invoice number as your payment reference.'],
      });
      return { subject: `Invoice ${e.invoice_number} - spring catalogue`, from: 'Larchmont Print Co. Accounts <accounts@larchmontprint.example>', text, html: simpleHtml(text), attachments: [{ filename: `${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-02',
    note: 'German invoice: dotted dates, comma decimals, a customer number that is not a PO.',
    expected: { vendor_name: 'Kestrel Freight GmbH', invoice_number: 'RE-2026-0311', invoice_date: '2026-03-03', due_date: '2026-04-02', currency: 'EUR', subtotal: 2450.0, tax: 465.5, total: 2915.5, purchase_order: null },
    async render(e) {
      const text = `Good morning,\n\nattached is our invoice ${e.invoice_number} for the March container shipment. Please quote the invoice number with your payment.\n\nBest regards / Mit freundlichen Grüßen\nJonas Albrecht\nKestrel Freight GmbH\nBillwerder Ring 14, 21035 Hamburg`;
      const pdf = await invoicePdf({
        layout: 'boxed', accent: '#1d4e5f', title: 'RECHNUNG', billToLabel: 'Rechnungsempfänger',
        vendor: { name: 'Kestrel Freight GmbH', lines: ['Billwerder Ring 14', '21035 Hamburg', 'USt-IdNr. DE 318 552 904'] },
        billTo: ['Northwind Supply Ltd', '12 Kiln Lane', 'Bristol BS1 4XJ, Vereinigtes Königreich'],
        meta: [['Rechnungsnummer', e.invoice_number], ['Rechnungsdatum', date(e.invoice_date, 'dmy_dot')], ['Zahlbar bis', date(e.due_date, 'dmy_dot')], ['Kundennummer', 'K-10482']],
        columns: ['Beschreibung', 'Menge', 'Einzelpreis', 'Betrag'],
        lines: [['Seefracht Hamburg - Felixstowe, 1 x 20ft', '1', '1.850,00 €', '1.850,00 €'], ['Zollabfertigung', '1', '600,00 €', '600,00 €']],
        totals: [['Nettobetrag', `${money(e.subtotal, 'eu')} €`], ['MwSt. 19 %', `${money(e.tax, 'eu')} €`], ['Gesamtbetrag', `${money(e.total, 'eu')} €`, true]],
        notes: ['Bitte überweisen Sie den Betrag unter Angabe der Rechnungsnummer.', 'IBAN DE44 2005 0550 1234 5678 90'],
      });
      return { subject: `Rechnung ${e.invoice_number}`, from: 'Kestrel Freight Buchhaltung <rechnung@kestrelfreight.example>', text, html: simpleHtml(text), attachments: [{ filename: `Rechnung_${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-03',
    note: 'Attachment-only: the subject and body contain no invoice data at all.',
    expected: { vendor_name: 'Bluegum Facilities Pty Ltd', invoice_number: 'BF-00981', invoice_date: '2026-03-20', due_date: '2026-04-19', currency: 'AUD', subtotal: 3200.0, tax: 320.0, total: 3520.0, purchase_order: '4500128812' },
    async render(e) {
      const text = 'This message was sent from an unattended mailbox. Please do not reply.';
      const pdf = await invoicePdf({
        layout: 'compact', accent: '#3b6e3b', title: 'TAX INVOICE',
        vendor: { name: 'Bluegum Facilities Pty Ltd', lines: ['ABN 51 824 753 556', 'Level 2, 88 Pirie Street', 'Adelaide SA 5000', 'accounts@bluegumfacilities.example'] },
        billTo: ['Northwind Supply Pty Ltd', '40 Flinders Street', 'Adelaide SA 5000'],
        meta: [['Invoice #', e.invoice_number], ['Date', date(e.invoice_date, 'dmy_slash')], ['Due', date(e.due_date, 'dmy_slash')], ['Order ref', e.purchase_order]],
        columns: ['Service', 'Qty', 'Rate', 'Amount'],
        lines: [['Monthly cleaning - Levels 3 and 4, March', '1', '$2,800.00', '$2,800.00'], ['Window cleaning (external)', '1', '$400.00', '$400.00']],
        totals: [['Subtotal (ex GST)', `$${money(e.subtotal)}`], ['GST', `$${money(e.tax)}`], ['Total (inc GST)', `AUD $${money(e.total)}`, true]],
        notes: ['EFT: BSB 065-118, Account 1042 7731. Terms 30 days.'],
      });
      return { subject: 'Tax invoice attached', from: 'Bluegum Facilities <no-reply@bluegumfacilities.example>', text, html: simpleHtml(text), attachments: [{ filename: 'TaxInvoice.pdf', contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-04',
    note: 'Two totals: the invoice total and a larger account balance that includes an earlier invoice.',
    expected: { vendor_name: 'Harborline Coffee Roasters', invoice_number: 'HCR-3317', invoice_date: '2026-02-27', due_date: '2026-03-29', currency: 'USD', subtotal: 1250.0, tax: 0.0, total: 1250.0, purchase_order: '22-0417' },
    async render(e) {
      const text = `Hi team,\n\nAttached is invoice ${e.invoice_number} for the February wholesale order (40 lb Ethiopia Guji, 60 lb house espresso). Our records show invoice HCR-3240 is also still open, so the account balance is now $3,890.00.\n\nThanks!\nSam Ortega\nHarborline Coffee Roasters`;
      const pdf = await invoicePdf({
        layout: 'classic', accent: '#6b4226', title: 'INVOICE',
        vendor: { name: 'Harborline Coffee Roasters', lines: ['311 Pier Avenue', 'Seattle, WA 98121', '(206) 555-0147'] },
        billTo: ['Northwind Cafe Group', '1820 Market Street', 'Seattle, WA 98107'],
        meta: [['Invoice', e.invoice_number], ['Date', date(e.invoice_date, 'us_long')], ['Due', date(e.due_date, 'us_long')], ['Customer PO', e.purchase_order]],
        columns: ['Item', 'Lbs', 'Price/lb', 'Amount'],
        lines: [['Ethiopia Guji, washed', '40', '$14.00', '$560.00'], ['House espresso blend', '60', '$11.50', '$690.00']],
        totals: [['Subtotal', '$1,250.00'], ['Sales tax (resale exempt)', '$0.00'], ['Total this invoice', '$1,250.00', true], ['Previous balance', '$2,640.00'], ['Balance due incl. this invoice', '$3,890.00', true]],
        notes: ['Account summary includes open invoice HCR-3240 dated January 28, 2026.'],
      });
      return { subject: `Harborline invoice ${e.invoice_number}`, from: 'Sam Ortega <sam@harborlinecoffee.example>', text, html: simpleHtml(text), attachments: [{ filename: `Harborline-${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-05',
    note: 'SaaS invoice with only an amount due and payment terms; no tax, no subtotal, no explicit due date.',
    expected: { vendor_name: 'Tidewater Software LLC', invoice_number: 'INV-000482', invoice_date: '2026-03-09', due_date: null, currency: 'USD', subtotal: null, tax: null, total: 1152.0, purchase_order: null },
    async render(e) {
      const html = htmlDoc(`<div style="max-width:560px;margin:0 auto;padding:32px 24px">
<p style="font-size:18px;font-weight:bold;margin:0 0 20px">Tidewater Software</p>
<p style="margin:0 0 16px">Your invoice is ready.</p>
<table cellpadding="0" cellspacing="0" style="width:100%;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb">
<tr><td style="padding:10px 0;color:#6b7280">Invoice</td><td style="padding:10px 0;text-align:right">${e.invoice_number}</td></tr>
<tr><td style="padding:10px 0;color:#6b7280">Issued</td><td style="padding:10px 0;text-align:right">${date(e.invoice_date, 'us_short')}</td></tr>
<tr><td style="padding:10px 0;color:#6b7280">Amount due</td><td style="padding:10px 0;text-align:right;font-weight:bold">$${money(e.total)}</td></tr>
<tr><td style="padding:10px 0;color:#6b7280">Terms</td><td style="padding:10px 0;text-align:right">Net 30</td></tr></table>
<p style="margin:20px 0"><a href="https://billing.tidewatersoftware.example/i/000482" style="background:#0f766e;color:#ffffff;padding:10px 16px;text-decoration:none;border-radius:4px">View invoice</a></p>
<p style="color:#6b7280;font-size:12px">Questions about this invoice? Reply to this email. Tidewater Software LLC, 77 Harbor Way, Portland, ME 04101</p></div>`);
      const text = `Tidewater Software\n\nYour invoice is ready.\n\nInvoice: ${e.invoice_number}\nIssued: ${date(e.invoice_date, 'us_short')}\nAmount due: $${money(e.total)}\nTerms: Net 30\n\nView invoice: https://billing.tidewatersoftware.example/i/000482\n\nTidewater Software LLC, 77 Harbor Way, Portland, ME 04101`;
      const pdf = await invoicePdf({
        layout: 'compact', accent: '#0f766e', title: 'Invoice',
        vendor: { name: 'Tidewater Software LLC', lines: ['77 Harbor Way', 'Portland, ME 04101', 'billing@tidewatersoftware.example'] },
        billTo: ['Northwind Supply', 'ops@northwind-supply.example'],
        meta: [['Invoice number', e.invoice_number], ['Date of issue', date(e.invoice_date, 'us_short')], ['Terms', 'Net 30']],
        columns: ['Description', 'Seats', 'Unit price', 'Amount'],
        lines: [['Tidewater Scheduler - Team plan, annual', '12', '$96.00', '$1,152.00']],
        totals: [['Amount due', `$${money(e.total)} USD`, true]],
      });
      return { subject: `Your Tidewater Software invoice ${e.invoice_number}`, from: 'Tidewater Software <billing@tidewatersoftware.example>', text, html, attachments: [{ filename: `Invoice-${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-06',
    note: 'New Zealand GST-inclusive invoice with a GST number and bank account in the footer.',
    expected: { vendor_name: 'Pohutukawa Cleaning Services Ltd', invoice_number: 'PCS-1172', invoice_date: '2026-03-16', due_date: '2026-03-31', currency: 'NZD', subtotal: 750.0, tax: 112.5, total: 862.5, purchase_order: null },
    async render(e) {
      const text = `Kia ora Ben,\n\nHere's the invoice for last week's office deep clean. Payment is due by ${date(e.due_date, 'long')}.\n\nNgā mihi,\nAroha Ngata\nPohutukawa Cleaning Services`;
      const pdf = await invoicePdf({
        layout: 'boxed', accent: '#2f6b4f', title: 'TAX INVOICE',
        vendor: { name: 'Pohutukawa Cleaning Services Ltd', lines: ['14 Rata Street, Lower Hutt 5010', 'GST No. 123-456-789', '04 555 0172'] },
        billTo: ['Northwind Supply NZ', 'Ben Okafor', '201 Victoria Street, Wellington 6011'],
        meta: [['Invoice', e.invoice_number], ['Invoice date', date(e.invoice_date, 'dmy_slash')], ['Due date', date(e.due_date, 'dmy_slash')]],
        columns: ['Description', 'Hours', 'Rate', 'Amount'],
        lines: [['Office deep clean, 3 cleaners', '15', '$50.00', '$750.00']],
        totals: [['Total excl. GST', `$${money(e.subtotal)}`], ['GST 15%', `$${money(e.tax)}`], ['Total incl. GST', `NZD ${money(e.total)}`, true]],
        notes: ['Bank: 12-3192-0045821-00. Please use the invoice number as reference.'],
      });
      return { subject: `Invoice ${e.invoice_number} from Pohutukawa Cleaning`, from: 'Aroha Ngata <aroha@pohutukawacleaning.example>', text, html: simpleHtml(text), attachments: [{ filename: `${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-07',
    note: 'French invoice: HT/TVA/TTC labels, space-grouped amounts, a bon de commande reference.',
    expected: { vendor_name: 'Maison Verdier Traiteur', invoice_number: 'F-2026-118', invoice_date: '2026-03-17', due_date: '2026-04-16', currency: 'EUR', subtotal: 1028.8, tax: 205.76, total: 1234.56, purchase_order: 'BC-5530' },
    async render(e) {
      const text = `Bonjour,\n\nVeuillez trouver ci-joint notre facture ${e.invoice_number} pour le buffet du 12 mars.\n\nCordialement,\nClaire Verdier\nMaison Verdier Traiteur`;
      const pdf = await invoicePdf({
        layout: 'classic', accent: '#8a5a12', title: 'FACTURE', billToLabel: 'Client',
        vendor: { name: 'Maison Verdier Traiteur', lines: ['8 rue des Tanneurs, 69002 Lyon', 'SIRET 812 345 678 00021', 'TVA FR 41 812345678'] },
        billTo: ['Northwind Supply SAS', '22 quai Saint-Antoine', '69002 Lyon'],
        meta: [['Facture n°', e.invoice_number], ['Date', date(e.invoice_date, 'dmy_slash')], ['Échéance', date(e.due_date, 'dmy_slash')], ['Bon de commande', e.purchase_order]],
        columns: ['Désignation', 'Qté', 'P.U. HT', 'Montant HT'],
        lines: [['Buffet déjeuner, 40 personnes', '40', '22,00 €', '880,00 €'], ['Service et vaisselle', '1', '148,80 €', '148,80 €']],
        totals: [['Total HT', `${money(e.subtotal, 'fr')} €`], ['TVA 20 %', `${money(e.tax, 'fr')} €`], ['Total TTC', `${money(e.total, 'fr')} €`, true]],
        notes: ['Règlement par virement à 30 jours. Pénalités de retard : 3 fois le taux d\'intérêt légal.'],
      });
      return { subject: `Facture ${e.invoice_number}`, from: 'Maison Verdier <compta@maisonverdier.example>', text, html: simpleHtml(text), attachments: [{ filename: `Facture_${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-08',
    note: 'Canadian invoice with GST and PST on separate lines that must be added together.',
    expected: { vendor_name: 'Ostara Linen Supply Inc.', invoice_number: 'OLS-58820', invoice_date: '2026-03-23', due_date: '2026-04-22', currency: 'CAD', subtotal: 820.0, tax: 98.4, total: 918.4, purchase_order: 'HSK-2291' },
    async render(e) {
      const text = `Invoice ${e.invoice_number} attached.\nAmount: CA$${money(e.total)}\n\nQuestions? Reply to this email.\n\nOstara Linen Supply Inc.`;
      const pdf = await invoicePdf({
        layout: 'compact', accent: '#5b4b8a', title: 'INVOICE',
        vendor: { name: 'Ostara Linen Supply Inc.', lines: ['2210 Commercial Drive', 'Vancouver, BC V5N 4B4', 'GST/HST 81234 5678 RT0001'] },
        billTo: ['Northwind Hotels', 'Housekeeping', '900 Burrard Street, Vancouver BC'],
        meta: [['Invoice No', e.invoice_number], ['Invoice date', e.invoice_date], ['Due date', e.due_date], ['PO number', e.purchase_order]],
        columns: ['Item', 'Qty', 'Each', 'Total'],
        lines: [['Bath towels, 600gsm, white', '80', '$6.50', '$520.00'], ['Pillowcases, percale', '100', '$3.00', '$300.00']],
        totals: [['Subtotal', `$${money(e.subtotal)}`], ['GST 5%', '$41.00'], ['PST 7%', '$57.40'], ['Invoice total (CAD)', `$${money(e.total)}`, true]],
      });
      return { subject: `Invoice ${e.invoice_number}`, from: 'Ostara Linen Supply <ar@ostaralinen.example>', text, html: simpleHtml(text), attachments: [{ filename: `${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-09',
    note: 'Japanese yen invoice with no decimal places and year/month/day dates.',
    expected: { vendor_name: 'Kumo Office Supplies K.K.', invoice_number: 'KOS-77120', invoice_date: '2026-03-18', due_date: '2026-04-30', currency: 'JPY', subtotal: 117000, tax: 11700, total: 128700, purchase_order: null },
    async render(e) {
      const text = 'Dear Northwind Supply,\n\nPlease find our invoice for March attached. Thank you for your continued business.\n\nKumo Office Supplies K.K.\nBilling Department';
      const pdf = await invoicePdf({
        layout: 'boxed', accent: '#334155', title: 'INVOICE',
        vendor: { name: 'Kumo Office Supplies K.K.', lines: ['3-14-2 Shibaura, Minato-ku, Tokyo 108-0023', 'Registration No. T8010401123456'] },
        billTo: ['Northwind Supply Japan', 'Tokyo Office'],
        meta: [['Invoice No.', e.invoice_number], ['Issue date', date(e.invoice_date, 'ymd_slash')], ['Payment due', date(e.due_date, 'ymd_slash')]],
        columns: ['Item', 'Qty', 'Unit', 'Amount'],
        lines: [['Ergonomic desk chair', '3', '¥32,000', '¥96,000'], ['Monitor arm, dual', '3', '¥7,000', '¥21,000']],
        totals: [['Subtotal', `¥${money(e.subtotal, 'jp')}`], ['Consumption tax 10%', `¥${money(e.tax, 'jp')}`], ['Total', `¥${money(e.total, 'jp')}`, true]],
      });
      return { subject: 'Invoice for March', from: 'Kumo Office Supplies <billing@kumo-office.example>', text, html: simpleHtml(text), attachments: [{ filename: `${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
  {
    id: 'inv-10',
    note: 'The body mentions an older unpaid invoice and its amount; the attached invoice is a different one.',
    expected: { vendor_name: 'Granite Peak Electrical', invoice_number: 'GPE-1206', invoice_date: '2026-03-25', due_date: '2026-04-24', currency: 'USD', subtotal: 1960.0, tax: 59.45, total: 2019.45, purchase_order: '3391-B' },
    async render(e) {
      const text = `Hello Dana,\n\nAttached is invoice ${e.invoice_number} for the panel upgrade at 18 Elm St.\n\nFriendly reminder that invoice GPE-1180 ($640.00) from February is still unpaid.\n\nThanks,\nRick Alvarez\nGranite Peak Electrical`;
      const pdf = await invoicePdf({
        layout: 'classic', accent: '#9a3412', title: 'INVOICE',
        vendor: { name: 'Granite Peak Electrical', lines: ['5120 Quarry Road', 'Boulder, CO 80301', 'License EC.0011238'] },
        billTo: ['Northwind Properties', 'Dana Whitfield', '18 Elm St, Boulder, CO 80302'],
        meta: [['Invoice #', e.invoice_number], ['Date', date(e.invoice_date, 'mdy_slash')], ['Due', date(e.due_date, 'mdy_slash')], ['PO #', e.purchase_order]],
        columns: ['Description', 'Qty/Hrs', 'Rate', 'Amount'],
        lines: [['Labor - 200A panel upgrade', '12', '$95.00', '$1,140.00'], ['Materials - panel, breakers, wire', '1', '$820.00', '$820.00']],
        totals: [['Subtotal', `$${money(e.subtotal)}`], ['Sales tax 7.25% (materials)', `$${money(e.tax)}`], ['Total', `$${money(e.total)}`, true]],
      });
      return { subject: `Invoice ${e.invoice_number} - 18 Elm St`, from: 'Rick Alvarez <rick@granitepeakelectric.example>', text, html: simpleHtml(text), attachments: [{ filename: `${e.invoice_number}.pdf`, contentType: 'application/pdf', content: pdf }] };
    },
  },
];

export const invoiceTo = TO;
