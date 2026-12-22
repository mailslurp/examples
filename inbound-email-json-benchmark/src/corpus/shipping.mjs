// Ten shipping and delivery notices from shops and carriers. Delays, split shipments,
// failed attempts and depot cities test whether the parser reads status and dates correctly.
import { date, htmlDoc, table, textTable, stripHtml, esc } from './fmt.mjs';

const card = (inner, accent = '#0b5394') => htmlDoc(`<div style="max-width:560px;margin:0 auto;padding:28px;border-top:5px solid ${accent}">${inner}</div>`);

export const shipping = [
  {
    id: 'shp-01',
    note: 'Shop dispatch notice with an estimated delivery date.',
    expected: { carrier: 'Swiftline Couriers', tracking_number: 'SWL4418902771', order_number: 'FW-20931', status: 'shipped', shipped_date: '2026-03-10', delivery_date: '2026-03-13', destination_city: 'Portland', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Your Fernwood Outdoor order is on its way</p>
<p>Good news, Alex! Order <b>#${e.order_number}</b> left our warehouse on ${date(e.shipped_date, 'us_short')}.</p>
${table([['Carrier', 'Tracking number', 'Estimated delivery'], [e.carrier, e.tracking_number, date(e.delivery_date, 'us_weekday')]])}
<p>Shipping to: Alex Rivera, 2218 NE Alberta St, Portland, OR 97211</p><p style="color:#57606a;font-size:12px">Fernwood Outdoor, Bend, Oregon</p>`, '#2d5a27');
      return { subject: `Shipped: order #${e.order_number}`, from: 'Fernwood Outdoor <orders@fernwoodoutdoor.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-02',
    note: 'Carrier out-for-delivery message: spaced tracking number, no shop order number, today\'s date only in prose.',
    expected: { carrier: 'Northstar Parcel', tracking_number: 'NSP 7731 0294 5518', order_number: null, status: 'out_for_delivery', shipped_date: null, delivery_date: '2026-03-17', destination_city: 'Wellington', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Your parcel from Juniper &amp; Sage is out for delivery today</p>
<p>Expect it on <b>${date(e.delivery_date, 'weekday_long')}</b> between 10:00 and 14:00.</p>
<p>Tracking number: ${e.tracking_number}<br>Delivering to: 45 Aro Street, Aro Valley, Wellington 6021</p>
<p>Not home? You can leave instructions for your driver in the Northstar app.</p><p style="color:#57606a;font-size:12px">Northstar Parcel NZ</p>`, '#1f4e79');
      return { subject: 'Out for delivery today', from: 'Northstar Parcel <tracking@northstarparcel.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-03',
    note: 'Delivered notice with two parcels, a signature and a dispatch date earlier in the message.',
    expected: { carrier: 'Tasman Freightways', tracking_number: 'TFW-889120344', order_number: 'TM-55102', status: 'delivered', shipped_date: '2026-03-13', delivery_date: '2026-03-16', destination_city: 'Christchurch', package_count: 2 },
    render(e) {
      const text = `Kia ora,\n\nYour order ${e.order_number} has been delivered.\n\nConsignment: ${e.tracking_number}\nParcels: 2\nDispatched: ${date(e.shipped_date, 'dmy_slash')}\nDelivered: ${date(e.delivery_date, 'dmy_slash')} at 11:42\nLeft at: front door, signed R. Patel\nAddress: 9 Kilmore Street, Christchurch Central 8013\n\nTasman Freightways`;
      return { subject: `Delivered: ${e.order_number}`, from: 'Tasman Freightways <notify@tasmanfreight.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [] };
    },
  },
  {
    id: 'shp-04',
    note: 'Delay notice that mentions both the original and the new estimated delivery date.',
    expected: { carrier: 'Meridian Express', tracking_number: 'ME-0049-2231-88', order_number: '45021', status: 'delayed', shipped_date: '2026-03-16', delivery_date: '2026-03-24', destination_city: 'Denver', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Your delivery is running late</p>
<p>We're sorry - severe weather has delayed shipment ${e.tracking_number} for order #${e.order_number}.</p>
${table([['', 'Date'], ['Shipped', date(e.shipped_date, 'us_long')], ['Previously estimated', 'March 20, 2026'], ['New estimated delivery', date(e.delivery_date, 'us_long')]])}
<p>Destination: Denver, CO 80205</p><p style="color:#57606a;font-size:12px">Meridian Express customer care</p>`, '#b45309');
      return { subject: `Update: delivery delayed for order #${e.order_number}`, from: 'Meridian Express <updates@meridianexpress.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-05',
    note: 'Split shipment: two of three items ship in one parcel; the third ships later.',
    expected: { carrier: 'Harbor Post', tracking_number: 'HP 4402 9917 03', order_number: 'LFK-8813', status: 'shipped', shipped_date: '2026-03-18', delivery_date: '2026-03-23', destination_city: 'Auckland', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Part of your order has shipped</p>
<p>Hi Mia, 2 of the 3 items in order ${e.order_number} are on their way in one parcel. The Linen Play Tent is on backorder and will ship separately.</p>
${table([['Item', 'Qty', 'Status'], ['Wooden stacking rainbow', '1', 'Shipped'], ['Knitted bunny', '1', 'Shipped'], ['Linen Play Tent', '1', 'Backorder']])}
<p>${e.carrier} tracking: ${e.tracking_number}<br>Shipped ${date(e.shipped_date, 'long')} &middot; Expected ${date(e.delivery_date, 'long')}<br>Ponsonby, Auckland 1011</p>
<p style="color:#57606a;font-size:12px">Little Fern Kids</p>`, '#5b8c5a');
      return { subject: `Your Little Fern order ${e.order_number} has partly shipped`, from: 'Little Fern Kids <hello@littlefernkids.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-06',
    note: 'Failed delivery attempt with a new attempt date and a sender reference.',
    expected: { carrier: 'BlueRoute Logistics', tracking_number: 'BRL0039912207', order_number: 'ORD-66120', status: 'exception', shipped_date: null, delivery_date: '2026-03-21', destination_city: 'Brisbane', package_count: 1 },
    render(e) {
      const text = `We missed you!\n\nWe tried to deliver your parcel ${e.tracking_number} today but no one was available to sign.\n\nSender reference: ${e.order_number}\nDelivery address: 31 Boundary Street, West End, Brisbane QLD 4101\n\nWe will attempt delivery again on ${date(e.delivery_date, 'long')}. You can also collect it from the West End depot after 2pm.\n\nBlueRoute Logistics`;
      return { subject: 'Delivery attempted - action may be needed', from: 'BlueRoute Logistics <noreply@blueroute.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [] };
    },
  },
  {
    id: 'shp-07',
    note: 'B2B freight consignment of four cartons with a numeric order reference.',
    expected: { carrier: 'Polar Freight', tracking_number: 'PF-77812-C', order_number: '88104', status: 'shipped', shipped_date: '2026-03-19', delivery_date: '2026-03-25', destination_city: 'Toronto', package_count: 4 },
    render(e) {
      const html = card(`<p style="font-size:18px;font-weight:bold">Dispatch advice</p>
${table([['Field', 'Value'], ['Consignment', e.tracking_number], ['Your order', e.order_number], ['Cartons', '4'], ['Gross weight', '86 kg'], ['Dispatched', date(e.shipped_date, 'long')], ['ETA', date(e.delivery_date, 'long')], ['Consignee', 'Northwind Supply, 400 Queens Quay W, Toronto ON']])}
<p style="color:#57606a;font-size:12px">Polar Freight Canada - this advice was generated automatically.</p>`, '#334155');
      return { subject: `Dispatch advice ${e.tracking_number}`, from: 'Polar Freight <dispatch@polarfreight.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-08',
    note: 'In-transit scan at a sort facility in a different city from the destination.',
    expected: { carrier: 'Summit Parcel Service', tracking_number: '1S9W 8810 4472 06', order_number: 'CK-41187', status: 'in_transit', shipped_date: '2026-03-20', delivery_date: '2026-03-25', destination_city: 'Reno', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Your Copper Kettle order is in transit</p>
<p>Order ${e.order_number} &middot; ${e.carrier} ${e.tracking_number}</p>
${table([['Date', 'Location', 'Event'], ['Mar 22, 2026 04:10', 'Sacramento, CA', 'Arrived at sort facility'], ['Mar 21, 2026 18:55', 'Portland, OR', 'Departed facility'], [date(e.shipped_date, 'us_short'), 'Portland, OR', 'Picked up']])}
<p>Estimated delivery: ${date(e.delivery_date, 'us_short')}<br>Ship to: Reno, NV 89501</p>`, '#a16207');
      return { subject: `Order ${e.order_number} is in transit`, from: 'Copper Kettle Kitchenware <ship@copperkettle.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'shp-09',
    note: 'Plain-text notice with a master tracking number and three child parcel numbers.',
    expected: { carrier: 'Kinetic Courier', tracking_number: 'KC-55-1182-7781', order_number: 'BX-7781', status: 'shipped', shipped_date: '2026-03-22', delivery_date: '2026-03-26', destination_city: 'Leeds', package_count: 3 },
    render(e) {
      const parcels = textTable([['Parcel', 'Weight', 'Parcel ID'], ['1 of 3', '4.2 kg', 'KC55118277810001'], ['2 of 3', '3.9 kg', 'KC55118277810002'], ['3 of 3', '1.1 kg', 'KC55118277810003']]);
      const text = `ORDER ${e.order_number} HAS SHIPPED\n\nCarrier: ${e.carrier}\nMaster tracking number: ${e.tracking_number}\nShipped: ${e.shipped_date}\nEstimated delivery: ${e.delivery_date}\nDeliver to: Unit 6, Kirkstall Road, Leeds LS4 2AZ\n\n${parcels}\n\nBoxwell Office Furniture`;
      return { subject: `Order ${e.order_number} shipped in 3 parcels`, from: 'Boxwell Office Furniture <dispatch@boxwell.example>', text, html: htmlDoc(`<pre style="font-family:Menlo,Consolas,monospace;padding:20px">${esc(text)}</pre>`), attachments: [] };
    },
  },
  {
    id: 'shp-10',
    note: 'Delivered with a photo note and a return-by date that is not a delivery date.',
    expected: { carrier: 'Coastline Delivery', tracking_number: 'CLD 6610 2284', order_number: 'CD-2299', status: 'delivered', shipped_date: null, delivery_date: '2026-03-26', destination_city: 'San Diego', package_count: 1 },
    render(e) {
      const html = card(`<p style="font-size:20px;font-weight:bold">Delivered!</p>
<p>Your order #${e.order_number} was delivered on ${date(e.delivery_date, 'us_long')} by ${e.carrier} (tracking ${e.tracking_number}). Our driver left it by the side gate and took a photo.</p>
<p>Delivered to: 3870 Ray Street, San Diego, CA 92104</p>
<p>Need to return something? Start a return by April 25, 2026.</p><p style="color:#57606a;font-size:12px">Driftwood Home Goods</p>`, '#0e7490');
      return { subject: `Delivered: order #${e.order_number}`, from: 'Driftwood Home Goods <orders@driftwoodhome.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
];
