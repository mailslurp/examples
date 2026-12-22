// Formatting helpers used to render the same expected values in the many ways real
// businesses write them: different date orders, separators and currency styles.

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const pad = (n) => String(n).padStart(2, '0');

export function date(iso, style = 'iso') {
  const [y, m, d] = iso.split('-').map(Number);
  const dow = DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const mon = MONTHS[m - 1];
  switch (style) {
    case 'iso': return iso;
    case 'long': return `${d} ${mon} ${y}`;
    case 'short': return `${d} ${mon.slice(0, 3)} ${y}`;
    case 'us_long': return `${mon} ${d}, ${y}`;
    case 'us_short': return `${mon.slice(0, 3)} ${d}, ${y}`;
    case 'dmy_slash': return `${pad(d)}/${pad(m)}/${y}`;
    case 'mdy_slash': return `${pad(m)}/${pad(d)}/${y}`;
    case 'dmy_dot': return `${pad(d)}.${pad(m)}.${y}`;
    case 'ymd_slash': return `${y}/${pad(m)}/${pad(d)}`;
    case 'weekday_long': return `${dow}, ${d} ${mon} ${y}`;
    case 'us_weekday': return `${dow}, ${mon} ${d}, ${y}`;
    case 'weekday_short': return `${dow.slice(0, 3)} ${d} ${mon.slice(0, 3)} ${y}`;
    default: throw new Error(`Unknown date style ${style}`);
  }
}

function group(intPart, sep) {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

// money(1234.5, 'us') -> "1,234.50"; 'eu' -> "1.234,50"; 'fr' -> "1 234,50"; 'jp' -> "1,235"
export function money(amount, style = 'us') {
  const negative = amount < 0;
  const abs = Math.abs(amount);
  let out;
  if (style === 'jp') {
    out = group(String(Math.round(abs)), ',');
  } else {
    const [i, f] = abs.toFixed(2).split('.');
    if (style === 'us') out = `${group(i, ',')}.${f}`;
    else if (style === 'eu') out = `${group(i, '.')},${f}`;
    else if (style === 'fr') out = `${group(i, ' ')},${f}`;
    else if (style === 'plain') out = `${i}.${f}`;
    else throw new Error(`Unknown money style ${style}`);
  }
  return negative ? `-${out}` : out;
}

export const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Wrap HTML fragments in a plain email shell. Each template passes its own styles.
export function htmlDoc(inner, { font = 'Arial, Helvetica, sans-serif', bg = '#ffffff' } = {}) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>` +
    `<body style="margin:0;padding:0;background:${bg};font-family:${font};color:#1f2328;font-size:14px;line-height:1.5">${inner}</body></html>`;
}

// A simple HTML table from rows of cells. The first row is the header.
export function table(rows, { border = '#d0d7de', headBg = '#f6f8fa', align = [] } = {}) {
  const [head, ...body] = rows;
  const cell = (tag, v, i) => `<${tag} style="border:1px solid ${border};padding:6px 10px;text-align:${align[i] || 'left'}${tag === 'th' ? `;background:${headBg}` : ''}">${v}</${tag}>`;
  return `<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:12px 0">` +
    `<tr>${head.map((v, i) => cell('th', v, i)).join('')}</tr>` +
    body.map((r) => `<tr>${r.map((v, i) => cell('td', v, i)).join('')}</tr>`).join('') + '</table>';
}

// A fixed-width plain-text table, as many systems still send.
export function textTable(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length)));
  const line = (r) => r.map((v, i) => (i === 0 ? String(v).padEnd(widths[i]) : String(v).padStart(widths[i]))).join('  ');
  return [line(rows[0]), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.slice(1).map(line)].join('\n');
}

export function stripHtml(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&middot;/g, '\u00b7')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
