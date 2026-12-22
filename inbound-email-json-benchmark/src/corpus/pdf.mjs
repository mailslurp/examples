// Builds invoice and receipt PDFs with pdfkit. Each document takes preformatted strings so
// the same expected values can be printed in different languages, layouts and number styles.
import PDFDocument from 'pdfkit';

const FIXED_DATE = new Date('2026-03-01T00:00:00Z');

function toBuffer(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    doc.end();
  });
}

/**
 * @param {object} d
 * @param {'classic'|'compact'|'boxed'} d.layout
 * @param {{name:string, lines:string[]}} d.vendor
 * @param {string} d.title e.g. "INVOICE", "TAX INVOICE", "RECHNUNG"
 * @param {[string,string][]} d.meta label/value pairs (invoice number, dates, PO)
 * @param {string[]} d.billTo
 * @param {string[]} d.columns line item column headings (4 columns)
 * @param {string[][]} d.lines line items, already formatted
 * @param {[string,string,boolean?][]} d.totals label, value, bold
 * @param {string[]} [d.notes]
 * @param {string} [d.accent]
 */
export async function invoicePdf(d) {
  const doc = new PDFDocument({ size: 'A4', margin: 50, info: { Title: `${d.title} ${d.vendor.name}`, Author: d.vendor.name, CreationDate: FIXED_DATE, ModDate: FIXED_DATE } });
  const accent = d.accent || '#2f5d8a';
  const left = 50;
  const right = 545;

  if (d.layout === 'boxed') {
    doc.rect(left, 45, right - left, 70).fill(accent);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(d.vendor.name, left + 14, 60, { width: 300 });
    doc.font('Helvetica').fontSize(9).text(d.vendor.lines.join('  |  '), left + 14, 88, { width: 470 });
    doc.fillColor('#111111').font('Helvetica-Bold').fontSize(16).text(d.title, left, 135);
  } else if (d.layout === 'compact') {
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#111111').text(d.vendor.name, left, 50);
    doc.font('Helvetica').fontSize(8.5).fillColor('#444444').text(d.vendor.lines.join('\n'), left, 68);
    doc.font('Helvetica-Bold').fontSize(22).fillColor(accent).text(d.title, 330, 50, { width: 215, align: 'right' });
  } else {
    doc.font('Helvetica-Bold').fontSize(18).fillColor(accent).text(d.vendor.name, left, 50);
    doc.font('Helvetica').fontSize(9).fillColor('#444444').text(d.vendor.lines.join('\n'), left, 74);
    doc.font('Helvetica-Bold').fontSize(18).fillColor('#111111').text(d.title, 360, 50, { width: 185, align: 'right' });
  }

  // Metadata block on the right, bill-to on the left.
  let y = d.layout === 'boxed' ? 165 : 135;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#111111').text(d.billToLabel || 'Bill to', left, y);
  doc.font('Helvetica').fontSize(9).text(d.billTo.join('\n'), left, y + 13, { width: 230 });
  let my = y;
  for (const [label, value] of d.meta) {
    doc.font('Helvetica-Bold').fontSize(9).text(label, 330, my, { width: 105 });
    doc.font('Helvetica').fontSize(9).text(value, 435, my, { width: 110, align: 'right' });
    my += 15;
  }

  // Line items.
  y = Math.max(my, y + 13 + d.billTo.length * 12) + 25;
  const colX = [left, 300, 380, 460];
  const colW = [245, 75, 75, 85];
  const drawRow = (cells, bold, fill) => {
    if (fill) doc.rect(left, y - 4, right - left, 18).fill(fill).fillColor('#111111');
    cells.forEach((c, i) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(9).fillColor('#111111')
        .text(c, colX[i], y, { width: colW[i], align: i === 0 ? 'left' : 'right' });
    });
    y += 18;
  };
  drawRow(d.columns, true, d.layout === 'compact' ? null : '#eef2f6');
  for (const line of d.lines) drawRow(line, false);
  doc.moveTo(left, y).lineTo(right, y).strokeColor('#c8ced6').lineWidth(0.7).stroke();
  y += 10;

  for (const [label, value, bold] of d.totals) {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10.5 : 9).fillColor('#111111');
    doc.text(label, 300, y, { width: 150, align: 'right' });
    doc.text(value, 455, y, { width: 90, align: 'right' });
    y += bold ? 18 : 15;
  }

  if (d.notes?.length) {
    y += 20;
    doc.font('Helvetica').fontSize(8.5).fillColor('#444444').text(d.notes.join('\n'), left, y, { width: right - left });
  }
  return toBuffer(doc);
}
