// A rules-based baseline: label patterns and regular expressions, the way template parsers
// are usually configured. It reads the same subject, body and attachment text as the AI run
// (PDF text via pdf.js, CSV as text) and writes results/baseline/outputs.jsonl.
//
//   node src/baseline.mjs
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { loadManifest, RESULTS_DIR } from './lib/types.mjs';
import { readCorpusEmail, plainTextOf } from './lib/eml.mjs';
import { parseDate, parseAmount, detectCurrency } from './lib/values.mjs';

const lines = (text) => text.split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');


// Every line that contains one of the labels, in label priority order, with the text after it.
function candidates(text, labels, { exclude } = {}) {
  const out = [];
  for (const label of labels) {
    const re = new RegExp(`(?:^|[^a-z])${esc(label)}(?![a-z])\\s*(?:no\\.?|number|#|n°|:)?\\s*[:#]?\\s*(.*)$`, 'i');
    for (const line of lines(text)) {
      if (exclude && exclude.test(line)) continue;
      const m = line.match(re);
      if (m && m[1]) out.push(m[1].trim());
    }
  }
  return out;
}

// The first labelled value that the parser accepts.
function pick(text, labels, parse = (s) => s, opts) {
  for (const c of candidates(text, labels, opts)) {
    const v = parse(c);
    if (v !== null && v !== undefined && v !== '') return v;
  }
  return null;
}
const after = (text, labels, opts) => candidates(text, labels, opts)[0] ?? null;
const pick_id = (text, labels, opts) => pick(text, labels, (s) => firstId(s), opts);
const pick_date = (text, labels, opts) => pick(text, labels, parseDate, opts);
const pick_amount = (text, labels, opts) => pick(text, labels, parseAmount, opts);
const pick_int = (text, labels, opts) => pick(text, labels, (s) => firstInt(s), opts);
const pick_minutes = (text, labels, opts) => pick(text, labels, (s) => minutes(s), opts);

const ID_RE = /[A-Z0-9][A-Z0-9-/]*\d[A-Z0-9-/]*/i;
const firstId = (s) => (s ? s.match(ID_RE)?.[0] ?? null : null);
const firstInt = (s) => {
  const m = s?.match(/-?\d{1,3}(?:,\d{3})+|-?\d+/);
  return m ? Number(m[0].replace(/,/g, '')) : null;
};
const firstNumber = (s) => {
  const m = s?.match(/-?\d{1,3}(?:,\d{3})+(?:\.\d+)?|-?\d+(?:\.\d+)?/);
  return m ? Number(m[0].replace(/,/g, '')) : null;
};

function minutes(s) {
  if (!s) return null;
  if (/\bnone\b|\bnil\b/i.test(s)) return 0;
  const h = s.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\b/i);
  const m = s.match(/(\d+)\s*(?:m|min|mins|minutes?)\b/i);
  if (h || m) return Math.round((h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0));
  return firstNumber(s);
}

// ---------- per-type rules ----------
function invoice(text, mail) {
  const pdfStart = text.indexOf('\n\n', text.indexOf(mail.text) + mail.text.length);
  const firstPdfLine = lines(text.slice(pdfStart))[0] || '';
  const vendor = firstPdfLine.replace(/\s+(TAX INVOICE|INVOICE|Invoice|RECHNUNG|FACTURE)$/i, '').split('  ')[0] || mail.fromName;
  return {
    vendor_name: vendor || null,
    invoice_number: pick_id(text, ['Invoice No', 'Invoice number', 'Invoice #', 'Rechnungsnummer', 'Facture n°', 'Invoice'], { exclude: /date|due|total/i }),
    invoice_date: pick_date(text, ['Invoice date', 'Rechnungsdatum', 'Date of issue', 'Issue date', 'Issued', 'Date'], { exclude: /due/i }),
    due_date: pick_date(text, ['Due date', 'Payment due', 'Zahlbar bis', 'Échéance', 'Due']),
    currency: detectCurrency(after(text, ['Total due', 'Amount due', 'Gesamtbetrag', 'Total TTC', 'Total']) || text),
    subtotal: pick_amount(text, ['Subtotal', 'Nettobetrag', 'Total HT', 'Total excl. GST']),
    tax: pick_amount(text, ['VAT', 'GST', 'MwSt', 'TVA', 'Sales tax', 'Consumption tax', 'Tax'], { exclude: /reg|no\.|number|incl|excl|ex gst|inc gst|\bABN\b/i }),
    total: pick_amount(text, ['Total due', 'Amount due', 'Gesamtbetrag', 'Total TTC', 'Invoice total', 'Total incl. GST', 'Total (inc GST)', 'Total'], { exclude: /subtotal|total ht|excl/i }),
    purchase_order: pick_id(text, ['Your PO', 'Customer PO', 'PO number', 'PO #', 'Purchase order', 'Order ref', 'Bon de commande']),
  };
}

