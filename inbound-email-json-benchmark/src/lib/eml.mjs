// Reads a corpus .eml back into the parts we send through the API, and turns a parsed email
// into plain text for the regex baseline.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { simpleParser } from 'mailparser';
import { CORPUS_DIR } from './types.mjs';
import { pdfText } from './pdftext.mjs';

export async function readCorpusEmail(entry) {
  const raw = readFileSync(join(CORPUS_DIR, entry.type, entry.id, 'message.eml'));
  const mail = await simpleParser(raw);
  return {
    subject: mail.subject,
    fromName: mail.from?.value?.[0]?.name || '',
    text: mail.text || '',
    html: typeof mail.html === 'string' ? mail.html : null,
    attachments: mail.attachments.map((a) => ({ filename: a.filename, contentType: a.contentType, content: a.content })),
  };
}

export function readExpected(entry) {
  return JSON.parse(readFileSync(join(CORPUS_DIR, entry.type, entry.id, 'expected.json'), 'utf8'));
}

// Everything a rules-based parser would see: subject, body text and attachment text.
export async function plainTextOf(parsed) {
  const parts = [`Subject: ${parsed.subject}`, parsed.text];
  for (const a of parsed.attachments) {
    if (a.contentType === 'application/pdf') parts.push(await pdfText(a.content));
    else if (a.contentType.startsWith('text/')) parts.push(a.content.toString('utf8'));
  }
  return parts.join('\n\n');
}
