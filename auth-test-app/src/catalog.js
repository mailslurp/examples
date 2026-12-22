// The fictional events and the one order every Northwind Tickets account holds.
// Orders are derived from the user ID so the receipt is stable across requests
// without needing a second table.
import { createHash } from 'node:crypto';

export const APP_NAME = 'Northwind Tickets';
export const SUPPORT_ADDRESS = '210 Harbour Street, Wellington 6011, New Zealand';

export const events = [
  {
    id: 'harbour-lights',
    name: 'Harbour Lights Jazz Night',
    venue: 'The Paramount Room',
    date: 'Friday 16 January, 8:00 pm',
    priceCents: 4500,
  },
  {
    id: 'the-tempest',
    name: 'The Tempest',
    venue: 'Northwind Theatre',
    date: 'Saturday 24 January, 7:30 pm',
    priceCents: 3800,
  },
  {
    id: 'southerly-quartet',
    name: 'Southerly String Quartet',
    venue: "St Andrew's Hall",
    date: 'Sunday 1 February, 3:00 pm',
    priceCents: 3000,
  },
];

export function formatMoney(cents) {
  return '$' + (cents / 100).toFixed(2);
}

export function orderFor(user) {
  const digest = createHash('sha256').update(user.id).digest();
  const number = 'NW-' + String(digest.readUInt32BE(0) % 900000 + 100000);
  const event = events[digest[4] % events.length];
  const quantity = 2;
  const subtotal = event.priceCents * quantity;
  const fees = 250 * quantity;
  return {
    number,
    event,
    quantity,
    ticketType: 'General admission',
    subtotalCents: subtotal,
    feesCents: fees,
    totalCents: subtotal + fees,
    currency: 'NZD',
  };
}