function paymentMethod(text) {
  const t = text.toLowerCase();
  if (t.includes('apple pay')) return 'apple_pay';
  if (t.includes('google pay')) return 'google_pay';
  if (t.includes('paypal')) return 'paypal';
  if (t.includes('gift card')) return 'gift_card';
  if (/bank transfer|überweisung/.test(t)) return 'bank_transfer';
  if (/\bcash\b/.test(t)) return 'cash';
  if (/visa|mastercard|amex|card/.test(t)) return 'card';
  return null;
}

function receipt(text, mail) {
  const last4 = text.match(/(?:ending(?: in)?|•+|\*{2,}|x{3,}|visa|mastercard|amex)\s?-?\s?(\d{4})\b/i);
  return {
    merchant_name: mail.fromName || null,
    receipt_number: pick_id(text, ['Receipt number', 'Receipt no.', 'Receipt #', 'Trip ID', 'TXN', 'Session', 'Folio', 'Zahlungsreferenz', 'Receipt', 'order'], { exclude: /^subject/i }),
    transaction_date: pick_date(text, ['Date paid', 'Datum', 'Date']) ?? parseDate(text),
    currency: detectCurrency(after(text, ['Total paid', 'Amount paid', 'Total', 'Amount']) || text),
    total: pick_amount(text, ['Total paid', 'Amount paid', 'Total charges', 'Total', 'Amount (incl', 'Tagespass'], { exclude: /subtotal/i }),
    tax: pick_amount(text, ['Includes VAT', 'Sales tax', 'HST', 'GST', 'MwSt', 'VAT', 'Tax'], { exclude: /ABN/i }),
    payment_method: paymentMethod(text),
    card_last4: last4 ? last4[1] : null,
  };
}

function shippingStatus(text) {
  const t = text.toLowerCase();
  if (/out for delivery/.test(t)) return 'out_for_delivery';
  if (/missed you|attempted|tried to deliver/.test(t)) return 'exception';
  if (/delayed|running late/.test(t)) return 'delayed';
  if (/\bdelivered\b/.test(t)) return 'delivered';
  if (/in transit/.test(t)) return 'in_transit';
  if (/shipped|on its way|dispatch/.test(t)) return 'shipped';
  return null;
}

function city(s) {
  if (!s) return null;
  const parts = s.split(',').map((p) => p.trim()).filter((p) => /[a-z]/i.test(p));
  for (let i = parts.length - 1; i >= 0; i--) {
    const c = parts[i].replace(/\b[A-Z]{2,3}\b/g, '').replace(/\d{3,}.*$/, '').replace(/\d+/g, '').trim();
    if (c && !/street|st$|road|rd$|avenue|lane|quay/i.test(c)) return c;
  }
  return null;
}

