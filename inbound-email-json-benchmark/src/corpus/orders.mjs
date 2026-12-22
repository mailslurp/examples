// Ten order confirmations in different template styles: tables, plain text, a minimal summary,
// a marketplace with two sellers, discounts, a deposit and a German shop.
import { date, money, htmlDoc, table, textTable, stripHtml, esc } from './fmt.mjs';

const wrap = (inner, accent) => htmlDoc(`<div style="max-width:600px;margin:0 auto;padding:28px;border-top:4px solid ${accent}">${inner}</div>`);

export const orders = [
  {
    id: 'ord-01',
    note: 'Classic table template with quantities, shipping and tax.',
    expected: { store_name: 'Fernwood Outdoor', order_number: 'FW-20931', order_date: '2026-03-08', customer_name: 'Alex Rivera', currency: 'USD', item_count: 5, subtotal: 211.99, shipping_cost: 8.95, total: 238.43 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Thanks for your order, ${e.customer_name}!</p>
<p>Order #${e.order_number} &middot; Placed ${date(e.order_date, 'us_long')}</p>
${table([['Item', 'Qty', 'Price', 'Total'], ['Trail Pack 28L, Moss', '1', '$129.00', '$129.00'], ['Merino hiking socks', '3', '$16.00', '$48.00'], ['Rechargeable headlamp', '1', '$34.99', '$34.99']], { align: ['left', 'right', 'right', 'right'] })}
<table cellpadding="0" cellspacing="0" style="margin-left:auto">
<tr><td style="padding:3px 16px">Subtotal</td><td style="text-align:right">$${money(e.subtotal)}</td></tr>
<tr><td style="padding:3px 16px">Shipping</td><td style="text-align:right">$${money(e.shipping_cost)}</td></tr>
<tr><td style="padding:3px 16px">Tax</td><td style="text-align:right">$17.49</td></tr>
<tr><td style="padding:3px 16px;font-weight:bold">Total</td><td style="text-align:right;font-weight:bold">$${money(e.total)}</td></tr></table>`, '#2d5a27');
      return { subject: `Order confirmation #${e.order_number}`, from: 'Fernwood Outdoor <orders@fernwoodoutdoor.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-02',
    note: 'Plain-text only template with free delivery written as FREE.',
    expected: { store_name: 'Bramble & Bee Candles', order_number: 'BB-1042', order_date: '2026-03-19', customer_name: 'Hannah Cole', currency: 'GBP', item_count: 3, subtotal: 45.5, shipping_cost: 0, total: 45.5 },
    render(e) {
      const items = textTable([['Item', 'Qty', 'Price'], ['Fig & Cedar candle', '2', '£36.00'], ['Wick trimmer', '1', '£9.50']]);
      const text = `BRAMBLE & BEE CANDLES\nOrder confirmation\n\nOrder: ${e.order_number}\nOrdered: ${date(e.order_date, 'dmy_slash')}\nName: ${e.customer_name}\n\n${items}\n\nSubtotal: £${money(e.subtotal)}\nDelivery: FREE\nOrder total: £${money(e.total)}\n\nWe'll email you when it ships.`;
      return { subject: `Bramble & Bee order ${e.order_number}`, from: 'Bramble & Bee <shop@brambleandbee.example>', text, html: null, attachments: [] };
    },
  },
  {
    id: 'ord-03',
    note: 'Minimal summary: first name only, item count stated, dollar amounts marked CAD once.',
    expected: { store_name: 'Moss & Stone Ceramics', order_number: '1042', order_date: '2026-03-11', customer_name: 'Sam', currency: 'CAD', item_count: 3, subtotal: 88.0, shipping_cost: 8.0, total: 96.0 },
    render(e) {
      const html = wrap(`<p style="font-size:24px;font-weight:bold;margin:0 0 8px">Thanks for your order, ${e.customer_name}!</p>
<p style="color:#57606a">Order #${e.order_number} &middot; Placed on ${date(e.order_date, 'us_short')}</p>
<p>3 items &middot; ships from Montreal in 2-3 business days</p>
<p>Subtotal $${money(e.subtotal)}<br>Shipping $${money(e.shipping_cost)}<br><b>Total $${money(e.total)} CAD</b></p>
<p style="color:#57606a;font-size:12px">Moss &amp; Stone Ceramics, handmade in Quebec</p>`, '#6b7280');
      return { subject: `Order #${e.order_number} confirmed`, from: 'Moss & Stone Ceramics <hello@mossandstone.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-04',
    note: 'Marketplace order with two sellers and two shipping charges that must be added.',
    expected: { store_name: 'Makers Lane', order_number: 'ML-7781-2209', order_date: '2026-03-12', customer_name: 'Jordan Ellis', currency: 'USD', item_count: 3, subtotal: 108.0, shipping_cost: 11.5, total: 119.5 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Makers Lane</p><p>Hi ${e.customer_name}, your order ${e.order_number} from ${date(e.order_date, 'us_long')} is confirmed.</p>
<p style="font-weight:bold;margin-bottom:0">Sold by Birchwood Studio</p>
${table([['Item', 'Qty', 'Price'], ['Walnut serving board', '1', '$64.00'], ['Shipping', '', '$6.50']], { align: ['left', 'right', 'right'] })}
<p style="font-weight:bold;margin-bottom:0">Sold by Saltwater Prints</p>
${table([['Item', 'Qty', 'Price'], ['Art print, Tidal Study (A3)', '2', '$44.00'], ['Shipping', '', '$5.00']], { align: ['left', 'right', 'right'] })}
<p>Items: $${money(e.subtotal)}<br>Shipping: $${money(e.shipping_cost)}<br><b>Order total: $${money(e.total)}</b></p>`, '#b45309');
      return { subject: `Your Makers Lane order ${e.order_number}`, from: 'Makers Lane <orders@makerslane.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-05',
    note: 'Meal-kit order with a discount code and free delivery; subtotal is before the discount.',
    expected: { store_name: 'Harvest Table', order_number: 'HT-55190', order_date: '2026-03-15', customer_name: 'Mia Thompson', currency: 'NZD', item_count: 3, subtotal: 119.97, shipping_cost: 0, total: 95.97 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Your Harvest Table box is confirmed</p>
<p>${e.customer_name} &middot; Order ${e.order_number} &middot; ${date(e.order_date, 'weekday_long')}</p>
${table([['', 'Qty', 'Amount'], ['Classic box, 4 recipes for 2 people', '1', '$109.99'], ['Add-on: garlic bread', '2', '$9.98'], ['Items', '', `$${money(e.subtotal)}`], ['Discount (WELCOME20)', '', '-$24.00'], ['Delivery', '', 'Free'], ['<b>Total charged</b>', '', `<b>NZ$${money(e.total)}</b>`]], { align: ['left', 'right', 'right'] })}
<p>Delivery Thursday evening to Grey Lynn, Auckland.</p>`, '#3f6212');
      return { subject: 'Your first Harvest Table box is confirmed', from: 'Harvest Table <hello@harvesttable.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-06',
    note: 'Digital download with VAT and no shipping line at all.',
    expected: { store_name: 'Pixel Grove Fonts', order_number: 'PG-30017', order_date: '2026-03-16', customer_name: 'Ravi Menon', currency: 'EUR', item_count: 2, subtotal: 128.0, shipping_cost: null, total: 154.88 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Pixel Grove Fonts - order ${e.order_number}</p>
<p>Date: ${e.order_date}<br>Licensed to: ${e.customer_name}</p>
${table([['License', 'Qty', 'Price'], ['Gelato Sans - desktop license', '1', '€49.00'], ['Gelato Sans - web license', '1', '€79.00'], ['Subtotal', '', `€${money(e.subtotal)}`], ['VAT 21% (NL)', '', '€26.88'], ['<b>Total</b>', '', `<b>€${money(e.total)}</b>`]], { align: ['left', 'right', 'right'] })}
<p>Your download links are ready in your account.</p>`, '#7c3aed');
      return { subject: `Your fonts are ready (order ${e.order_number})`, from: 'Pixel Grove Fonts <orders@pixelgrove.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-07',
    note: 'Pre-order where only a deposit was charged today; the full order total is the answer.',
    expected: { store_name: 'Orbit Bikes', order_number: 'OB-2026-0441', order_date: '2026-03-17', customer_name: 'Chris Novak', currency: 'USD', item_count: 1, subtotal: 2499.0, shipping_cost: 0, total: 2499.0 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Pre-order confirmed: #${e.order_number}</p>
<p>Hi ${e.customer_name}, thanks for reserving your Orbit Commuter. Ordered ${date(e.order_date, 'us_long')}.</p>
${table([['', 'Amount'], ['Orbit Commuter e-bike, Slate, size M (x1)', '$2,499.00'], ['Shipping', '$0.00 (free)'], ['<b>Order total</b>', '<b>$2,499.00</b>'], ['Paid today (deposit)', '$250.00'], ['Balance due before shipping', '$2,249.00']], { align: ['left', 'right'] })}
<p>Estimated ship date: June 2026.</p>`, '#111827');
      return { subject: `Pre-order confirmed #${e.order_number}`, from: 'Orbit Bikes <hello@orbitbikes.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-08',
    note: 'Discount code, shipping, and a GST-included note; quantities add up to five items.',
    expected: { store_name: 'Juniper & Sage Apothecary', order_number: 'JS10422', order_date: '2026-03-20', customer_name: 'Ella Brooks', currency: 'NZD', item_count: 5, subtotal: 50.0, shipping_cost: 7.5, total: 52.5 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold;font-family:Georgia,serif">Juniper &amp; Sage</p>
<p>Order #${e.order_number} &middot; ${date(e.order_date, 'short')} &middot; ${e.customer_name}</p>
${table([['Product', 'Qty', 'Line total'], ['Lavender oat soap', '4', '$26.00'], ['Rosehip facial oil 30ml', '1', '$24.00']], { align: ['left', 'right', 'right'] })}
<p>Subtotal $${money(e.subtotal)}<br>Discount (SPRING10) -$5.00<br>Shipping $${money(e.shipping_cost)}<br><b>Total NZD $${money(e.total)}</b><br><span style="color:#57606a">Includes GST of $6.85</span></p>`, '#4d7c0f');
      return { subject: `Order #${e.order_number} confirmed`, from: 'Juniper & Sage <orders@juniperandsage.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-09',
    note: 'German shop confirmation: Bestellnummer, dotted date, comma decimals.',
    expected: { store_name: 'Bergfeld Kaffee', order_number: '100-77214', order_date: '2026-03-21', customer_name: 'Lena Hofmann', currency: 'EUR', item_count: 3, subtotal: 64.3, shipping_cost: 4.9, total: 69.2 },
    render(e) {
      const html = wrap(`<p style="font-size:20px;font-weight:bold">Bergfeld Kaffee - Bestellbestätigung</p>
<p>Hallo ${e.customer_name},<br>vielen Dank für deine Bestellung.</p>
<p>Bestellnummer: ${e.order_number}<br>Bestelldatum: ${date(e.order_date, 'dmy_dot')}</p>
${table([['Artikel', 'Menge', 'Preis'], ['Espresso Bohnen 1 kg', '2', '49,80 €'], ['Milchkännchen 350 ml', '1', '14,50 €']], { align: ['left', 'right', 'right'] })}
<p>Zwischensumme: ${money(e.subtotal, 'eu')} €<br>Versand: ${money(e.shipping_cost, 'eu')} €<br><b>Gesamtsumme: ${money(e.total, 'eu')} €</b> (inkl. MwSt.)</p>`, '#78350f');
      return { subject: `Deine Bestellung ${e.order_number}`, from: 'Bergfeld Kaffee <shop@bergfeldkaffee.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ord-10',
    note: 'Wholesale sales order: 39 units across three lines, freight and GST added.',
    expected: { store_name: 'Cedar & Pine Stationery', order_number: 'CPS-SO-8812', order_date: '2026-03-23', customer_name: 'Priya Raman', currency: 'AUD', item_count: 39, subtotal: 128.4, shipping_cost: 15.0, total: 157.74 },
    render(e) {
      const html = wrap(`<p style="font-size:18px;font-weight:bold">Cedar &amp; Pine Stationery Wholesale - Sales order acknowledgement</p>
<p>Sales order: ${e.order_number}<br>Order date: ${e.order_date}<br>Ordered by: ${e.customer_name} (Northwind Supply)</p>
${table([['Product', 'Qty', 'Unit', 'Amount'], ['A5 dot-grid notebook', '10', '$4.20', '$42.00'], ['Gel pen, black 0.5', '24', '$1.10', '$26.40'], ['Bamboo desk organiser', '5', '$12.00', '$60.00'], ['Merchandise subtotal', '', '', `$${money(e.subtotal)}`], ['Freight', '', '', `$${money(e.shipping_cost)}`], ['GST 10%', '', '', '$14.34'], ['<b>Total (AUD)</b>', '', '', `<b>$${money(e.total)}</b>`]], { align: ['left', 'right', 'right', 'right'] })}`, '#14532d');
      return { subject: `Sales order ${e.order_number} acknowledged`, from: 'Cedar & Pine Wholesale <orders@cedarpine.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
];
