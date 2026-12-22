// Find the one six-digit code that follows a label such as "Your verification code is".
// Works on plain text or HTML, and refuses messages with no code or two different codes.

export function textFromHtml(html: string): string {
  return html
    .replace(/<(style|script|template)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
}

export function extractCode(body: string, label: RegExp): string {
  const text = /<[a-z][\s\S]*>/i.test(body) ? textFromHtml(body) : body.replace(/\s+/g, ' ');
  const pattern = new RegExp(`${label.source}\\s*(\\d{6})(?![\\w-])`, 'gi');
  const codes = new Set([...text.matchAll(pattern)].map((match) => match[1]));
  if (codes.size !== 1) throw new Error(`Expected one code after the label, found ${codes.size}`);
  return [...codes][0];
}
