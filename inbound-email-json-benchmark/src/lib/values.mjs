// Date, amount and currency parsers used by the regex baseline.
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, maerz: 3, märz: 3, januar: 1, februar: 2 };
export const pad = (n) => String(n).padStart(2, '0');

// ---------- value parsers ----------
export function parseDate(s) {
  if (!s) return null;
  let m = s.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = s.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) {
    let [a, b] = [Number(m[1]), Number(m[2])];
    const [day, month] = a > 12 ? [a, b] : b > 12 ? [b, a] : [a, b]; // default day-first
    return `${m[3]}-${pad(month)}-${pad(day)}`;
  }
  m = s.match(/\b(\d{1,2})(?:st|nd|rd|th)? ([A-Za-zä]{3,9})\.? (\d{4})\b/);
  if (m && MONTHS[m[2].toLowerCase().slice(0, 3)]) return `${m[3]}-${pad(MONTHS[m[2].toLowerCase().slice(0, 3)])}-${pad(m[1])}`;
  m = s.match(/\b([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})\b/);
  if (m && MONTHS[m[1].toLowerCase().slice(0, 3)]) return `${m[3]}-${pad(MONTHS[m[1].toLowerCase().slice(0, 3)])}-${pad(m[2])}`;
  return null;
}

const AMOUNT_RE = /(?:[A-Z]{2,3}\s?)?(?:[A-Z]{0,2}[$£€¥])?\s?-?\d{1,3}(?:[ ,.' ]\d{3})*(?:[.,]\d{1,2})?\s?(?:€|[A-Z]{3})?|(?:[$£€¥])\s?\d+(?:[.,]\d{1,2})?/g;

export function parseAmount(s) {
  if (!s) return null;
  const cleaned = s.replace(/\d+(?:[.,]\d+)?\s?%/g, ' '); // drop percentages such as "VAT 20%"
  const candidates = [...cleaned.matchAll(AMOUNT_RE)].map((m) => m[0]).filter((t) => /\d/.test(t) && (/[$£€¥]|[A-Z]{3}/.test(t) || /\d[.,]\d{2}\b/.test(t) || /\d{1,3}(,\d{3})+/.test(t)));
  if (!candidates.length) return null;
  let num = candidates[0].replace(/[^\d.,'\s -]/g, '').trim();
  if (/,\d{2}$/.test(num) && !/\.\d{2}$/.test(num)) num = num.replace(/[.\s ']/g, '').replace(',', '.'); // 1.234,56 or 1 234,56
  else num = num.replace(/[,\s ']/g, '');
  const v = Number(num);
  return Number.isFinite(v) ? v : null;
}

export function detectCurrency(s) {
  const t = s || '';
  const code = t.match(/\b(USD|EUR|GBP|NZD|AUD|CAD|JPY)\b/);
  if (code) return code[1];
  if (/NZ\$/.test(t)) return 'NZD';
  if (/CA\$|C\$/.test(t)) return 'CAD';
  if (/A\$|AU\$/.test(t)) return 'AUD';
  if (/£/.test(t)) return 'GBP';
  if (/€/.test(t)) return 'EUR';
  if (/¥/.test(t)) return 'JPY';
  if (/\$/.test(t)) return 'USD';
  return null;
}
