// Pure helpers that turn a delivered verification message into the fields the benchmark records.
// Nothing here calls a network service, so the unit tests in test/ cover it offline.

const EMAIL_ADDRESS = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

// Hosts that carry a customer's project name in the first label. The benchmark reports the
// provider's host shape (for example *.supabase.co) instead of the project it was sent from.
const PROJECT_HOST_SUFFIXES = [
  'supabase.co', 'firebaseapp.com', 'web.app', 'clerk.accounts.dev',
  'cloud.appwrite.io', 'appwrite.io', 'auth0.com', 'amazoncognito.com'
];

export function maskHost(host) {
  if (!host) return '';
  const lower = host.toLowerCase();
  for (const suffix of PROJECT_HOST_SUFFIXES) {
    if (lower.endsWith('.' + suffix) && lower.split('.').length > suffix.split('.').length + 0) {
      return '*.' + suffix;
    }
  }
  return lower;
}

export function domainOf(address) {
  const match = /@([^>\s]+)>?\s*$/.exec(address ?? '');
  return match ? match[1].toLowerCase() : '';
}

// Find the one-time code. A driver passes the shape it expects (six digits for most providers),
// or false for link-only messages; without one we accept 4-8 digit numbers that are not years.
// URLs and email addresses are removed first so digits inside them are never mistaken for a code.
export function findCode(subject, text, pattern) {
  if (pattern === false) return { code: null, candidates: 0 };
  const clean = value => (value ?? '').replace(/https?:\/\/\S+/g, ' ').replace(EMAIL_ADDRESS, ' ');
  const shape = pattern ?? /(?<![\w#])\d{4,8}(?![\w])/g;
  const flags = shape.flags.includes('g') ? shape.flags : shape.flags + 'g';
  const candidates = new Set();
  for (const value of [clean(subject), clean(text)]) {
    for (const match of value.matchAll(new RegExp(shape.source, flags))) {
      const code = match[1] ?? match[0];
      if (!pattern && /^(19|20)\d\d$/.test(code)) continue;
      candidates.add(code);
    }
  }
  if (candidates.size !== 1) return { code: null, candidates: candidates.size };
  const [code] = candidates;
  return { code, candidates: 1 };
}

export function codeFormat(code) {
  if (!code) return 'none';
  if (/^\d+$/.test(code)) return 'numeric';
  if (/^[A-Z0-9]+$/i.test(code)) return 'alphanumeric';
  return 'other';
}

// Replace the code and any email address so a subject can be published as a pattern.
export function subjectPattern(subject, code) {
  let value = subject ?? '';
  if (code) value = value.split(code).join('#'.repeat(code.length));
  return value.replace(EMAIL_ADDRESS, '<address>')
    .replace(/\b(19|20)\d\d [A-Z][a-z]+ \d{1,2} \d{1,2}:\d{2}( UTC)?/g, '<date and time>')
    .replace(/\b\d{1,2}:\d{2}( ?[AP]M)?( UTC)?/gi, '<time>')
    .trim();
}

const UNIT_MINUTES = { second: 1 / 60, sec: 1 / 60, minute: 1, min: 1, hour: 60, hr: 60, day: 1440 };
const NUMBER_WORDS = { one: 1, two: 2, three: 3, five: 5, ten: 10, fifteen: 15, thirty: 30, sixty: 60, twenty: 20, 'twenty-four': 24 };

// The sentence that tells the reader how long the code or link lasts, and its value in minutes.
export function expiryText(text) {
  const sentences = (text ?? '').replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/);
  const unit = '(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)';
  const amount = '(\\d+|one|two|three|five|ten|fifteen|twenty|thirty|sixty|twenty-four)';
  const phrase = new RegExp(`(expire|expiry|valid|only be used|for the next|within)[^.]{0,80}?\\b${amount}\\s*${unit}\\b`, 'i');
  for (const sentence of sentences) {
    const match = phrase.exec(sentence);
    if (!match) continue;
    const raw = match[2].toLowerCase();
    const count = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
    const key = match[3].toLowerCase().replace(/s$/, '');
    const minutes = count * (UNIT_MINUTES[key] ?? UNIT_MINUTES[key.slice(0, 3)] ?? NaN);
    return { text: maskSentence(sentence).slice(0, 160), minutes: Number.isFinite(minutes) ? minutes : null };
  }
  return { text: '', minutes: null };
}

function maskSentence(sentence) {
  return sentence.replace(EMAIL_ADDRESS, '<address>').replace(/(?<!\d)\d{6,8}(?!\d)/g, m => '#'.repeat(m.length)).trim();
}

// First link that looks like the verification action, ignoring unsubscribe, logo and policy links.
export function verificationLink(links, matcher) {
  const usable = (links ?? []).filter(link => /^https?:/i.test(link));
  const chosen = matcher ? usable.find(matcher) : usable.find(link => /verify|confirm|token|oobCode|magic|auth|callback|reset|sign/i.test(link));
  return chosen ?? '';
}

// DKIM signing domains (d=) from every DKIM-Signature header.
export function dkimDomains(headers) {
  const values = headerValues(headers, 'dkim-signature');
  const domains = new Set();
  for (const value of values) {
    const match = /(?:^|;)\s*d=([^;\s]+)/i.exec(value);
    if (match) domains.add(match[1].toLowerCase());
  }
  return [...domains].sort().join(' ');
}

// Results recorded by the receiving server in Authentication-Results, for example
// "dkim=pass header.i=@example.com" -> { spf: 'pass', dkim: 'pass:example.com', dmarc: 'pass:example.com' }.
export function authenticationResults(headers) {
  const text = headerValues(headers, 'authentication-results').join(';').replace(/\s+/g, ' ');
  const spf = /\bspf=(\w+)/i.exec(text)?.[1]?.toLowerCase() ?? '';
  const dkim = [...text.matchAll(/\bdkim=(\w+)([^;]*)/gi)].map(([, result, rest]) => {
    const domain = /header\.(?:d|i)=@?([^\s;]+)/i.exec(rest)?.[1]?.toLowerCase();
    return domain ? `${result.toLowerCase()}:${domain}` : result.toLowerCase();
  }).join(' ');
  const dmarcMatch = /\bdmarc=(\w+)([^;]*)/i.exec(text);
  const dmarcDomain = dmarcMatch ? /header\.from=([^\s;]+)/i.exec(dmarcMatch[2])?.[1]?.toLowerCase() : '';
  const dmarc = dmarcMatch ? (dmarcDomain ? `${dmarcMatch[1].toLowerCase()}:${dmarcDomain}` : dmarcMatch[1].toLowerCase()) : '';
  return { spf, dkim, dmarc };
}

// The sending infrastructure: the last two labels of the host that handed the message to us.
export function sendingHost(headers) {
  const spf = headerValues(headers, 'received-spf').join(' ');
  const helo = /helo=([^;\s]+)/i.exec(spf)?.[1];
  if (!helo) return '';
  const labels = helo.toLowerCase().replace(/\.$/, '').split('.');
  return labels.length <= 2 ? labels.join('.') : labels.slice(-2).join('.');
}

export function headerValues(headers, name) {
  if (!headers) return [];
  const wanted = name.toLowerCase();
  const out = [];
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() !== wanted) continue;
    if (Array.isArray(value)) out.push(...value.map(String)); else out.push(String(value));
  }
  return out;
}

// GSM-7 messages fit 160 characters in one segment and 153 per part when split; anything else is
// sent as UCS-2 with 70 and 67.
const GSM7 = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;
export function smsSegments(body) {
  const text = body ?? '';
  if (GSM7.test(text)) {
    const extended = (text.match(/[\^{}\\[~\]|€]/g) ?? []).length;
    const length = text.length + extended;
    return length <= 160 ? 1 : Math.ceil(length / 153);
  }
  const length = [...text].length;
  return length <= 70 ? 1 : Math.ceil(length / 67);
}

// Nearest-rank percentile: with ten values, p90 is the ninth fastest.
export function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1];
}
