// A one-page PDF receipt for an order, attached to the receipt email.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { APP_NAME, SUPPORT_ADDRESS, formatMoney } from './catalog.js';

export async function receiptPdf({ order, name, email }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${APP_NAME} receipt ${order.number}`);
  pdf.setAuthor(APP_NAME);
  pdf.setSubject(`Order ${order.number}`);
  pdf.setKeywords(['receipt', order.number]);
  pdf.setCreationDate(new Date());

  const page = pdf.addPage([595, 842]); // A4 in points
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.07, 0.09, 0.15);
  const muted = rgb(0.42, 0.45, 0.5);
  let y = 780;
  const line = (text, { font = regular, size = 11, color = ink, x = 56 } = {}) => {
    page.drawText(text, { x, y, size, font, color });
  };

  line(APP_NAME, { font: bold, size: 20, color: rgb(0.11, 0.25, 0.56) });
  y -= 36;
  line('Tax receipt', { font: bold, size: 14 });
  y -= 28;
  for (const [label, value] of [
    ['Order', order.number],
    ['Customer', name],
    ['Email', email],
    ['Event', order.event.name],
    ['Venue', order.event.venue],
    ['Date', order.event.date],
  ]) {
    line(label, { color: muted });
    line(value, { x: 170 });
    y -= 20;
  }
  y -= 12;
  page.drawLine({ start: { x: 56, y: y + 8 }, end: { x: 539, y: y + 8 }, thickness: 0.5, color: muted });
  y -= 12;
  for (const [label, value, font] of [
    [`${order.ticketType} x ${order.quantity}`, formatMoney(order.subtotalCents), regular],
    ['Booking fees', formatMoney(order.feesCents), regular],
    [`Total paid (${order.currency})`, formatMoney(order.totalCents), bold],
  ]) {
    line(label, { font });
    page.drawText(value, { x: 539 - font.widthOfTextAtSize(value, 11), y, size: 11, font, color: ink });
    y -= 20;
  }
  y -= 24;
  line(`${APP_NAME}, ${SUPPORT_ADDRESS}`, { size: 9, color: muted });

  // Plain objects (no object streams) keep the metadata readable by simple tools.
  return Buffer.from(await pdf.save({ useObjectStreams: false }));
}