function shipping(text) {
  const carrier = text.match(/\b([A-Z][a-z]+(?: [A-Z][a-z]+)?) (Couriers?|Parcel(?: Service)?|Freightways|Express|Post|Logistics|Delivery|Freight)\b/);
  const pkgs = text.match(/(?:Parcels|Cartons):\s*(\d+)|(\d+) (?:parcels|cartons)\b/i);
  return {
    carrier: carrier ? carrier[0] : null,
    tracking_number: after(text, ['Master tracking number', 'Tracking number', 'tracking', 'Consignment'])?.replace(/^[:#\s]+/, '').match(/[A-Z0-9][A-Z0-9 -]{5,}[A-Z0-9]/i)?.[0] ?? null,
    order_number: pick_id(text, ['Your order', 'Sender reference', 'Order #', 'order'], { exclude: /^subject/i }),
    status: shippingStatus(text),
    shipped_date: pick_date(text, ['Shipped', 'Dispatched', 'left our warehouse on', 'Picked up']),
    delivery_date: pick_date(text, ['New estimated delivery', 'Estimated delivery', 'Expected', 'ETA', 'Delivered', 'delivered on', 'Expect it on', 'again on']),
    destination_city: city(after(text, ['Deliver to', 'Delivering to', 'Delivery address', 'Shipping to', 'Ship to', 'Destination', 'Consignee', 'Address', 'Delivered to'])),
    package_count: pkgs ? Number(pkgs[1] || pkgs[2]) : 1,
  };
}

function forwarded(text, mail) {
  const fwdIdx = text.search(/Forwarded message|Begin forwarded message|^_{10,}/m);
  const block = fwdIdx >= 0 ? text.slice(fwdIdx) : text;
  const sender = block.match(/From:\s*([^<\n]+?)\s*</);
  const body = block.split(/\n\s*\n/).slice(1).join('\n\n');
  const latest = body.split(/\nOn .+wrote:|\n_{10,}|\n>/)[0];
  const t = latest.toLowerCase();
  const type = /refund/.test(t) ? 'refund' : /cancel/.test(t) ? 'cancellation' : /deliver|move/.test(t) ? 'delivery_change' : /price/.test(t) ? 'price_change' : /quote|pricing/.test(t) ? 'quote' : /overcharg|complain/.test(t) ? 'complaint' : null;
  const name = sender ? sender[1].trim() : null;
  const sigLine = name ? lines(latest).find((l) => /\b(Ltd|Inc|GmbH|Group|Growers|Hotels|Metalworks|Landscaping|Bakery|Florists|Construction|Events)\b/.test(l)) : null;
  return {
    forwarded_by: mail.fromName || null,
    original_sender_name: name,
    original_sender_company: sigLine ? sigLine.split(/[|,]/).map((s) => s.trim()).find((s) => /\b(Ltd|Inc|GmbH|Group|Growers|Hotels|Metalworks|Landscaping|Bakery|Florists|Construction|Events)\b/.test(s)).replace(/^(Operations Manager|Procurement|Practice Manager)\s*/i, '') : null,
    request_type: type,
    reference_number: mail.subject.match(/\b(?:[A-Z]{1,4}-)+\d+\b|\bPO \d+\b/)?.[0]?.replace(/^PO /, '') ?? null,
    amount: parseAmount(latest),
    currency: parseAmount(latest) != null ? detectCurrency(latest) : null,
    deadline: parseDate(latest.match(/(?:by|no later than|to)\s+((?:[A-Z][a-z]+ )?\d{1,2} [A-Z][a-z]+ \d{4}|[A-Z][a-z]+ \d{1,2}, \d{4})/)?.[1]),
  };
}

function itemCount(text) {
  const explicit = text.match(/\b(\d+) items\b/i);
  if (explicit) return Number(explicit[1]);
  let sum = 0;
  for (const l of text.split('\n')) {
    const cells = l.split(/\t| {2,}/).map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 3 && /^\d+$/.test(cells[1]) && /\d[.,]\d{2}/.test(cells[cells.length - 1]) && !/subtotal|total|shipping/i.test(cells[0])) sum += Number(cells[1]);
  }
  return sum || null;
}

function order(text, mail) {
  const ship = after(text, ['Shipping', 'Delivery', 'Versand', 'Freight'], { exclude: /ships from|shipping to/i });
  const customer = text.match(/(?:Thanks for your order|Hi|Hallo|Name:|Ordered by:|Licensed to:)[,:]?\s+([A-Z][a-z]+(?: [A-Z][a-z]+)?)/);
  return {
    store_name: mail.fromName || null,
    order_number: pick_id(text, ['Order number', 'Bestellnummer', 'Sales order', 'Order #', 'Order', 'Pre-order confirmed'], { exclude: /^subject|total|confirmation$/i }),
    order_date: pick_date(text, ['Order date', 'Ordered', 'Placed on', 'Placed', 'Bestelldatum', 'Date']) ?? parseDate(text),
    customer_name: customer ? customer[1] : null,
    currency: detectCurrency(after(text, ['Order total', 'Total', 'Gesamtsumme']) || text),
    item_count: itemCount(text),
    subtotal: pick_amount(text, ['Merchandise subtotal', 'Subtotal', 'Zwischensumme', 'Items']),
    shipping_cost: ship ? (/free/i.test(ship) ? 0 : parseAmount(ship)) : null,
    total: pick_amount(text, ['Order total', 'Total charged', 'Gesamtsumme', 'Total'], { exclude: /subtotal/i }),
  };
}

function opsReport(text) {
  const site = text.match(/\b((?:[A-Z][a-z]+ )+(?:DC|Warehouse|Fulfilment Centre|Micro-fulfilment|Cold Store|Depot|Plant|Returns Centre|Store #\d+))/);
  const t = text.toLowerCase();
  const issue = /no significant issues/.test(t) ? 'none' : /conveyor|forklift|freezer|equipment/.test(t) ? 'equipment' : /call-out|short two|staff/.test(t) ? 'staffing' : /stockout/.test(t) ? 'inventory' : /carrier|pickup/.test(t) ? 'carrier' : /pos |system|wms/.test(t) ? 'system' : /snow|weather|storm/.test(t) ? 'weather' : null;
  const onTime = after(text, ['On-time dispatch', 'On-time rate', 'On-time %', 'On-time', 'On time', 'on_time_pct']);
  return {
    site_name: site ? site[1] : null,
    report_date: parseDate(text.match(/(?:week ending|w\/e|daily summary|daily ops,?|daily report)\s+([^\n]+)/i)?.[1] || text),
    orders_shipped: pick_int(text, ['Orders shipped', 'orders_shipped', 'Dispatched', 'Shipped']),
    orders_pending: pick_int(text, ['Orders pending at close', 'Orders pending', 'orders_pending', 'Pending at close', 'Awaiting pick', 'Pending']),
    on_time_rate_percent: firstNumber(onTime),
    incidents: /no incidents/i.test(text) ? 0 : pick_int(text, ['Incidents']),
    staff_on_shift: pick_int(text, ['Staff on shift', 'Team on shift', 'headcount', 'Staff']),
    downtime_minutes: pick_minutes(text, ['Downtime (min)', 'Till/POS downtime', 'downtime_min', 'Downtime']),
    top_issue_category: issue,
  };
}

const RULES = { invoice, receipt, shipping, forwarded, order: order, ops_report: opsReport };

const outDir = join(RESULTS_DIR, 'baseline');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const out = [];
for (const entry of loadManifest()) {
  const mail = await readCorpusEmail(entry);
  const text = await plainTextOf(mail);
  const start = performance.now();
  const output = RULES[entry.type](text, mail);
  out.push({ run: 'baseline', method: 'regex_baseline', id: entry.id, type: entry.type, extraction_ms: Math.round((performance.now() - start) * 100) / 100, output });
}
writeFileSync(join(outDir, 'outputs.jsonl'), out.map((r) => JSON.stringify(r)).join('\n') + '\n');
console.log(`Baseline wrote ${out.length} outputs to ${join(outDir, 'outputs.jsonl')}`);
