// Field-level scoring rules shared by score.mjs and the tests.
export const KINDS = {
  invoice: { vendor_name: 'name', invoice_number: 'id', invoice_date: 'date', due_date: 'date', currency: 'code', subtotal: 'amount', tax: 'amount', total: 'amount', purchase_order: 'id' },
  receipt: { merchant_name: 'name', receipt_number: 'id', transaction_date: 'date', currency: 'code', total: 'amount', tax: 'amount', payment_method: 'enum', card_last4: 'id' },
  shipping: { carrier: 'name', tracking_number: 'id', order_number: 'id', status: 'enum', shipped_date: 'date', delivery_date: 'date', destination_city: 'name', package_count: 'int' },
  forwarded: { forwarded_by: 'name', original_sender_name: 'name', original_sender_company: 'name', request_type: 'enum', reference_number: 'id', amount: 'amount', currency: 'code', deadline: 'date' },
  order: { store_name: 'name', order_number: 'id', order_date: 'date', customer_name: 'name', currency: 'code', item_count: 'int', subtotal: 'amount', shipping_cost: 'amount', total: 'amount' },
  ops_report: { site_name: 'name', report_date: 'date', orders_shipped: 'int', orders_pending: 'int', on_time_rate_percent: 'percent', incidents: 'int', staff_on_shift: 'int', downtime_minutes: 'minutes', top_issue_category: 'enum' },
};

const LEGAL = /\b(ltd|limited|llc|inc|gmbh|pty|kk|k k|co|sas|plc|group)\b/g;
const base = (v) => String(v).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ');
const alnum = (v) => base(v).replace(/[^a-z0-9]/g, '');
const norm = {
  name: (v) => base(v).replace(/[^a-z0-9 ]/g, ' ').replace(LEGAL, ' ').replace(/\s+/g, ''),
  id: (v) => alnum(v).replace(/^(po|no|ref|order|number)(?=\d)/, ''),
  code: (v) => alnum(v),
  enum: (v) => base(v).trim(),
};
const isBlank = (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '');

export function scoreField(kind, expected, actual) {
  if (isBlank(expected)) return isBlank(actual) ? 'correct' : 'invented';
  if (isBlank(actual)) return 'missing';
  switch (kind) {
    case 'date':
      if (typeof actual !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(actual)) return 'wrong_format';
      return actual === expected ? 'correct' : 'wrong_value';
    case 'amount':
    case 'percent':
    case 'minutes':
    case 'int': {
      const n = typeof actual === 'number' ? actual : Number(String(actual).replace(/,/g, ''));
      if (!Number.isFinite(n)) return 'wrong_format';
      const tol = { amount: 0.01, percent: 0.05, minutes: 0.5, int: 0 }[kind];
      return Math.abs(n - expected) <= tol + 1e-9 ? 'correct' : 'wrong_value';
    }
    case 'name': {
      const [a, e] = [norm.name(actual), norm.name(expected)];
      if (a === e) return 'correct';
      // A shorter or longer form of the same name, such as "Orbit" for "Orbit Bikes" or
      // "Polar Freight Canada" for "Polar Freight". Wrong under the strict score, accepted
      // under the lenient one.
      return a.length >= 4 && e.length >= 4 && (a.includes(e) || e.includes(a)) ? 'name_variant' : 'wrong_value';
    }
    default:
      return norm[kind](actual) === norm[kind](expected) ? 'correct' : 'wrong_value';
  }
}
